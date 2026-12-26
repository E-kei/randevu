"""Creator Emote Marketplace: creator packs, purchases, signed emote images, shortcode resolution and Stripe Connect payouts."""
import hashlib
import hmac
import io
import logging
import os
import re
import zipfile
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal, List, Optional
from urllib.parse import urlparse

import stripe
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from PIL import Image
from pydantic import BaseModel, Field

import moderation
import payments

logger = logging.getLogger(__name__)

CREATOR_SHARE = 0.85  # creator keeps 85%, Randevu keeps 15%
CATEGORIES = ["Hype", "Funny", "Love", "Sad", "Rage", "GG", "Memes", "Animals", "Other"]
PRICING_TYPES = ["one_time", "free"]  # future: "subscription", "promo"
SHORTCODE_RE = re.compile(r":([a-z0-9_]{2,32}):")
MAX_EMOTES_PER_PACK = 50
MAX_STATIC_BYTES = 1 * 1024 * 1024
MAX_GIF_BYTES = 2 * 1024 * 1024
MIN_PX, MAX_PX = 32, 512
WEEK = 7 * 24 * 3600


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------- signed image URLs (emote files are never public) ----------
def _sig(emote_id: str, exp: int) -> str:
    return hmac.new(os.environ["JWT_SECRET"].encode(), f"emote:{emote_id}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]


def signed_url(emote_id: str) -> str:
    exp = (int(time.time()) // WEEK + 2) * WEEK  # weekly buckets keep URLs cacheable
    return f"/api/emotes/img/{emote_id}?e={exp}&s={_sig(emote_id, exp)}"


class PackIn(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    description: str = Field(default="", max_length=300)
    category: str = "Other"
    pricing_type: str = "one_time"
    price_cents: int = Field(default=199, ge=0, le=9999)
    available_until: Optional[str] = None  # limited-time release (ISO date)


class PackUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=40)
    description: Optional[str] = Field(default=None, max_length=300)
    category: Optional[str] = None
    pricing_type: Optional[str] = None
    price_cents: Optional[int] = Field(default=None, ge=0, le=9999)
    status: Optional[str] = None  # draft | published | unlisted
    cover_emote_id: Optional[str] = None
    available_until: Optional[str] = None


class EmoteUpdateIn(BaseModel):
    shortcode: str = Field(min_length=2, max_length=32)


class ApplyIn(BaseModel):
    note: str = Field(default="", max_length=500)


class StorefrontIn(BaseModel):
    tagline: str = Field(default="", max_length=160)


class DecisionIn(BaseModel):
    approve: bool


class PackCheckoutIn(BaseModel):
    origin_url: str


def make_router(db, current_user, author_card, card_fields, put_object, get_object, notify, require_admin, app_name: str):
    router = APIRouter(prefix="/api")

    # ---------- access ----------
    async def owned_pack_ids(user: dict) -> set:
        ids = {p["pack_id"] async for p in db.emote_purchases.find({"user_id": user["id"]}, {"_id": 0, "pack_id": 1})}
        ids |= {p["id"] async for p in db.emote_packs.find({"creator_id": user["id"]}, {"_id": 0, "id": 1})}
        return ids

    def can_use_all(user: dict) -> bool:
        return user.get("role") == "admin"

    async def resolve(user: dict, *texts: str) -> list:
        """Shortcodes the author may use, saved on the post/comment/message at write time."""
        codes = {c for t in texts if t for c in SHORTCODE_RE.findall(t.lower())}
        if not codes:
            return []
        docs = await db.emotes.find({"shortcode": {"$in": list(codes)[:40]}, "status": "active"}, {"_id": 0, "id": 1, "shortcode": 1, "pack_id": 1}).to_list(40)
        owned = None if can_use_all(user) else await owned_pack_ids(user)
        return [{"code": d["shortcode"], "id": d["id"]} for d in docs if owned is None or d["pack_id"] in owned]

    async def attach(docs: List[dict]) -> List[dict]:
        """Adds emote_urls {code: signed url} for the emotes saved on each doc (still-active emotes only)."""
        ids = {e["id"] for d in docs for e in (d.get("emotes") or [])}
        active = {e["id"] async for e in db.emotes.find({"id": {"$in": list(ids)}, "status": "active"}, {"_id": 0, "id": 1})} if ids else set()
        for d in docs:
            d["emote_urls"] = {e["code"]: signed_url(e["id"]) for e in (d.pop("emotes", None) or []) if e["id"] in active}
        return docs

    # ---------- helpers ----------
    async def require_creator(user: dict) -> dict:
        if user.get("creator_status") != "approved" and user.get("role") != "admin":
            raise HTTPException(403, "Only approved creators can do this")
        return user

    async def require_payout_user(user: dict) -> dict:
        # Emote creators and Creator Hub sellers (Content Creator badge) share the same payout account.
        if user.get("creator_status") != "approved" and user.get("role") != "admin" and "creator" not in (user.get("badges") or []):
            raise HTTPException(403, "Only creators can set up payouts")
        return user

    async def own_pack(pack_id: str, user: dict) -> dict:
        p = await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})
        if not p or (p["creator_id"] != user["id"] and user.get("role") != "admin"):
            raise HTTPException(404, "Pack not found")
        return p

    def on_sale(p: dict) -> bool:
        if p.get("status") != "published":
            return False
        until = p.get("available_until")
        return not until or until >= now_iso()[:10]

    async def pack_cards(packs: List[dict], user: dict) -> List[dict]:
        owned = await owned_pack_ids(user)
        creators = {u["id"]: u async for u in db.users.find({"id": {"$in": list({p["creator_id"] for p in packs})}}, card_fields)}
        counts = {r["_id"]: r["n"] async for r in db.emotes.aggregate([
            {"$match": {"pack_id": {"$in": [p["id"] for p in packs]}, "status": "active", "retired": {"$ne": True}}}, {"$group": {"_id": "$pack_id", "n": {"$sum": 1}}}])}
        out = []
        for p in packs:
            out.append({
                "id": p["id"], "name": p["name"], "description": p.get("description", ""), "category": p.get("category", "Other"),
                "pricing_type": p.get("pricing_type", "one_time"), "price_cents": p.get("price_cents", 0), "currency": p.get("currency", "usd"),
                "status": p.get("status"), "available_until": p.get("available_until"), "on_sale": on_sale(p),
                "cover_url": signed_url(p["cover_emote_id"]) if p.get("cover_emote_id") else None,
                "emote_count": counts.get(p["id"], 0), "sales_count": p.get("sales_count", 0),
                "owned": p["id"] in owned or can_use_all(user), "is_mine": p["creator_id"] == user["id"],
                "creator": author_card(creators.get(p["creator_id"]), p["creator_id"]), "created_at": p["created_at"],
            })
        return out

    def emote_out(e: dict, unlocked: bool, cover: bool = False) -> dict:
        return {"id": e["id"], "shortcode": e["shortcode"], "pack_id": e["pack_id"], "animated": e.get("animated", False),
                "locked": not unlocked, "url": signed_url(e["id"]) if (unlocked or cover) else None}

    # ---------- images ----------
    _cache: dict = {}

    @router.get("/emotes/img/{emote_id}")
    async def emote_image(emote_id: str, e: int = 0, s: str = ""):
        if e < time.time() or not hmac.compare_digest(_sig(emote_id, e), s):
            raise HTTPException(403, "Link expired")
        if emote_id not in _cache:
            rec = await db.emotes.find_one({"id": emote_id}, {"_id": 0, "storage_path": 1, "content_type": 1})
            if not rec:
                raise HTTPException(404, "Not found")
            data, _ = await run_in_threadpool(get_object, rec["storage_path"])
            if len(_cache) > 500:
                _cache.pop(next(iter(_cache)))
            _cache[emote_id] = (data, rec["content_type"])
        data, ctype = _cache[emote_id]
        return Response(data, media_type=ctype, headers={"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff",
                                                        "Content-Security-Policy": "default-src 'none'; sandbox"})

    # ---------- marketplace ----------
    @router.get("/emotes/meta")
    async def meta():
        return {"categories": CATEGORIES, "creator_share": CREATOR_SHARE}

    @router.get("/emotes/packs")
    async def list_packs(q: str = "", category: str = "", creator: str = "", user=Depends(current_user)):
        query: dict = {"status": "published"}
        if creator:
            query["creator_id"] = creator
        if category in CATEGORIES:
            query["category"] = category
        if q.strip():
            rx = {"$regex": re.escape(q.strip()[:40]), "$options": "i"}
            pack_ids = await db.emotes.distinct("pack_id", {"shortcode": rx, "status": "active"})
            query["$or"] = [{"name": rx}, {"description": rx}, {"id": {"$in": pack_ids}}]
        packs = await db.emote_packs.find(query, {"_id": 0}).sort([("sales_count", -1), ("created_at", -1)]).limit(60).to_list(60)
        return [c for c in await pack_cards(packs, user) if c["on_sale"] or c["owned"]]

    @router.get("/emotes/packs/{pack_id}")
    async def get_pack(pack_id: str, user=Depends(current_user)):
        p = await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})
        owned = p and (p["id"] in await owned_pack_ids(user) or can_use_all(user))
        if not p or (p["status"] != "published" and not owned):
            raise HTTPException(404, "Pack not found")
        card = (await pack_cards([p], user))[0]
        q = {"pack_id": pack_id, "status": "active"} if owned else {"pack_id": pack_id, "status": "active", "retired": {"$ne": True}}
        emotes = await db.emotes.find(q, {"_id": 0}).sort("created_at", 1).to_list(200)
        card["emotes"] = [emote_out(e, bool(owned), cover=e["id"] == p.get("cover_emote_id")) for e in emotes]
        return card

    # ---------- downloads (owners can use the files anywhere) ----------
    def file_name(e: dict) -> str:
        ext = {"image/png": ".png", "image/gif": ".gif", "image/webp": ".webp", "image/jpeg": ".jpg"}.get(e.get("content_type", ""), ".png")
        return f"{e['shortcode']}{ext}"

    async def require_owner(pack_id: str, user: dict) -> dict:
        p = await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})
        if not p or not (pack_id in await owned_pack_ids(user) or can_use_all(user)):
            raise HTTPException(403, "Get this pack to download its emotes")
        return p

    @router.get("/emotes/packs/{pack_id}/download")
    async def download_pack(pack_id: str, user=Depends(current_user)):
        p = await require_owner(pack_id, user)
        emotes = await db.emotes.find({"pack_id": pack_id, "status": "active"}, {"_id": 0}).sort("created_at", 1).to_list(200)
        if not emotes:
            raise HTTPException(404, "This pack has no emotes yet")
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
            for e in emotes:
                data, _ = await run_in_threadpool(get_object, e["storage_path"])
                z.writestr(file_name(e), data)
        slug = re.sub(r"[^A-Za-z0-9]+", "-", p["name"]).strip("-")[:40] or "emotes"
        return Response(buf.getvalue(), media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="{slug}.zip"', "Cache-Control": "no-store"})

    @router.get("/emotes/{emote_id}/download")
    async def download_emote(emote_id: str, user=Depends(current_user)):
        e = await db.emotes.find_one({"id": emote_id, "status": "active"}, {"_id": 0})
        if not e:
            raise HTTPException(404, "Emote not found")
        await require_owner(e["pack_id"], user)
        data, ctype = await run_in_threadpool(get_object, e["storage_path"])
        return Response(data, media_type=e.get("content_type") or ctype, headers={"Content-Disposition": f'attachment; filename="{file_name(e)}"', "Cache-Control": "no-store"})

    @router.post("/emotes/packs/{pack_id}/claim")
    async def claim_free(pack_id: str, user=Depends(current_user)):
        p = await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})
        if not p or not on_sale(p) or p.get("pricing_type") != "free":
            raise HTTPException(400, "This pack isn't free")
        await grant(user["id"], p, source="free")
        return {"ok": True}

    @router.post("/emotes/packs/{pack_id}/checkout")
    async def checkout(pack_id: str, data: PackCheckoutIn, request: Request, user=Depends(current_user)):
        host = (request.headers.get("x-forwarded-host") or request.url.hostname or "").split(",")[0].split(":")[0].strip()
        if urlparse(data.origin_url).hostname not in (host, request.url.hostname):
            raise HTTPException(400, "Invalid origin_url")
        p = await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})
        if not p or not on_sale(p):
            raise HTTPException(400, "This pack isn't on sale")
        if p.get("pricing_type") == "free" or p.get("price_cents", 0) < 50:
            raise HTTPException(400, "This pack is free, claim it instead")
        if pack_id in await owned_pack_ids(user):
            raise HTTPException(400, "You already own this pack")
        lookup_key = f"emote_pack:{pack_id}"
        open_tx = await db.payment_transactions.find_one(
            {"user_id": user["id"], "lookup_key": lookup_key, "payment_status": {"$in": ["pending", "paid"]}, "checkout_url": {"$exists": True},
             "amount_cents": p["price_cents"], "created_at": {"$gt": datetime.now(timezone.utc) - timedelta(minutes=30)}}, {"_id": 0}, sort=[("created_at", -1)])
        if open_tx:
            if open_tx["payment_status"] == "paid":
                raise HTTPException(400, "Your payment for this pack is being processed")
            return {"checkout_url": open_tx["checkout_url"], "session_id": open_tx["session_id"]}  # same session: Stripe can't charge twice
        payments.stripe_ready()
        session = await run_in_threadpool(payments.create_checkout_session, dict(
            line_items=[{"price_data": {"currency": "usd", "unit_amount": p["price_cents"],
                                        "product_data": {"name": f"{p['name']} emote pack", "tax_code": "txcd_10000000",
                                                         "metadata": {"pack_id": pack_id}}}, "quantity": 1}],
            mode="payment",
            success_url=f"{data.origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{data.origin_url}/emotes/pack/{pack_id}",
            payment_intent_data={"transfer_group": f"pack_{pack_id}"},
            metadata={"user_id": user["id"], "lookup_key": lookup_key}), False)
        await db.payment_transactions.insert_one({
            "session_id": session.id, "user_id": user["id"], "lookup_key": lookup_key, "pack_id": pack_id, "checkout_url": session.url,
            "amount_cents": p["price_cents"], "currency": "usd", "status": "initiated", "payment_status": "pending",
            "created_at": datetime.now(timezone.utc), "updated_at": datetime.now(timezone.utc)})
        return {"checkout_url": session.url, "session_id": session.id}

    async def grant(user_id: str, p: dict, source: str, tx: Optional[dict] = None) -> None:
        res = await db.emote_purchases.update_one(
            {"user_id": user_id, "pack_id": p["id"]},
            {"$setOnInsert": {"id": str(uuid.uuid4()), "user_id": user_id, "pack_id": p["id"], "creator_id": p["creator_id"], "source": source,
                              "session_id": (tx or {}).get("session_id"), "amount_cents": (tx or {}).get("amount_cents", 0),
                              "currency": (tx or {}).get("currency", "usd"), "created_at": now_iso()}},
            upsert=True)
        if res.upserted_id:
            await db.emote_packs.update_one({"id": p["id"]}, {"$inc": {"sales_count": 1}})

    async def fulfil(tx: dict) -> None:
        """Called by the payments flow once a pack checkout is paid (idempotent)."""
        pack_id = tx["lookup_key"].split(":", 1)[1]
        p = await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})
        if not p:
            logger.error("paid for missing pack %s", pack_id)
            return
        await grant(tx["user_id"], p, "purchase", tx)
        gross = int(tx.get("amount_cents") or 0)
        creator_cents = int(round(gross * CREATOR_SHARE))
        await db.creator_earnings.update_one(
            {"session_id": tx["session_id"]},
            {"$setOnInsert": {"id": str(uuid.uuid4()), "session_id": tx["session_id"], "creator_id": p["creator_id"], "pack_id": pack_id,
                              "buyer_id": tx["user_id"], "gross_cents": gross, "platform_cents": gross - creator_cents, "creator_cents": creator_cents,
                              "currency": tx.get("currency", "usd"), "payment_intent": tx.get("stripe_payment_intent_id"),
                              "status": "pending", "created_at": now_iso()}},
            upsert=True)
        creator = await db.users.find_one({"id": p["creator_id"]}, {"_id": 0})
        if creator:
            await notify(creator["id"], tx["user_id"], "creator", None, f"Sold a copy of {p['name']}! You earned ${creator_cents / 100:.2f}.")
            await pay_pending(creator)

    # ---------- payouts (Stripe Connect, Accounts v2) ----------
    def stripe_client():
        payments.stripe_ready()
        return stripe.StripeClient(os.environ["STRIPE_SECRET_KEY"])

    def transfers_active(acct) -> bool:
        try:
            return acct.configuration.recipient.capabilities.stripe_balance.stripe_transfers.status == "active"
        except AttributeError:
            return False

    def _transfer(e: dict, destination: str):
        charge = None
        if e.get("payment_intent"):
            charge = stripe.PaymentIntent.retrieve(e["payment_intent"]).latest_charge
        kw = {"amount": e["creator_cents"], "currency": e["currency"], "destination": destination,
              "transfer_group": e.get("transfer_group") or f"pack_{e.get('pack_id')}", "metadata": {"earning_id": e["id"]}}
        if charge:
            kw["source_transaction"] = charge
        return stripe.Transfer.create(**kw, idempotency_key=f"earning-{e['id']}")

    async def pay_pending(creator: dict) -> None:
        if not creator.get("stripe_account_id") or not creator.get("payouts_enabled"):
            return
        async for e in db.creator_earnings.find({"creator_id": creator["id"], "status": {"$in": ["pending", "failed"]}, "creator_cents": {"$gt": 0}}, {"_id": 0}):
            try:
                payments.stripe_ready()
                t = await run_in_threadpool(_transfer, e, creator["stripe_account_id"])
                await db.creator_earnings.update_one({"id": e["id"]}, {"$set": {"status": "transferred", "transfer_id": t.id, "transferred_at": now_iso()}})
            except stripe.StripeError as exc:
                logger.error("transfer failed for earning %s: %s", e["id"], exc)
                await db.creator_earnings.update_one({"id": e["id"]}, {"$set": {"status": "failed", "error": str(exc)[:200]}})

    @router.post("/creator/payouts/onboard")
    async def onboard(data: PackCheckoutIn, request: Request, back: Literal["/creator", "/creator-hub"] = "/creator", user=Depends(current_user)):
        await require_payout_user(user)
        host = (request.headers.get("x-forwarded-host") or request.url.hostname or "").split(",")[0].split(":")[0].strip()
        if urlparse(data.origin_url).hostname not in (host, request.url.hostname):
            raise HTTPException(400, "Invalid origin_url")
        client = stripe_client()
        try:
            acct_id = user.get("stripe_account_id")
            if not acct_id:
                acct = await run_in_threadpool(client.v2.core.accounts.create, {
                    "display_name": user["username"], "contact_email": user["email"], "dashboard": "express",
                    "defaults": {"responsibilities": {"fees_collector": "application", "losses_collector": "application"}},
                    "configuration": {"recipient": {"capabilities": {"stripe_balance": {"stripe_transfers": {"requested": True}}}}},
                    "metadata": {"randevu_user_id": user["id"]}})
                acct_id = acct.id
                await db.users.update_one({"id": user["id"]}, {"$set": {"stripe_account_id": acct_id}})
            link = await run_in_threadpool(client.v2.core.account_links.create, {
                "account": acct_id, "use_case": {"type": "account_onboarding", "account_onboarding": {
                    "configurations": ["recipient"], "return_url": f"{data.origin_url}{back}?payouts=return",
                    "refresh_url": f"{data.origin_url}{back}?payouts=refresh"}}})
        except stripe.StripeError as e:
            logger.error("Connect onboarding failed: %s", e)
            if "signed up for connect" in str(e).lower():
                raise HTTPException(503, f"Automatic payouts aren't switched on yet. {app_name}'s owner needs to enable Stripe Connect. Your earnings are saved and will be paid once it's on")
            raise HTTPException(502, "Couldn't start payout setup, please try again")
        return {"url": link.url}

    @router.get("/creator/payouts/status")
    async def payout_status(user=Depends(current_user)):
        await require_payout_user(user)
        enabled = False
        if user.get("stripe_account_id"):
            try:
                client = stripe_client()
                acct = await run_in_threadpool(client.v2.core.accounts.retrieve, user["stripe_account_id"], {"include": ["configuration.recipient"]})
                enabled = transfers_active(acct)
            except stripe.StripeError as e:
                logger.error("Connect status failed: %s", e)
                enabled = bool(user.get("payouts_enabled"))
            if enabled != bool(user.get("payouts_enabled")):
                await db.users.update_one({"id": user["id"]}, {"$set": {"payouts_enabled": enabled}})
            if enabled:
                await pay_pending({**user, "payouts_enabled": True})
        return {"connected": bool(user.get("stripe_account_id")), "payouts_enabled": enabled}

    # ---------- creator ----------
    @router.post("/creator/apply")
    async def apply(data: ApplyIn, user=Depends(current_user)):
        if user.get("creator_status") in ("approved", "pending"):
            return {"creator_status": user["creator_status"]}
        if not user.get("verified"):
            raise HTTPException(403, "Verify your email before applying")
        await moderation.check_text(db, user, "creator application", data.note)
        await db.users.update_one({"id": user["id"]}, {"$set": {"creator_status": "pending", "creator_application": {"note": data.note.strip(), "at": now_iso()}}})
        async for a in db.users.find({"role": "admin"}, {"_id": 0, "id": 1}):
            await notify(a["id"], user["id"], "creator", None, "applied to become an emote creator.")
        return {"creator_status": "pending"}

    @router.get("/creator/me")
    async def creator_me(user=Depends(current_user)):
        packs = await db.emote_packs.find({"creator_id": user["id"], "status": {"$ne": "removed"}}, {"_id": 0}).sort("created_at", -1).to_list(100)
        sums = {r["_id"]: r async for r in db.creator_earnings.aggregate([
            {"$match": {"creator_id": user["id"]}},
            {"$group": {"_id": "$status", "cents": {"$sum": "$creator_cents"}, "n": {"$sum": 1}}}])}
        recent = await db.creator_earnings.find({"creator_id": user["id"]}, {"_id": 0, "buyer_id": 0, "payment_intent": 0}).sort("created_at", -1).limit(20).to_list(20)
        return {
            "creator_status": "approved" if user.get("role") == "admin" else user.get("creator_status"),
            "tagline": user.get("creator_tagline", ""), "packs": await pack_cards(packs, user) if packs else [],
            "earnings": {"pending_cents": sum(sums.get(k, {}).get("cents", 0) for k in ("pending", "failed")),
                         "paid_cents": sums.get("transferred", {}).get("cents", 0),
                         "sales": sum(r.get("n", 0) for r in sums.values())},
            "recent_sales": recent, "creator_share": CREATOR_SHARE,
            "payouts": {"connected": bool(user.get("stripe_account_id")), "payouts_enabled": bool(user.get("payouts_enabled"))},
        }

    @router.put("/creator/storefront")
    async def storefront_update(data: StorefrontIn, user=Depends(current_user)):
        await require_creator(user)
        await moderation.check_text(db, user, "storefront", data.tagline)
        await db.users.update_one({"id": user["id"]}, {"$set": {"creator_tagline": data.tagline.strip()}})
        return {"ok": True}

    @router.get("/creators/{user_id}/storefront")
    async def storefront(user_id: str, user=Depends(current_user)):
        c = await db.users.find_one({"id": user_id}, {"_id": 0})
        if not c or (c.get("creator_status") != "approved" and c.get("role") != "admin"):
            raise HTTPException(404, "Creator not found")
        packs = await db.emote_packs.find({"creator_id": user_id, "status": "published"}, {"_id": 0}).sort("sales_count", -1).to_list(60)
        return {"creator": author_card(c), "tagline": c.get("creator_tagline", ""), "packs": await pack_cards(packs, user) if packs else []}

    def check_pack_fields(d: dict) -> None:
        if "category" in d and d["category"] not in CATEGORIES:
            raise HTTPException(400, "Pick a valid category")
        if "pricing_type" in d and d["pricing_type"] not in PRICING_TYPES:
            raise HTTPException(400, "Unsupported pricing type")
        if d.get("pricing_type", "one_time") == "one_time" and "price_cents" in d and d["price_cents"] < 50:
            raise HTTPException(400, "Paid packs cost at least $0.50")
        if d.get("available_until") and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d["available_until"]):
            raise HTTPException(400, "Use a date like 2027-01-31")

    @router.post("/creator/packs")
    async def create_pack(data: PackIn, user=Depends(current_user)):
        await require_creator(user)
        d = data.model_dump()
        check_pack_fields(d)
        await moderation.check_text(db, user, "emote pack", d["name"], d["description"])
        if d["pricing_type"] == "free":
            d["price_cents"] = 0
        doc = {**d, "id": str(uuid.uuid4()), "creator_id": user["id"], "currency": "usd", "status": "draft",
               "cover_emote_id": None, "sales_count": 0, "created_at": now_iso(), "updated_at": now_iso()}
        await db.emote_packs.insert_one(doc)
        return (await pack_cards([doc], user))[0]

    @router.put("/creator/packs/{pack_id}")
    async def update_pack(pack_id: str, data: PackUpdateIn, user=Depends(current_user)):
        await require_creator(user)
        p = await own_pack(pack_id, user)
        upd = {k: v for k, v in data.model_dump().items() if v is not None}
        check_pack_fields({**{k: p.get(k) for k in ("pricing_type", "price_cents")}, **upd})
        await moderation.check_text(db, user, "emote pack", upd.get("name", ""), upd.get("description", ""))
        if upd.get("status") and upd["status"] not in ("draft", "published", "unlisted"):
            raise HTTPException(400, "Invalid status")
        if upd.get("status") == "published" and not await db.emotes.count_documents({"pack_id": pack_id, "status": "active", "retired": {"$ne": True}}):
            raise HTTPException(400, "Add at least one emote before publishing")
        if upd.get("cover_emote_id") and not await db.emotes.find_one({"id": upd["cover_emote_id"], "pack_id": pack_id, "status": "active", "retired": {"$ne": True}}):
            raise HTTPException(400, "Cover must be an emote from this pack")
        if upd.get("pricing_type", p.get("pricing_type")) == "free":
            upd["price_cents"] = 0
        upd["updated_at"] = now_iso()
        await db.emote_packs.update_one({"id": pack_id}, {"$set": upd})
        return (await pack_cards([await db.emote_packs.find_one({"id": pack_id}, {"_id": 0})], user))[0]

    @router.delete("/creator/packs/{pack_id}")
    async def remove_pack(pack_id: str, user=Depends(current_user)):
        await require_creator(user)
        await own_pack(pack_id, user)
        # soft remove: off the marketplace, but buyers keep access to what they bought
        await db.emote_packs.update_one({"id": pack_id}, {"$set": {"status": "removed", "updated_at": now_iso()}})
        return {"ok": True}

    @router.get("/creator/packs/{pack_id}")
    async def creator_pack(pack_id: str, user=Depends(current_user)):
        await require_creator(user)
        p = await own_pack(pack_id, user)
        card = (await pack_cards([p], user))[0]
        emotes = await db.emotes.find({"pack_id": pack_id, "status": "active", "retired": {"$ne": True}}, {"_id": 0}).sort("created_at", 1).to_list(MAX_EMOTES_PER_PACK)
        card["emotes"] = [emote_out(e, True) for e in emotes]
        card["cover_emote_id"] = p.get("cover_emote_id")
        return card

    def validate_emote_file(data: bytes) -> tuple[str, bool, int, int, bytes]:
        try:
            img = Image.open(io.BytesIO(data))
            img.verify()
            img = Image.open(io.BytesIO(data))
        except Exception:
            raise HTTPException(400, "That file isn't a supported image (PNG, JPG, WEBP or GIF)")
        fmt = img.format
        if fmt not in moderation.IMAGE_FORMATS:
            raise HTTPException(400, "Use PNG, JPG, WEBP or GIF")
        animated = bool(getattr(img, "is_animated", False))
        limit = MAX_GIF_BYTES if animated else MAX_STATIC_BYTES
        if len(data) > limit:
            raise HTTPException(413, f"Emote files must be under {limit // (1024 * 1024)}MB")
        w, h = img.size
        if not (MIN_PX <= w <= MAX_PX and MIN_PX <= h <= MAX_PX):
            raise HTTPException(400, f"Emotes must be between {MIN_PX} and {MAX_PX} pixels on each side (yours is {w}x{h})")
        if max(w, h) > 2 * min(w, h):
            raise HTTPException(400, "Emotes should be roughly square")
        _, preview = moderation.sniff_image(data)
        return moderation.IMAGE_FORMATS[fmt], animated, w, h, preview

    async def check_shortcode(code: str, exclude_id: Optional[str] = None) -> str:
        code = code.strip().strip(":").lower()
        if not re.fullmatch(r"[a-z0-9_]{2,32}", code):
            raise HTTPException(400, "Shortcodes use 2-32 lowercase letters, numbers or _")
        if moderation.find_hate(code.replace("_", " ")) or moderation.find_hate(code):
            raise HTTPException(400, "Please pick a different shortcode")
        q: dict = {"shortcode": code, "status": "active"}
        if exclude_id:
            q["id"] = {"$ne": exclude_id}
        if await db.emotes.find_one(q, {"_id": 1}):
            raise HTTPException(409, f":{code}: is already taken")
        return code

    @router.post("/creator/packs/{pack_id}/emotes")
    async def upload_emote(pack_id: str, shortcode: str = Form(...), file: UploadFile = File(...), user=Depends(current_user)):
        await require_creator(user)
        p = await own_pack(pack_id, user)
        if p["status"] == "removed":
            raise HTTPException(400, "This pack was removed")
        if await db.emotes.count_documents({"pack_id": pack_id, "status": "active", "retired": {"$ne": True}}) >= MAX_EMOTES_PER_PACK:
            raise HTTPException(400, f"Packs hold up to {MAX_EMOTES_PER_PACK} emotes")
        code = await check_shortcode(shortcode)
        data = await file.read(MAX_GIF_BYTES + 1)
        ctype, animated, w, h, preview = await run_in_threadpool(validate_emote_file, data)
        if await moderation.has_nudity([preview]):
            await moderation.alert(db, user, "nudity", "tried to upload an emote that appears to contain nudity.",
                                   "Your emote was blocked because it appears to contain nudity.")
            raise HTTPException(422, "This emote appears to contain nudity, so it wasn't uploaded")
        eid = str(uuid.uuid4())
        ext = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif"}[ctype]
        path = f"{app_name}/emotes/{user['id']}/{eid}.{ext}"
        await run_in_threadpool(put_object, path, data, ctype)
        doc = {"id": eid, "pack_id": pack_id, "creator_id": p["creator_id"], "shortcode": code, "storage_path": path, "content_type": ctype,
               "animated": animated, "width": w, "height": h, "size": len(data), "status": "active", "created_at": now_iso()}
        try:
            await db.emotes.insert_one(doc)
        except Exception:
            raise HTTPException(409, f":{code}: is already taken")
        if not p.get("cover_emote_id"):
            await db.emote_packs.update_one({"id": pack_id}, {"$set": {"cover_emote_id": eid}})
        return emote_out(doc, True)

    @router.put("/creator/emotes/{emote_id}")
    async def rename_emote(emote_id: str, data: EmoteUpdateIn, user=Depends(current_user)):
        await require_creator(user)
        e = await db.emotes.find_one({"id": emote_id, "status": "active"}, {"_id": 0})
        if not e:
            raise HTTPException(404, "Emote not found")
        await own_pack(e["pack_id"], user)
        code = await check_shortcode(data.shortcode, exclude_id=emote_id)
        await db.emotes.update_one({"id": emote_id}, {"$set": {"shortcode": code}})
        return emote_out({**e, "shortcode": code}, True)

    @router.delete("/creator/emotes/{emote_id}")
    async def remove_emote(emote_id: str, user=Depends(current_user)):
        await require_creator(user)
        e = await db.emotes.find_one({"id": emote_id, "status": "active", "retired": {"$ne": True}}, {"_id": 0})
        if not e:
            raise HTTPException(404, "Emote not found")
        p = await own_pack(e["pack_id"], user)
        # retired: hidden from the pack and the creator's editor, but buyers keep it and old posts still render it
        await db.emotes.update_one({"id": emote_id}, {"$set": {"retired": True, "retired_at": now_iso()}})
        if p.get("cover_emote_id") == emote_id:
            nxt = await db.emotes.find_one({"pack_id": p["id"], "status": "active", "retired": {"$ne": True}}, {"_id": 0, "id": 1})
            await db.emote_packs.update_one({"id": p["id"]}, {"$set": {"cover_emote_id": nxt["id"] if nxt else None}})
        return {"ok": True}

    # ---------- library / picker ----------
    @router.get("/emotes/library")
    async def library(user=Depends(current_user)):
        q = {} if can_use_all(user) else {"id": {"$in": list(await owned_pack_ids(user))}}
        packs = await db.emote_packs.find(q, {"_id": 0}).sort("name", 1).to_list(200)
        by_pack: dict = {}
        async for e in db.emotes.find({"pack_id": {"$in": [p["id"] for p in packs]}, "status": "active"}, {"_id": 0}).sort("created_at", 1):
            by_pack.setdefault(e["pack_id"], []).append(emote_out(e, True))
        return [{"id": p["id"], "name": p["name"], "category": p.get("category", "Other"), "creator_id": p["creator_id"],
                 "emotes": by_pack.get(p["id"], [])} for p in packs if by_pack.get(p["id"])]

    @router.get("/emotes/search")
    async def search(q: str = "", user=Depends(current_user)):
        term = q.strip().strip(":").lower()[:32]
        if len(term) < 1:
            return []
        owned = await owned_pack_ids(user)
        docs = await db.emotes.find({"shortcode": {"$regex": "^" + re.escape(term)}, "status": "active"}, {"_id": 0}).limit(40).to_list(40)
        packs = {p["id"]: p async for p in db.emote_packs.find({"id": {"$in": list({d["pack_id"] for d in docs})}}, {"_id": 0, "id": 1, "name": 1, "status": 1, "cover_emote_id": 1})}
        out = []
        for d in docs:
            p = packs.get(d["pack_id"])
            unlocked = d["pack_id"] in owned or can_use_all(user)
            if not p or (not unlocked and (p.get("status") != "published" or d.get("retired"))):
                continue
            out.append({**emote_out(d, unlocked, cover=p.get("cover_emote_id") == d["id"]), "pack_name": p["name"]})
        return sorted(out, key=lambda e: e["locked"])

    # ---------- admin ----------
    @router.get("/admin/creators")
    async def admin_creators(status: str = "pending", user=Depends(current_user)):
        require_admin(user)
        docs = await db.users.find({"creator_status": status}, {"_id": 0, "password_hash": 0}).sort("creator_application.at", -1).limit(100).to_list(100)
        return [{"user": author_card(d), "email": d.get("email"), "note": (d.get("creator_application") or {}).get("note", ""),
                 "applied_at": (d.get("creator_application") or {}).get("at"), "status": d.get("creator_status")} for d in docs]

    @router.post("/admin/creators/{user_id}/decision")
    async def admin_decide(user_id: str, data: DecisionIn, user=Depends(current_user)):
        require_admin(user)
        status = "approved" if data.approve else "rejected"
        res = await db.users.update_one({"id": user_id}, {"$set": {"creator_status": status, "creator_decided_at": now_iso()}})
        if not res.matched_count:
            raise HTTPException(404, "Player not found")
        await notify(user_id, user["id"], "creator", None,
                     "You're approved as an emote creator! Open Creator Studio to make your first pack." if data.approve
                     else "Your emote creator application wasn't approved this time.")
        return {"creator_status": status}

    return router, resolve, attach, fulfil, pay_pending
