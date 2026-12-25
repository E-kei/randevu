"""Creator Hub: customizable creator profiles, a personal marketplace per creator, and a creator dashboard.

Access: only players holding the "creator" badge can manage a hub; everyone can browse hubs and listings.
Purchases reuse the existing Stripe checkout + payment_transactions flow (85% creator / 15% Randevu).
"""
import logging
import re
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

import payments

logger = logging.getLogger(__name__)

CREATOR_BADGE = "creator"
CREATOR_SHARE = 0.85
LAYOUTS = ("showcase", "shop", "classic")
KINDS = ("digital", "service", "physical")
MAX_FILE = 60 * 1024 * 1024
FILE_TYPES = {
    "application/zip": "zip", "application/x-zip-compressed": "zip", "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg",
    "image/gif": "gif", "image/webp": "webp", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "video/mp4": "mp4",
    "text/plain": "txt", "image/vnd.adobe.photoshop": "psd", "application/octet-stream": "bin",
}
BLOCKED_EXT = {"exe", "bat", "cmd", "msi", "scr", "com", "js", "vbs", "ps1", "sh", "apk", "dmg", "jar"}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def is_creator(user: Optional[dict]) -> bool:
    return bool(user and user.get("id") and CREATOR_BADGE in (user.get("badges") or []))


def _url(v: str) -> str:
    v = (v or "").strip()
    if not v:
        return ""
    if not re.match(r"^https?://", v, re.I):
        v = "https://" + v
    p = urlparse(v)
    if p.scheme not in ("http", "https") or not p.netloc or "." not in p.netloc:
        raise ValueError("Enter a valid web link")
    return v


class LinkIn(BaseModel):
    label: str = Field(min_length=1, max_length=30)
    url: str = Field(max_length=300)

    @field_validator("url")
    @classmethod
    def _v(cls, v):
        return _url(v)


class ProjectIn(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    description: str = Field(default="", max_length=300)
    image_path: Optional[str] = Field(default=None, max_length=300)
    url: str = Field(default="", max_length=300)

    @field_validator("url")
    @classmethod
    def _v(cls, v):
        return _url(v)


class HubProfileIn(BaseModel):
    layout: Literal["showcase", "shop", "classic"] = "showcase"
    headline: str = Field(default="", max_length=80)
    about: str = Field(default="", max_length=1500)
    category: str = Field(default="", max_length=40)
    accent_color: str = Field(default="#FF4FD8", pattern=r"^#[0-9A-Fa-f]{6}$")
    links: List[LinkIn] = Field(default_factory=list, max_length=8)
    projects: List[ProjectIn] = Field(default_factory=list, max_length=12)
    featured_post_ids: List[str] = Field(default_factory=list, max_length=6)
    contributions: str = Field(default="", max_length=600)


class ListingIn(BaseModel):
    kind: Literal["digital", "service", "physical"]
    title: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=3000)
    images: List[str] = Field(default_factory=list, max_length=6)
    price_cents: int = Field(ge=0, le=500000)
    checkout: Literal["randevu", "external"] = "randevu"
    external_url: str = Field(default="", max_length=300)
    availability: Literal["available", "sold_out", "hidden"] = "available"
    stock: Optional[int] = Field(default=None, ge=0, le=100000)
    file_id: Optional[str] = Field(default=None, max_length=60)
    delivery_note: str = Field(default="", max_length=500)

    @field_validator("external_url")
    @classmethod
    def _v(cls, v):
        return _url(v)


class ListingCheckoutIn(BaseModel):
    origin_url: str = Field(max_length=300)


