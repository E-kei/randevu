"""Stripe Checkout for the Pro Badge Store (one-time purchases)."""
import json
import logging
import os
from datetime import datetime, timezone
from urllib.parse import urlparse

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

logger = logging.getLogger(__name__)
TAX_MODE = "full"
PAID = ("paid", "no_payment_required")
OPEN = ["pending", "failed", "expired"]


def stripe_ready() -> None:
    key = os.environ.get("STRIPE_SECRET_KEY")
    if not key:
        raise HTTPException(503, "Payments are not configured yet")
    stripe.api_key = key


def now():
    return datetime.now(timezone.utc)


class CheckoutRequest(BaseModel):
    lookup_key: str
    origin_url: str


def create_checkout_session(kwargs: dict, managed: bool = True):
    """managed=False for marketplace sales: the platform must be the seller to transfer the creator's share."""
    if TAX_MODE == "full" and managed:
        try:
            return stripe.checkout.Session.create(**kwargs, managed_payments={"enabled": True})
        except stripe.InvalidRequestError as e:
            if "managed payments" not in str(e).lower() and "ineligible" not in str(e).lower():
                raise
    if TAX_MODE != "diy":
        if stripe.tax.Settings.retrieve().status == "active":
            return stripe.checkout.Session.create(**kwargs, automatic_tax={"enabled": True}, billing_address_collection="required")
        logger.warning("Stripe Tax is not set up (head office address in Stripe Tax settings); no tax charged")
    return stripe.checkout.Session.create(**kwargs)


def make_router(db, current_user, catalog: list, fulfil, pre_check, on_subscription=None) -> tuple[APIRouter, callable]:
    router = APIRouter(prefix="/api")
    catalog_ids = {e["emergent_product_id"] for e in catalog}

    def sync_catalog() -> None:
        products = {p.to_dict().get("metadata", {}).get("emergent_product_id"): p
                    for p in stripe.Product.list(active=True).auto_paging_iter()}
        for entry in catalog:
            product = products.get(entry["emergent_product_id"]) or stripe.Product.create(
                name=entry["name"], tax_code=entry["tax_code"],
                metadata={"managed_by": "emergent", "emergent_product_id": entry["emergent_product_id"]})
            for p in entry["prices"]:
                found = stripe.Price.list(lookup_keys=[p["lookup_key"]], active=True, limit=1).data
                if found and found[0].product != product.id:
                    logger.error("lookup_key %s held by another product", p["lookup_key"])
                    continue
                if found and (found[0].unit_amount != p["amount"] or found[0].currency != p["currency"]):
                    stripe.Price.modify(found[0].id, active=False)
                    found = []
                if not found:
                    stripe.Price.create(product=product.id, unit_amount=p["amount"], currency=p["currency"],
                                        lookup_key=p["lookup_key"], transfer_lookup_key=True)

    async def sync_catalog_on_startup():
        if os.environ.get("STRIPE_MODE") == "live" or not os.environ.get("STRIPE_SECRET_KEY"):
            return
        stripe_ready()
        try:
            await run_in_threadpool(sync_catalog)
        except stripe.StripeError as e:
            logger.error("Stripe catalog sync failed: %s", e)

    create_session = create_checkout_session

    @router.post("/payments/checkout")
    async def checkout(req: CheckoutRequest, request: Request, user=Depends(current_user)):
        host = (request.headers.get("x-forwarded-host") or request.url.hostname or "").split(",")[0].split(":")[0].strip()
        if urlparse(req.origin_url).hostname not in (host, request.url.hostname):
            raise HTTPException(400, "Invalid origin_url")
        await pre_check(user, req.lookup_key)
        stripe_ready()
        prices = (await run_in_threadpool(stripe.Price.list, lookup_keys=[req.lookup_key], active=True, limit=1, expand=["data.product"])).data
        if not prices or prices[0].product.metadata.get("emergent_product_id") not in catalog_ids:
            raise HTTPException(400, "Unknown product")
        price = prices[0]
        session = await run_in_threadpool(create_session, dict(
            line_items=[{"price": price.id, "quantity": 1}], mode="payment",
            success_url=f"{req.origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{req.origin_url}/payment/cancel",
            metadata={"user_id": user["id"], "lookup_key": req.lookup_key}))
        await db.payment_transactions.insert_one({
            "session_id": session.id, "user_id": user["id"], "lookup_key": req.lookup_key,
            "amount_cents": price.unit_amount or 0, "currency": price.currency,
            "status": "initiated", "payment_status": "pending", "created_at": now(), "updated_at": now()})
        return {"checkout_url": session.url, "session_id": session.id}

    async def mark_paid(s: dict) -> None:
        await db.payment_transactions.update_one(
            {"session_id": s["id"], "payment_status": {"$in": OPEN}},
            {"$set": {"status": "completed", "payment_status": "paid", "stripe_customer_id": s.get("customer"),
                      "stripe_subscription_id": s.get("subscription"), "subscription_status": "active" if s.get("subscription") else None,
                      "stripe_payment_intent_id": s.get("payment_intent"), "updated_at": now()}})
        tx = await db.payment_transactions.find_one({"session_id": s["id"], "payment_status": "paid"}, {"_id": 0})
        if not tx:
            meta = s.get("metadata") or {}
            if not (meta.get("user_id") and meta.get("lookup_key")):
                return
            tx = {"user_id": meta["user_id"], "lookup_key": meta["lookup_key"], "fulfilled": False, "session_id": s["id"],
                  "stripe_payment_intent_id": s.get("payment_intent"), "stripe_subscription_id": s.get("subscription"), "amount_cents": s.get("amount_total") or 0, "currency": s.get("currency") or "usd"}
        if not tx.get("fulfilled"):
            await fulfil(tx)  # idempotent grant, retried until it succeeds
            await db.payment_transactions.update_one({"session_id": s["id"]}, {"$set": {"fulfilled": True}})

    @router.get("/payments/status/{session_id}")
    async def payment_status(session_id: str):
        record = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        if not record:
            raise HTTPException(404, "Payment not found")
        if record["payment_status"] in OPEN or (record["payment_status"] == "paid" and not record.get("fulfilled")):
            stripe_ready()
            try:
                s = await run_in_threadpool(stripe.checkout.Session.retrieve, session_id)
                if s.payment_status in PAID:
                    await mark_paid(s.to_dict())
                    record = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
            except stripe.StripeError:
                pass
        return {k: record.get(k) for k in ("session_id", "status", "payment_status", "lookup_key", "amount_cents", "currency")}

    @router.post("/stripe/webhook")
    async def stripe_webhook(request: Request):
        stripe_ready()
        payload, secret = await request.body(), os.environ.get("STRIPE_WEBHOOK_SECRET")
        try:
            if secret:
                event = stripe.Webhook.construct_event(payload, request.headers.get("stripe-signature", ""), secret)
            else:
                event = await run_in_threadpool(stripe.Event.retrieve, json.loads(payload)["id"])
        except (ValueError, KeyError, TypeError, stripe.SignatureVerificationError, stripe.InvalidRequestError):
            raise HTTPException(400, "Invalid event")
        event = event.to_dict()
        obj, t = event["data"]["object"], event["type"]
        if t in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
            if obj.get("payment_status") in PAID:
                await mark_paid(obj)
        elif t in ("checkout.session.async_payment_failed", "checkout.session.expired"):
            state = "failed" if t.endswith("failed") else "expired"
            await db.payment_transactions.update_one(
                {"session_id": obj["id"], "payment_status": {"$ne": "paid"}},
                {"$set": {"status": state, "payment_status": state, "updated_at": now()}})
        elif t in ("customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted"):
            await db.payment_transactions.update_many(
                {"stripe_subscription_id": obj["id"]}, {"$set": {"subscription_status": obj["status"], "updated_at": now()}})
            if on_subscription:
                await on_subscription(obj)
        elif t == "charge.refunded":
            state = "refunded" if obj.get("refunded") else "partially_refunded"
            await db.payment_transactions.update_one(
                {"stripe_payment_intent_id": obj.get("payment_intent")},
                {"$set": {"status": state, "payment_status": state, "updated_at": now()}})
        return {"received": True}

    return router, sync_catalog_on_startup