def make_router(db, current_user, optional_user, author_card, card_fields, put_object, get_object, notify, serialize_posts, app_name: str):
    router = APIRouter(prefix="/api")

    def require_creator(user: dict) -> None:
        if not is_creator(user):
            raise HTTPException(403, "The Creator Hub is for players with the Content Creator badge")

    async def own_listing(listing_id: str, user: dict) -> dict:
        d = await db.creator_listings.find_one({"id": listing_id, "status": "active"}, {"_id": 0})
        if not d or d["creator_id"] != user["id"]:  # creators only ever touch their own listings
            raise HTTPException(404, "Listing not found")
        return d

    def public_listing(d: dict, viewer_id: str = "") -> dict:
        sold_out = d["availability"] == "sold_out" or (d.get("stock") is not None and d["stock"] <= 0)
        out = {k: d.get(k) for k in ("id", "creator_id", "kind", "title", "description", "images", "price_cents", "checkout",
                                     "external_url", "availability", "stock", "created_at", "updated_at", "delivery_note")}
        out["sold_out"] = sold_out
        out["has_file"] = bool(d.get("file_id"))
        if viewer_id != d["creator_id"]:
            out.pop("delivery_note")  # shown to buyers after purchase only
        return out

    async def hub_profile(user_id: str) -> dict:
        p = await db.creator_profiles.find_one({"user_id": user_id}, {"_id": 0}) or {}
        return {**HubProfileIn().model_dump(), **{k: v for k, v in p.items() if k not in ("user_id", "_id")}}

    # ---------- public ----------
    @router.get("/creators/{user_id}/hub")
    async def get_hub(user_id: str, user=Depends(optional_user)):
        u = await db.users.find_one({"id": user_id}, {"_id": 0, "id": 1, "badges": 1, "username": 1})
        if not u:
            raise HTTPException(404, "Player not found")
        if not is_creator(u):
            return {"is_creator": False}
        profile = await hub_profile(user_id)
        listings = await db.creator_listings.find(
            {"creator_id": user_id, "status": "active", "availability": {"$ne": "hidden"}}, {"_id": 0}).sort("created_at", -1).to_list(100)
        featured = []
        if profile["featured_post_ids"]:
            docs = await db.posts.find({"id": {"$in": profile["featured_post_ids"]}, "author_id": user_id}, {"_id": 0}).to_list(6)
            order = {pid: i for i, pid in enumerate(profile["featured_post_ids"])}
            featured = await serialize_posts(sorted(docs, key=lambda d: order.get(d["id"], 99)), user["id"])
        return {"is_creator": True, "profile": profile, "listings": [public_listing(d, user["id"]) for d in listings], "featured_posts": featured}

    @router.get("/creator-listings/{listing_id}")
    async def get_listing(listing_id: str, user=Depends(optional_user)):
        d = await db.creator_listings.find_one({"id": listing_id, "status": "active"}, {"_id": 0})
        if not d or (d["availability"] == "hidden" and d["creator_id"] != user["id"]):
            raise HTTPException(404, "Listing not found")
        creator = await db.users.find_one({"id": d["creator_id"]}, card_fields)
        if not is_creator(await db.users.find_one({"id": d["creator_id"]}, {"_id": 0, "id": 1, "badges": 1})):
            raise HTTPException(404, "Listing not found")
        if user["id"] != d["creator_id"]:
            await db.creator_listings.update_one({"id": listing_id}, {"$inc": {"views": 1}})
        out = public_listing(d, user["id"])
        out["creator"] = author_card(creator, d["creator_id"])
        order = await db.creator_orders.find_one({"listing_id": listing_id, "buyer_id": user["id"]}, {"_id": 0}, sort=[("created_at", -1)]) if user["id"] else None
        out["purchased"] = bool(order)
        if order:
            out["delivery_note"] = d.get("delivery_note", "")
        return out

    # ---------- creator: profile ----------
    @router.get("/creator-hub/me")
    async def my_hub(user=Depends(current_user)):
        require_creator(user)
        listings = await db.creator_listings.find({"creator_id": user["id"], "status": "active"}, {"_id": 0}).sort("created_at", -1).to_list(200)
        files = {f["id"]: f for f in await db.creator_files.find({"owner_id": user["id"]}, {"_id": 0, "id": 1, "filename": 1, "size": 1}).to_list(500)}
        rows = []
        for d in listings:
            row = public_listing(d, user["id"])
            row.update(views=d.get("views", 0), sales=d.get("sales", 0), revenue_cents=d.get("revenue_cents", 0),
                       file_id=d.get("file_id"), file=files.get(d.get("file_id")))
            rows.append(row)
        return {"profile": await hub_profile(user["id"]), "listings": rows}

    @router.put("/creator-hub/me/profile")
    async def save_profile(data: HubProfileIn, user=Depends(current_user)):
        require_creator(user)
        own_posts = {p["id"] async for p in db.posts.find({"id": {"$in": data.featured_post_ids}, "author_id": user["id"]}, {"_id": 0, "id": 1})}
        doc = data.model_dump()
        doc["featured_post_ids"] = [p for p in data.featured_post_ids if p in own_posts]
        await db.creator_profiles.update_one({"user_id": user["id"]}, {"$set": {**doc, "updated_at": now_iso()}, "$setOnInsert": {"created_at": now_iso()}}, upsert=True)
        return await hub_profile(user["id"])

    # ---------- creator: files for digital downloads (private; never served by /api/files) ----------
    @router.post("/creator-hub/files")
    async def upload_file(file: UploadFile = File(...), user=Depends(current_user)):
        require_creator(user)
        name = (file.filename or "download").strip()[:120]
        ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
        ctype = (file.content_type or "application/octet-stream").lower()
        if ext in BLOCKED_EXT or ctype not in FILE_TYPES:
            raise HTTPException(400, "Upload a ZIP, PDF, image, audio, video, PSD or text file")
        data = await file.read()
        if not data or len(data) > MAX_FILE:
            raise HTTPException(413, "Files can be up to 60MB")
        path = f"{app_name}/creator-files/{user['id']}/{uuid.uuid4()}.{ext or FILE_TYPES[ctype]}"
        await run_in_threadpool(put_object, path, data, ctype)
        rec = {"id": str(uuid.uuid4()), "owner_id": user["id"], "storage_path": path, "filename": name, "content_type": ctype,
               "size": len(data), "created_at": now_iso()}
        await db.creator_files.insert_one(dict(rec))
        return {"id": rec["id"], "filename": name, "size": len(data)}

    # ---------- creator: listings ----------
    async def check_listing(data: ListingIn, user: dict) -> dict:
        if data.checkout == "external" and not data.external_url:
            raise HTTPException(400, "Add the link to your shop for this listing")
        if data.checkout == "randevu" and 0 < data.price_cents < 50:
            raise HTTPException(400, "Prices start at $0.50")
        if data.checkout == "randevu" and data.price_cents == 0:
            raise HTTPException(400, "Set a price, or link to your own shop")
        if data.kind == "digital" and data.checkout == "randevu" and not data.file_id:
            raise HTTPException(400, "Upload the file buyers will download")
        if data.file_id and not await db.creator_files.find_one({"id": data.file_id, "owner_id": user["id"]}):
            raise HTTPException(400, "That file isn't yours")
        doc = data.model_dump()
        if data.kind != "digital":
            doc["file_id"] = None
        if data.kind == "digital":
            doc["stock"] = None
        return doc

    @router.post("/creator-hub/listings")
    async def create_listing(data: ListingIn, user=Depends(current_user)):
        require_creator(user)
        if await db.creator_listings.count_documents({"creator_id": user["id"], "status": "active"}) >= 100:
            raise HTTPException(400, "You can have up to 100 listings")
        doc = await check_listing(data, user)
        doc.update(id=str(uuid.uuid4()), creator_id=user["id"], status="active", views=0, sales=0, revenue_cents=0, created_at=now_iso(), updated_at=now_iso())
        await db.creator_listings.insert_one(dict(doc))
        return public_listing(doc, user["id"])

    @router.put("/creator-hub/listings/{listing_id}")
    async def update_listing(listing_id: str, data: ListingIn, user=Depends(current_user)):
        require_creator(user)
        await own_listing(listing_id, user)
        doc = await check_listing(data, user)
        await db.creator_listings.update_one({"id": listing_id, "creator_id": user["id"]}, {"$set": {**doc, "updated_at": now_iso()}})
        return public_listing(await db.creator_listings.find_one({"id": listing_id}, {"_id": 0}), user["id"])

    @router.delete("/creator-hub/listings/{listing_id}")
    async def remove_listing(listing_id: str, user=Depends(current_user)):
        require_creator(user)
        await own_listing(listing_id, user)
        # Soft removal: past buyers keep their order and download.
        await db.creator_listings.update_one({"id": listing_id, "creator_id": user["id"]}, {"$set": {"status": "removed", "updated_at": now_iso()}})
        return {"ok": True}

    @router.get("/creator-hub/sales")
    async def my_sales(user=Depends(current_user)):
        require_creator(user)
        orders = await db.creator_orders.find({"creator_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
        buyers = {u["id"]: u async for u in db.users.find({"id": {"$in": list({o["buyer_id"] for o in orders})}}, card_fields)}
        since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
        recent = [o for o in orders if o["created_at"] >= since]
        days = {}
        for o in recent:
            days[o["created_at"][:10]] = days.get(o["created_at"][:10], 0) + o["creator_cents"]
        views = sum(d.get("views", 0) for d in await db.creator_listings.find({"creator_id": user["id"]}, {"_id": 0, "views": 1}).to_list(1000))
        return {
            "totals": {"orders": len(orders), "gross_cents": sum(o["amount_cents"] for o in orders), "earned_cents": sum(o["creator_cents"] for o in orders),
                       "pending_cents": sum(o["creator_cents"] for o in orders if o.get("payout_status", "pending") == "pending"),
                       "orders_30d": len(recent), "earned_30d_cents": sum(o["creator_cents"] for o in recent), "views": views},
            "daily": [{"day": k, "earned_cents": v} for k, v in sorted(days.items())],
            "orders": [{**{k: o.get(k) for k in ("id", "listing_id", "title", "kind", "amount_cents", "creator_cents", "created_at", "shipping", "status")},
                        "buyer": author_card(buyers.get(o["buyer_id"]), o["buyer_id"])} for o in orders[:50]],
        }

    # ---------- buying ----------
    @router.post("/creator-listings/{listing_id}/checkout")
    async def checkout(listing_id: str, data: ListingCheckoutIn, request: Request, user=Depends(current_user)):
        host = (request.headers.get("x-forwarded-host") or request.url.hostname or "").split(",")[0].split(":")[0].strip()
        if urlparse(data.origin_url).hostname not in (host, request.url.hostname):
            raise HTTPException(400, "Invalid origin_url")
        d = await db.creator_listings.find_one({"id": listing_id, "status": "active"}, {"_id": 0})
        if not d or d["availability"] != "available" or d["checkout"] != "randevu":
            raise HTTPException(400, "This listing can't be bought here")
        if d.get("stock") is not None and d["stock"] <= 0:
            raise HTTPException(400, "Sold out")
        if d["creator_id"] == user["id"]:
            raise HTTPException(400, "You can't buy your own listing")
        if not is_creator(await db.users.find_one({"id": d["creator_id"]}, {"_id": 0, "id": 1, "badges": 1})):
            raise HTTPException(400, "This shop is closed")
        if d["kind"] == "digital" and await db.creator_orders.find_one({"listing_id": listing_id, "buyer_id": user["id"]}):
            raise HTTPException(400, "You already own this download")
        lookup_key = f"listing:{listing_id}"
        open_tx = await db.payment_transactions.find_one(
            {"user_id": user["id"], "lookup_key": lookup_key, "payment_status": "pending", "checkout_url": {"$exists": True},
             "amount_cents": d["price_cents"], "created_at": {"$gt": datetime.now(timezone.utc) - timedelta(minutes=30)}}, {"_id": 0}, sort=[("created_at", -1)])
        if open_tx:
            return {"checkout_url": open_tx["checkout_url"], "session_id": open_tx["session_id"]}
        payments.stripe_ready()
        extra = {"shipping_address_collection": {"allowed_countries": ["US", "CA", "GB", "AU", "DE", "FR", "NL", "SE", "IE", "NZ"]}} if d["kind"] == "physical" else {}
        session = await run_in_threadpool(payments.create_checkout_session, dict(
            line_items=[{"price_data": {"currency": "usd", "unit_amount": d["price_cents"],
                                        "product_data": {"name": d["title"][:80], "metadata": {"listing_id": listing_id}}}, "quantity": 1}],
            mode="payment", success_url=f"{data.origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{data.origin_url}/listing/{listing_id}", payment_intent_data={"transfer_group": f"listing_{listing_id}"},
            metadata={"user_id": user["id"], "lookup_key": lookup_key}, **extra), False)
        await db.payment_transactions.insert_one({
            "session_id": session.id, "user_id": user["id"], "lookup_key": lookup_key, "listing_id": listing_id, "checkout_url": session.url,
            "amount_cents": d["price_cents"], "currency": "usd", "status": "initiated", "payment_status": "pending",
            "created_at": datetime.now(timezone.utc), "updated_at": datetime.now(timezone.utc)})
        return {"checkout_url": session.url, "session_id": session.id}

    async def fulfil(tx: dict) -> None:
        listing_id = tx["lookup_key"].split(":", 1)[1]
        d = await db.creator_listings.find_one({"id": listing_id}, {"_id": 0})
        if not d or await db.creator_orders.find_one({"session_id": tx["session_id"]}):
            return
        shipping = None
        if d["kind"] == "physical":
            try:
                import stripe
                s = (await run_in_threadpool(stripe.checkout.Session.retrieve, tx["session_id"])).to_dict()
                sd = (s.get("collected_information") or {}).get("shipping_details") or s.get("shipping_details") or {}
                if sd:
                    shipping = {"name": sd.get("name"), "address": sd.get("address")}
            except Exception as e:  # noqa: BLE001
                logger.warning("could not read shipping for %s: %s", tx["session_id"], e)
        amount = int(tx.get("amount_cents") or d["price_cents"])
        creator_cents = round(amount * CREATOR_SHARE)
        order = {"id": str(uuid.uuid4()), "session_id": tx["session_id"], "listing_id": listing_id, "creator_id": d["creator_id"],
                 "buyer_id": tx["user_id"], "kind": d["kind"], "title": d["title"], "file_id": d.get("file_id"), "amount_cents": amount,
                 "creator_cents": creator_cents, "platform_cents": amount - creator_cents, "payout_status": "pending",
                 "status": "paid", "shipping": shipping, "created_at": now_iso()}
        try:
            await db.creator_orders.insert_one(dict(order))
        except Exception:  # noqa: BLE001  unique session_id: a replayed webhook already fulfilled this
            return
        inc = {"sales": 1, "revenue_cents": amount}
        if d.get("stock") is not None:
            inc["stock"] = -1
        await db.creator_listings.update_one({"id": listing_id}, {"$inc": inc})
        await notify(d["creator_id"], tx["user_id"], "creator", None, f"bought {d['title']}")

    @router.get("/creator-orders/mine")
    async def my_orders(user=Depends(current_user)):
        orders = await db.creator_orders.find({"buyer_id": user["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
        creators = {u["id"]: u async for u in db.users.find({"id": {"$in": list({o["creator_id"] for o in orders})}}, card_fields)}
        return [{**{k: o.get(k) for k in ("id", "listing_id", "title", "kind", "amount_cents", "created_at", "shipping")},
                 "has_file": bool(o.get("file_id")), "creator": author_card(creators.get(o["creator_id"]), o["creator_id"])} for o in orders]

    @router.get("/creator-orders/by-session/{session_id}")
    async def order_by_session(session_id: str, user=Depends(current_user)):
        o = await db.creator_orders.find_one({"session_id": session_id, "buyer_id": user["id"]}, {"_id": 0})
        if not o:
            raise HTTPException(404, "Order not ready yet")
        return {k: o.get(k) for k in ("id", "listing_id", "title", "kind", "creator_id")} | {"has_file": bool(o.get("file_id"))}

    @router.get("/creator-orders/{order_id}/download")
    async def download(order_id: str, user=Depends(current_user)):
        o = await db.creator_orders.find_one({"id": order_id, "buyer_id": user["id"]}, {"_id": 0})
        if not o or not o.get("file_id"):
            raise HTTPException(404, "Download not found")
        f = await db.creator_files.find_one({"id": o["file_id"]}, {"_id": 0})
        if not f:
            raise HTTPException(404, "The creator removed this file")
        data, _ = await run_in_threadpool(get_object, f["storage_path"])
        safe = re.sub(r'[^A-Za-z0-9._ -]+', "_", f["filename"])
        return Response(data, media_type=f["content_type"], headers={"Content-Disposition": f'attachment; filename="{safe}"', "Cache-Control": "no-store"})

    async def public_image(path: str) -> bool:
        return bool(await db.creator_listings.find_one({"images": path, "status": "active"}, {"_id": 1})
                    or await db.creator_profiles.find_one({"projects.image_path": path}, {"_id": 1}))

    async def ensure_indexes() -> None:
        await db.creator_listings.create_index("id", unique=True)
        await db.creator_listings.create_index([("creator_id", 1), ("status", 1), ("created_at", -1)])
        await db.creator_listings.create_index("images")
        await db.creator_profiles.create_index("user_id", unique=True)
        await db.creator_profiles.create_index("projects.image_path")
        await db.creator_orders.create_index("session_id", unique=True)
        await db.creator_orders.create_index([("creator_id", 1), ("created_at", -1)])
        await db.creator_orders.create_index([("buyer_id", 1), ("listing_id", 1)])
        await db.creator_files.create_index("id", unique=True)

    return router, fulfil, public_image, ensure_indexes
