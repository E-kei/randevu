from itertools import zip_longest
import asyncio
import os
import logging
import time
import uuid
import json
from urllib.parse import urlparse
import re
import secrets
import xml.etree.ElementTree as ET
from contextlib import suppress
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional, Literal

import bcrypt
import hashlib
import httpx
import stripe
import jwt
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, Query, HTTPException, Depends, UploadFile, File, Header, Response
from fastapi.concurrency import run_in_threadpool
from pymongo.errors import DuplicateKeyError
from fastapi import Request
from fastapi.responses import HTMLResponse
from html import escape as html_escape
from motor.motor_asyncio import AsyncIOMotorClient

import push
from pydantic import BaseModel, Field, EmailStr
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from email_service import send_email, code_email_html  # noqa: E402  (needs env loaded)
import moderation  # noqa: E402
import payments  # noqa: E402
import og_images  # noqa: E402
import creator_hub  # noqa: E402
import emotes  # noqa: E402

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

JWT_SECRET = os.environ['JWT_SECRET']
JWT_ALG = "HS256"
TOKEN_DAYS = 30
APP_NAME = os.environ['APP_NAME']
EMERGENT_KEY = os.environ.get("EMERGENT_LLM_KEY")
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "users": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("email", ASCENDING)], name="email", unique=True),
        IndexModel([("username_lower", ASCENDING)], name="username_lower", unique=True),
    ],
    "posts": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
        IndexModel([("category", ASCENDING), ("created_at", DESCENDING)], name="cat_created"),
        IndexModel([("author_id", ASCENDING), ("created_at", DESCENDING)], name="author_created"),
        IndexModel([("game", ASCENDING)], name="game"),
    ],
    "comments": [
        IndexModel([("post_id", ASCENDING), ("created_at", ASCENDING)], name="post_created"),
    ],
    "follows": [
        IndexModel([("follower_id", ASCENDING), ("following_id", ASCENDING)], name="pair", unique=True),
        IndexModel([("following_id", ASCENDING)], name="following"),
    ],
    "files": [
        IndexModel([("storage_path", ASCENDING)], name="storage_path", unique=True),
    ],
    "notifications": [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)], name="user_created"),
        IndexModel([("user_id", ASCENDING), ("read", ASCENDING)], name="user_read"),
    ],
    "email_codes": [
        IndexModel([("user_id", ASCENDING), ("purpose", ASCENDING)], name="user_purpose"),
    ],
    "reports": [
        IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created"),
    ],
    "messages": [
        IndexModel([("post_id", ASCENDING), ("created_at", ASCENDING)], name="post_created"),
    ],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI()


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


api = APIRouter(prefix="/api")

Category = Literal["general", "forum", "highlight", "esports", "news", "lfg", "help"]
AVATAR_COLORS = ["#D4FF00", "#00E676", "#FF3D00", "#FFEA00", "#FF4081", "#18FFFF"]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------- Badges ----------------
# Titles only an admin can award. Users pick one of theirs to show beside their name.
BADGES = [
    {"id": "pro", "label": "Pro Player", "icon": "trophy", "color": "#FFC233"},
    {"id": "streamer", "label": "Streamer", "icon": "videocam", "color": "#B388FF"},
    {"id": "creator", "label": "Content Creator", "icon": "sparkles", "color": "#FF4FD8"},
    {"id": "moderator", "label": "Moderator", "icon": "shield-checkmark", "color": "#18FFFF"},
    {"id": "champion", "label": "Tournament Champ", "icon": "medal", "color": "#FF9100"},
    {"id": "coach", "label": "Coach", "icon": "school", "color": "#69F0AE"},
    {"id": "og", "label": "Sosen", "icon": "flame", "color": "#FF5252"},
    {"id": "helper", "label": "Top Helper", "icon": "help-buoy", "color": "#40C4FF"},
]
# Exclusive badges sold in the Pro Badge Store (price in cents). Edit here to change names or prices.
STORE_BADGES = [
    {"id": "legend", "label": "Legend", "icon": "diamond", "color": "#00E5FF", "price": 499},
    {"id": "clutch_king", "label": "Clutch King", "icon": "flash", "color": "#FFEA00", "price": 299},
    {"id": "neon_crown", "label": "Neon Crown", "icon": "star", "color": "#FF4081", "price": 199},
]
BADGES += [{k: b[k] for k in ("id", "label", "icon", "color")} for b in STORE_BADGES]
WELCOME_BADGE = {"id": "rookie", "label": "Rookie", "icon": "rocket", "color": "#69F0AE"}
BADGES.append(WELCOME_BADGE)
STORE_BY_KEY = {f"badge_{b['id']}": b for b in STORE_BADGES}
BADGE_IDS = {b["id"] for b in BADGES}
BADGE_LABEL = {b["id"]: b["label"] for b in BADGES}
CARD_FIELDS = {"_id": 0, "id": 1, "username": 1, "avatar_color": 1, "avatar_path": 1, "featured_badge": 1, "role": 1, "verified": 1}


def author_card(a: Optional[dict], fallback_id: str = "") -> dict:
    """Compact user info shown next to posts, comments, messages and activity."""
    a = a or {}
    return {
        "id": a.get("id", fallback_id), "username": a.get("username", "unknown"),
        "avatar_color": a.get("avatar_color", AVATAR_COLORS[0]), "avatar_path": a.get("avatar_path"),
        "badge": a.get("featured_badge"), "role": a.get("role", "user"), "verified": a.get("verified", False),
    }


# ---------------- Models ----------------
class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=20)
    email: EmailStr
    password: str = Field(min_length=8)
    games: List[str] = []
    avatar_color: Optional[str] = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserPublic(BaseModel):
    id: str
    username: str
    bio: str = ""
    avatar_color: str
    games: List[str] = []
    platforms: List[str] = []
    role: str = "user"
    created_at: str
    followers: int = 0
    following: int = 0
    posts: int = 0
    is_following: bool = False
    verified: bool = False
    is_blocked: bool = False
    avatar_path: Optional[str] = None
    banner_path: Optional[str] = None
    badges: List[str] = []
    featured_badge: Optional[str] = None
    has_password: bool = True
    next_username_change_at: Optional[str] = None
    creator_status: Optional[str] = None
    ad_free: bool = False
    news_topics: List[str] = []

class UserUpdate(BaseModel):
    bio: Optional[str] = Field(default=None, max_length=200)
    games: Optional[List[str]] = None
    platforms: Optional[List[str]] = None
    avatar_path: Optional[str] = Field(default=None, max_length=300)  # "" removes the photo
    banner_path: Optional[str] = Field(default=None, max_length=300)  # "" removes the banner
    featured_badge: Optional[str] = Field(default=None, max_length=30)  # "" hides the badge
    avatar_color: Optional[str] = Field(default=None, max_length=9)
    news_topics: Optional[List[str]] = Field(default=None, max_length=10)


class BadgeAwardIn(BaseModel):
    badge: str
    award: bool = True


class LogoIn(BaseModel):
    path: str = Field(default="", max_length=300)  # "" removes the logo


class LfgIn(BaseModel):
    platform: str = "PC"
    rank: str = ""
    slots: int = Field(default=4, ge=1, le=20)
    mic: bool = True


class PostIn(BaseModel):
    category: Category = "general"
    title: str = Field(default="", max_length=140)
    body: str = Field(default="", max_length=5000)
    game: str = Field(default="", max_length=60)
    media_path: Optional[str] = None
    media_type: Optional[Literal["image", "video"]] = None
    video_url: Optional[str] = None
    lfg: Optional[LfgIn] = None
    help_type: Optional[Literal["guide", "stuck"]] = None


class PostEditIn(BaseModel):
    title: str = Field(default="", max_length=140)
    body: str = Field(default="", max_length=5000)
    game: Optional[str] = Field(default=None, max_length=60)


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


# ---------------- Auth ----------------
def hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_pw(pw: str, h: Optional[str]) -> bool:
    if not h:  # Google-only accounts have no password
        return False
    try:
        return bcrypt.checkpw(pw.encode(), h.encode())
    except Exception:
        return False


def make_token(user_id: str) -> str:
    n = datetime.now(timezone.utc)
    return jwt.encode({"sub": user_id, "iat": n, "exp": n + timedelta(days=TOKEN_DAYS)}, JWT_SECRET, algorithm=JWT_ALG)


def decode_token(token: str) -> str:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
        return payload["sub"]
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid or expired token")


async def current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Not authenticated")
    uid = decode_token(authorization.split(" ", 1)[1])
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    if not user:
        raise HTTPException(401, "User not found")
    return user


GUEST = {"id": "", "username": "guest", "blocked": [], "games": [], "role": "guest"}


async def guest_or_user(authorization: Optional[str] = Header(default=None)) -> dict:
    """Signed-in user, or a read-only guest. Only used for public post permalinks."""
    if not authorization or not authorization.lower().startswith("bearer "):
        return GUEST
    try:
        uid = decode_token(authorization.split(" ", 1)[1])
    except HTTPException:
        return GUEST
    return await db.users.find_one({"id": uid}, {"_id": 0}) or GUEST


async def optional_user(authorization: Optional[str] = Header(default=None)) -> dict:
    """Visitors can browse signed out (read-only guest); actions still use current_user."""
    return await guest_or_user(authorization)


async def user_public(u: dict, viewer_id: Optional[str] = None, viewer_blocked: Optional[List[str]] = None) -> dict:
    followers = await db.follows.count_documents({"following_id": u["id"]})
    following = await db.follows.count_documents({"follower_id": u["id"]})
    posts = await db.posts.count_documents({"author_id": u["id"]})
    is_following = False
    if viewer_id and viewer_id != u["id"]:
        is_following = bool(await db.follows.find_one({"follower_id": viewer_id, "following_id": u["id"]}))
    out = UserPublic(
        id=u["id"], username=u["username"], bio=u.get("bio", ""), avatar_color=u.get("avatar_color", AVATAR_COLORS[0]),
        games=u.get("games", []), platforms=u.get("platforms", []), role=u.get("role", "user"),
        created_at=u["created_at"], followers=followers, following=following, posts=posts, is_following=is_following,
        verified=u.get("verified", False), is_blocked=bool(viewer_blocked and u["id"] in viewer_blocked),
        avatar_path=u.get("avatar_path"), banner_path=u.get("banner_path"), badges=[b for b in u.get("badges", []) if b in BADGE_IDS],
        featured_badge=u.get("featured_badge"), has_password=bool(u.get("password_hash")),
        next_username_change_at=next_username_change(u), creator_status=u.get("creator_status"), news_topics=u.get("news_topics", []), ad_free=bool(u.get("ad_free")) or bool(u.get("sub_badges")),
    ).model_dump()
    if viewer_id is not None and viewer_id != u["id"]:
        # account settings are only for the owner, not other players or signed-out visitors
        out.update(news_topics=[], has_password=False, next_username_change_at=None, ad_free=False)
    return out


USERNAME_COOLDOWN = timedelta(days=14)


def next_username_change(u: dict) -> Optional[str]:
    last = u.get("username_changed_at")
    if not last:
        return None
    nxt = datetime.fromisoformat(last) + USERNAME_COOLDOWN
    return nxt.isoformat() if nxt > datetime.now(timezone.utc) else None


class UsernameIn(BaseModel):
    username: str = Field(min_length=3, max_length=20)


async def create_user(username: str, email: str, password: str, games: List[str], role: str = "user", bio: str = "", verified: bool = False,
                      avatar_color: Optional[str] = None, welcome: bool = False) -> dict:
    doc = {
        "id": str(uuid.uuid4()), "username": username, "username_lower": username.lower(), "email": email.lower(),
        "password_hash": hash_pw(password), "role": role, "bio": bio, "games": games, "platforms": [],
        "avatar_color": avatar_color if avatar_color in AVATAR_COLORS else AVATAR_COLORS[hash(username) % len(AVATAR_COLORS)], "created_at": now_iso(),
        "verified": verified, "blocked": [],
    }
    if welcome:  # every new sign-up gets the free starter badge, shown right away
        doc.update({"badges": [WELCOME_BADGE["id"]], "featured_badge": WELCOME_BADGE["id"]})
    await db.users.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.post("/auth/register")
async def register(data: RegisterIn):
    if not re.fullmatch(r"[A-Za-z0-9_]+", data.username):
        raise HTTPException(400, "Username can only contain letters, numbers and _")
    if await db.users.find_one({"email": data.email.lower()}):
        raise HTTPException(409, "Email is already registered")
    if await db.users.find_one({"username_lower": data.username.lower()}):
        raise HTTPException(409, "Username is taken")
    if moderation.find_hate(data.username.replace("_", " ")) or moderation.find_hate(data.username):
        raise HTTPException(400, "Please pick a different username")
    u = await create_user(data.username, data.email, data.password, data.games[:20], avatar_color=data.avatar_color, welcome=True)
    return {"token": make_token(u["id"]), "user": await user_public(u)}


LOGIN_WINDOW = timedelta(minutes=15)
LOGIN_MAX_PER_EMAIL = 5
LOGIN_MAX_PER_IP = 20


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


@api.post("/auth/login")
async def login(data: LoginIn, request: Request):
    email, ip = data.email.lower(), client_ip(request)
    since = datetime.now(timezone.utc) - LOGIN_WINDOW
    # Record the attempt first so simultaneous guesses all count against the limit.
    attempt = await db.login_attempts.insert_one({"email": email, "ip": ip, "at": datetime.now(timezone.utc)})
    by_email = await db.login_attempts.find({"email": email, "at": {"$gt": since}}, {"_id": 0, "at": 1}).sort("at", 1).to_list(100)
    by_ip = await db.login_attempts.count_documents({"ip": ip, "at": {"$gt": since}})
    if len(by_email) > LOGIN_MAX_PER_EMAIL or by_ip > LOGIN_MAX_PER_IP:
        oldest = by_email[0]["at"] if len(by_email) > LOGIN_MAX_PER_EMAIL else since + timedelta(minutes=1)
        if oldest.tzinfo is None:
            oldest = oldest.replace(tzinfo=timezone.utc)
        mins = max(1, int(((oldest + LOGIN_WINDOW) - datetime.now(timezone.utc)).total_seconds() // 60) + 1)
        raise HTTPException(429, f"Too many sign-in attempts. Try again in {mins} minute{'s' if mins != 1 else ''}, or reset your password")
    u = await db.users.find_one({"email": email}, {"_id": 0})
    if not u or not verify_pw(data.password, u.get("password_hash")):
        raise HTTPException(401, "Incorrect email or password")
    # Success: this attempt doesn't count, and the account's counter resets; the network's failed tries still count.
    await db.login_attempts.delete_one({"_id": attempt.inserted_id})
    await db.login_attempts.update_many({"email": email}, {"$unset": {"email": ""}})
    return {"token": make_token(u["id"]), "user": await user_public(u)}


class GoogleSessionIn(BaseModel):
    session_id: str = Field(min_length=4, max_length=500)


EMERGENT_SESSION_URL = "https://api.emergent.sh/auth/v1/env/oauth/session-data"


async def unique_username(name: str, email: str) -> str:
    base = re.sub(r"[^A-Za-z0-9_]", "", (name or "").replace(" ", "")) or re.sub(r"[^A-Za-z0-9_]", "", email.split("@")[0])
    base = (base or "Player")[:16]
    if len(base) < 3:
        base = (base + "Gamer")[:16]
    cand = base
    for _ in range(50):
        if not await db.users.find_one({"username_lower": cand.lower()}, {"_id": 1}):
            return cand
        cand = f"{base}{uuid.uuid4().int % 10000}"[:20]
    return f"Player{uuid.uuid4().hex[:8]}"


@api.post("/auth/session")
async def google_session(data: GoogleSessionIn):
    """Emergent-managed Google sign-in: exchange the one-time session_id for an app token."""
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(EMERGENT_SESSION_URL, headers={"X-Session-ID": data.session_id})
    except httpx.HTTPError:
        raise HTTPException(401, "Google sign-in failed, please try again")
    if r.status_code != 200:
        raise HTTPException(401, "Google sign-in expired, please try again")
    info = r.json()
    email = str(info.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(401, "Google account has no email")
    u = await db.users.find_one({"email": email}, {"_id": 0})
    created = not u
    if u:
        # same email = same Randevu account; Google has verified the address
        await db.users.update_one({"id": u["id"]}, {"$set": {"verified": True, "google_linked": True}})
        u = await db.users.find_one({"id": u["id"]}, {"_id": 0})
    else:
        username = await unique_username(info.get("name", ""), email)
        u = await create_user(username, email, "", [], verified=True, welcome=True)
        await db.users.update_one({"id": u["id"]}, {"$set": {"password_hash": None, "google_linked": True}})
        u = await db.users.find_one({"id": u["id"]}, {"_id": 0})
    return {"token": make_token(u["id"]), "user": await user_public(u), "is_new": not u.get("games"), "created": created}


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    return await user_public(user)


# ---------------- Users ----------------
@api.put("/users/me/username")
async def change_username(data: UsernameIn, user=Depends(current_user)):
    new = data.username.strip()
    if not re.fullmatch(r"[A-Za-z0-9_]{3,20}", new):
        raise HTTPException(400, "Gamertag must be 3-20 letters, numbers or _")
    if new == user["username"]:
        return await user_public(user)
    nxt = next_username_change(user)
    if nxt:
        when = datetime.fromisoformat(nxt).strftime("%b %d, %Y")
        raise HTTPException(429, f"You can change your gamertag once every 2 weeks. Next change: {when}")
    if moderation.find_hate(new.replace("_", " ")) or moderation.find_hate(new):
        raise HTTPException(400, "Please pick a different gamertag")
    if await db.users.find_one({"username_lower": new.lower(), "id": {"$ne": user["id"]}}, {"_id": 1}):
        raise HTTPException(409, "That gamertag is taken")
    try:
        # condition on the previous change time so two simultaneous changes can't both pass the cooldown
        res = await db.users.update_one(
            {"id": user["id"], "username_changed_at": user.get("username_changed_at")},
            {"$set": {"username": new, "username_lower": new.lower(), "username_changed_at": now_iso()}})
    except DuplicateKeyError:
        raise HTTPException(409, "That gamertag is taken")
    if not res.modified_count:
        raise HTTPException(409, "Your gamertag was just changed. Refresh and try again")
    return await user_public(await db.users.find_one({"id": user["id"]}, {"_id": 0}))


@api.put("/users/me")
async def update_me(data: UserUpdate, user=Depends(current_user)):
    upd = {k: v for k, v in data.model_dump().items() if v is not None}
    if upd.get("bio"):
        await moderation.check_text(db, user, "profile bio", upd["bio"])
    if "news_topics" in upd:
        upd["news_topics"] = [t for t in NEWS_TOPICS if t in upd["news_topics"]]
    if "avatar_color" in upd and upd["avatar_color"] not in AVATAR_COLORS:
        raise HTTPException(400, "Pick one of the available colors")
    if "banner_path" in upd:
        if upd["banner_path"] == "":
            upd["banner_path"] = None
        else:
            await require_own_image(upd["banner_path"], user["id"])
    if "avatar_path" in upd:
        if upd["avatar_path"] == "":
            upd["avatar_path"] = None
        else:
            await require_own_image(upd["avatar_path"], user["id"])
    if "featured_badge" in upd:
        if upd["featured_badge"] == "":
            upd["featured_badge"] = None
        elif upd["featured_badge"] not in user.get("badges", []):
            raise HTTPException(400, "You don't have that badge")
    if upd:
        await db.users.update_one({"id": user["id"]}, {"$set": upd})
    u = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return await user_public(u)


async def require_own_image(path: str, user_id: str) -> None:
    rec = await db.files.find_one({"storage_path": path}, {"_id": 0})
    if not rec or rec.get("owner_id") != user_id or not str(rec.get("content_type", "")).startswith("image/"):
        raise HTTPException(400, "Upload an image first")


@api.get("/badges")
async def list_badges():
    return BADGES


class BadgeDefIn(BaseModel):
    label: str = Field(min_length=2, max_length=24)
    icon: str = Field(min_length=2, max_length=40, pattern=r"^[a-z0-9-]+$")
    color: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    for_sale: bool = False
    price_cents: int = Field(default=0, ge=0, le=99999)
    hidden: bool = False


async def reload_badges() -> None:
    """Rebuild the in-memory badge lists from the database (lists are mutated in place)."""
    docs = await db.badge_defs.find({}, {"_id": 0}).sort("sort", 1).to_list(500)
    visible = [d for d in docs if not d.get("hidden")]
    BADGES[:] = [{k: d[k] for k in ("id", "label", "icon", "color")} for d in visible]
    STORE_BADGES[:] = [{k: d[k] for k in ("id", "label", "icon", "color")} | {"price": d["price_cents"]} for d in visible if d.get("for_sale") and d.get("price_cents", 0) >= 50]
    STORE_BY_KEY.clear()
    STORE_BY_KEY.update({f"badge_{b['id']}": b for b in STORE_BADGES})
    BADGE_IDS.clear()
    BADGE_IDS.update(d["id"] for d in docs)
    BADGE_LABEL.clear()
    BADGE_LABEL.update({d["id"]: d["label"] for d in docs})


async def seed_badge_defs() -> None:
    store = {b["id"]: b["price"] for b in STORE_BADGES}
    for i, b in enumerate(list(BADGES)):
        await db.badge_defs.update_one({"id": b["id"]}, {"$setOnInsert": {
            **{k: b[k] for k in ("id", "label", "icon", "color")}, "for_sale": b["id"] in store, "price_cents": store.get(b["id"], 0),
            "hidden": False, "sort": i, "created_at": now_iso()}}, upsert=True)
    await db.badge_defs.update_one({"id": "og", "label": "OG Member"}, {"$set": {"label": "Sosen"}})
    await reload_badges()
    # One-time: players who bought badges outright before subscriptions keep them, and ad-free, forever.
    if not await db.app_meta.find_one({"id": "badge_subs_migration"}):
        paid = await db.payment_transactions.distinct("user_id", {"lookup_key": {"$regex": "^badge_"}, "payment_status": "paid"})
        sold = [b["id"] for b in STORE_BADGES]
        await db.users.update_many({"$or": [{"id": {"$in": paid}}, {"badges": {"$in": sold}}]}, {"$set": {"ad_free": True}})
        await db.app_meta.insert_one({"id": "badge_subs_migration", "at": now_iso()})


@api.get("/admin/badges")
async def admin_badges(user=Depends(current_user)):
    require_admin(user)
    return await db.badge_defs.find({}, {"_id": 0}).sort("sort", 1).to_list(500)


@api.post("/admin/badges")
async def admin_create_badge(data: BadgeDefIn, user=Depends(current_user)):
    require_admin(user)
    if data.for_sale and data.price_cents < 50:
        raise HTTPException(400, "Badges for sale cost at least $0.50")
    bid = re.sub(r"[^a-z0-9]+", "_", data.label.lower()).strip("_")[:24] or "badge"
    if await db.badge_defs.find_one({"id": bid}):
        bid = f"{bid}_{uuid.uuid4().hex[:4]}"
    count = await db.badge_defs.count_documents({})
    doc = {**data.model_dump(), "id": bid, "sort": count, "created_at": now_iso()}
    await db.badge_defs.insert_one(doc)
    await reload_badges()
    doc.pop("_id", None)
    return doc


@api.put("/admin/badges/{badge_id}")
async def admin_update_badge(badge_id: str, data: BadgeDefIn, user=Depends(current_user)):
    require_admin(user)
    if data.for_sale and data.price_cents < 50:
        raise HTTPException(400, "Badges for sale cost at least $0.50")
    if badge_id == WELCOME_BADGE["id"] and data.hidden:
        raise HTTPException(400, "The welcome badge can't be hidden")
    res = await db.badge_defs.update_one({"id": badge_id}, {"$set": {**data.model_dump(), "updated_at": now_iso()}})
    if not res.matched_count:
        raise HTTPException(404, "Badge not found")
    await reload_badges()
    return await db.badge_defs.find_one({"id": badge_id}, {"_id": 0})


@api.get("/users/{user_id}")
async def get_user(user_id: str, user=Depends(optional_user)):
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "User not found")
    return await user_public(u, user["id"], user.get("blocked", []))


@api.post("/users/{user_id}/follow")
async def toggle_follow(user_id: str, user=Depends(current_user)):
    if user_id == user["id"]:
        raise HTTPException(400, "You can't follow yourself")
    if not await db.users.find_one({"id": user_id}):
        raise HTTPException(404, "User not found")
    q = {"follower_id": user["id"], "following_id": user_id}
    if await db.follows.find_one(q):
        await db.follows.delete_one(q)
        following = False
    else:
        await db.follows.insert_one({**q, "created_at": now_iso()})
        following = True
        await notify(user_id, user["id"], "follow")
    return {"following": following, "followers": await db.follows.count_documents({"following_id": user_id})}


# ---------------- Activity ----------------
async def notify(recipient_id: str, actor_id: str, ntype: str, post_id: Optional[str] = None, text: str = ""):
    if recipient_id == actor_id:
        return
    nid = str(uuid.uuid4())
    await db.notifications.insert_one({
        "id": nid, "user_id": recipient_id, "actor_id": actor_id, "type": ntype,
        "post_id": post_id, "text": text[:140], "read": False, "created_at": now_iso(),
    })
    # Phone push (published iOS/Android builds only). Runs in the background so it never slows the request.
    actor = await db.users.find_one({"id": actor_id}, {"_id": 0, "username": 1}) or {}
    name = f"@{actor.get('username', 'someone')}"
    snippet = text[:120]
    data = {
        "like": {"title": "New like", "message": f"{name} liked your post", "action_url": f"/post/{post_id}"},
        "comment": {"title": f"{name} replied", "message": snippet or "New reply on your post", "action_url": f"/post/{post_id}"},
        "follow": {"title": "New follower", "message": f"{name} started following you", "action_url": f"/user/{actor_id}"},
        "join": {"title": "Squad update", "message": f"{name} joined your squad", "action_url": f"/post/{post_id}"},
        "message": {"title": f"{name} in your squad", "message": snippet or "New message", "action_url": f"/squad/{post_id}"},
        "badge": {"title": "You earned a badge", "message": f"{snippet} · show it beside your name in Edit profile", "action_url": f"/user/{recipient_id}"},
    }.get(ntype)
    if data:
        task = asyncio.create_task(push.send_push_safe([recipient_id], data, idempotency_key=nid))
        _push_tasks.add(task)
        task.add_done_callback(_push_tasks.discard)


_push_tasks: set = set()


class RegisterPushIn(BaseModel):
    platform: Literal["android", "ios"]
    device_token: str = Field(min_length=8, max_length=4096)


@api.post("/register-push", status_code=201)
async def register_push(data: RegisterPushIn, user=Depends(current_user)):
    """Links this phone to the signed-in user (user id comes from the token, never the body)."""
    await push.register_device(user["id"], data.platform, data.device_token)
    return {"status": "registered"}


@api.get("/activity")
async def list_activity(limit: int = Query(50, ge=1, le=100), user=Depends(current_user)):
    docs = await db.notifications.find({"user_id": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    actor_ids = list({d["actor_id"] for d in docs})
    post_ids = list({d["post_id"] for d in docs if d.get("post_id")})
    actors = {a["id"]: author_card(a) async for a in db.users.find({"id": {"$in": actor_ids}}, CARD_FIELDS)}
    posts = {p["id"]: p async for p in db.posts.find({"id": {"$in": post_ids}}, {"_id": 0, "id": 1, "title": 1, "body": 1, "category": 1})}
    out = []
    for d in docs:
        p = posts.get(d.get("post_id") or "")
        out.append({
            "id": d["id"], "type": d["type"], "read": d["read"], "created_at": d["created_at"], "text": d.get("text", ""),
            "post_id": d.get("post_id"), "post_title": (p.get("title") or p.get("body", "")[:60]) if p else None,
            "post_category": p.get("category") if p else None,
            "actor": actors.get(d["actor_id"], {"id": d["actor_id"], "username": "unknown", "avatar_color": AVATAR_COLORS[0]}),
        })
    return out


@api.get("/activity/unread")
async def unread_activity(user=Depends(current_user)):
    return {"count": await db.notifications.count_documents({"user_id": user["id"], "read": False})}


@api.post("/activity/read")
async def read_activity(user=Depends(current_user)):
    await db.notifications.update_many({"user_id": user["id"], "read": False}, {"$set": {"read": True}})
    return {"ok": True}


# ---------------- Posts ----------------
async def serialize_posts(docs: List[dict], viewer_id: str) -> List[dict]:
    author_ids = list({d["author_id"] for d in docs})
    authors = {a["id"]: a async for a in db.users.find({"id": {"$in": author_ids}}, {"_id": 0, "password_hash": 0, "email": 0})}
    with_comments = [d["id"] for d in docs if d.get("comment_count", 0) > 0]
    latest: dict = {}
    if with_comments:
        viewer = await db.users.find_one({"id": viewer_id}, {"_id": 0, "blocked": 1}) or {}
        match: dict = {"post_id": {"$in": with_comments}}
        if viewer.get("blocked"):
            match["author_id"] = {"$nin": viewer["blocked"]}
        async for row in db.comments.aggregate([
            {"$match": match},
            {"$sort": {"created_at": -1}},
            {"$group": {"_id": "$post_id", "body": {"$first": "$body"}, "author_id": {"$first": "$author_id"}, "created_at": {"$first": "$created_at"}}},
        ]):
            latest[row["_id"]] = row
        c_authors = {a["id"]: a["username"] async for a in db.users.find({"id": {"$in": list({r["author_id"] for r in latest.values()})}}, {"_id": 0, "id": 1, "username": 1})}
    out = []
    for d in docs:
        a = authors.get(d["author_id"], {})
        lc = latest.get(d["id"])
        latest_comment = {"body": lc["body"], "username": c_authors.get(lc["author_id"], "unknown"), "created_at": lc["created_at"]} if lc else None
        likes = d.get("likes", [])
        lfg = d.get("lfg")
        if lfg:
            joined = lfg.get("joined", [])
            lfg = {**lfg, "joined_count": len(joined), "is_joined": viewer_id in joined}
            lfg.pop("joined", None)
            if d["author_id"] != viewer_id:
                lfg.pop("invite_code", None)
        out.append({
            "id": d["id"], "category": d["category"], "title": d.get("title", ""), "body": d.get("body", ""),
            "game": d.get("game", ""), "media_path": d.get("media_path"), "media_type": d.get("media_type"),
            "video_url": d.get("video_url"), "lfg": lfg, "like_count": len(likes), "liked": viewer_id in likes,
            "comment_count": d.get("comment_count", 0), "created_at": d["created_at"],
            "help_type": d.get("help_type"), "solved": d.get("solved", False), "latest_comment": latest_comment,
            "squad_logo_path": d.get("squad_logo_path"), "emotes": d.get("emotes"),
            "author": author_card(a, d["author_id"]),
        })
    return await emote_attach(out)


@api.get("/search")
async def search(q: str = Query("", max_length=80), user=Depends(optional_user)):
    """Find players (by gamertag) and posts (title, text or game). Open to signed-out website visitors."""
    term = q.strip()
    if len(term) < 2:
        return {"users": [], "posts": []}
    rx = {"$regex": re.escape(term), "$options": "i"}
    blocked = user.get("blocked", [])
    uq: dict = {"username": rx}
    if blocked:
        uq["id"] = {"$nin": blocked}
    udocs = await db.users.find(uq, {"_id": 0}).limit(10).to_list(10)
    users = [await user_public(u, user["id"], blocked) for u in udocs]
    pq: dict = {"$or": [{"title": rx}, {"body": rx}, {"game": rx}]}
    if blocked:
        pq["author_id"] = {"$nin": blocked}
    pdocs = await db.posts.find(pq, {"_id": 0}).sort("created_at", -1).limit(30).to_list(30)
    return {"users": users, "posts": await serialize_posts(pdocs, user["id"])}


@api.get("/posts")
async def list_posts(
    category: Optional[str] = None, sort: Literal["new", "foryou", "top"] = "new", author_id: Optional[str] = None,
    game: Optional[str] = None, help_type: Optional[str] = None, limit: int = Query(20, ge=1, le=50), skip: int = Query(0, ge=0),
    user=Depends(optional_user),
):
    q: dict = {}
    if user.get("blocked"):
        q["author_id"] = {"$nin": user["blocked"]}
    if help_type:
        q["help_type"] = help_type
    if category:
        cats = category.split(",")
        q["category"] = {"$in": cats} if len(cats) > 1 else cats[0]
    if author_id:
        if author_id in user.get("blocked", []):
            return []
        q["author_id"] = author_id
    if game:
        q["game"] = {"$regex": f"^{re.escape(game)}$", "$options": "i"}
    if sort == "foryou":
        following = [f["following_id"] async for f in db.follows.find({"follower_id": user["id"]})]
        games = user.get("games", [])
        interest = []
        if following:
            interest.append({"author_id": {"$in": following}})
        if games:
            interest.append({"game": {"$in": [re.compile(f"^{re.escape(g)}$", re.I) for g in games]}})
        if interest:
            q["$or"] = interest
        docs = await db.posts.find(q, {"_id": 0}).sort("created_at", -1).limit(200).to_list(200)
        now = datetime.now(timezone.utc)

        def score(d):
            age_h = max((now - datetime.fromisoformat(d["created_at"])).total_seconds() / 3600, 0)
            return (len(d.get("likes", [])) * 2 + d.get("comment_count", 0) * 3 + 1) / ((age_h + 2) ** 1.3)

        docs.sort(key=score, reverse=True)
        docs = docs[skip: skip + limit]
    elif sort == "top":
        docs = await db.posts.find(q, {"_id": 0}).sort("created_at", -1).limit(300).to_list(300)
        docs.sort(key=lambda d: (len(d.get("likes", [])) * 2 + d.get("comment_count", 0) * 3, d["created_at"]), reverse=True)
        docs = docs[skip: skip + limit]
    else:
        docs = await db.posts.find(q, {"_id": 0}).sort("created_at", -1).skip(skip).limit(limit).to_list(limit)
    return await serialize_posts(docs, user["id"])


@api.post("/posts")
async def create_post(data: PostIn, user=Depends(current_user)):
    if not (data.title.strip() or data.body.strip() or data.media_path or data.video_url):
        raise HTTPException(400, "Post needs some content")
    if data.category == "forum" and not data.title.strip():
        raise HTTPException(400, "Forum threads need a title")
    if data.category == "highlight" and not (data.media_path or data.video_url):
        raise HTTPException(400, "Highlights need a clip or a video link")
    if data.category == "lfg" and not data.game.strip():
        raise HTTPException(400, "Tell squads which game you're playing")
    if data.category == "help" and not data.title.strip():
        raise HTTPException(400, "Give your help post a title")
    if data.video_url and data.video_url.strip() and not re.match(r"^https?://\S+$", data.video_url.strip()):
        raise HTTPException(400, "Video link must be a valid http(s) URL")
    has_link = bool((data.video_url or "").strip()) or data.media_type == "video" or bool(URL_RE.search(f"{data.title} {data.body}"))
    if has_link and not user.get("verified"):
        raise HTTPException(403, "Verify your account to post links and videos")
    if data.media_path:
        f = await db.files.find_one({"storage_path": data.media_path, "owner_id": user["id"]})
        if not f:
            raise HTTPException(400, "Unknown media")
    await moderation.check_text(db, user, "post", data.title, data.body, data.game)
    doc = {
        "id": str(uuid.uuid4()), "author_id": user["id"], "category": data.category, "title": data.title.strip(),
        "body": data.body.strip(), "game": data.game.strip(), "media_path": data.media_path,
        "media_type": data.media_type, "video_url": (data.video_url or "").strip() or None,
        "lfg": ({**data.lfg.model_dump(), "joined": [user["id"]]} if data.category == "lfg" and data.lfg else None),
        "likes": [], "comment_count": 0, "created_at": now_iso(),
        "help_type": (data.help_type or "stuck") if data.category == "help" else None, "solved": False,
    }
    if data.category == "lfg" and not doc["lfg"]:
        doc["lfg"] = {**LfgIn().model_dump(), "joined": [user["id"]]}
    doc["emotes"] = await emote_resolve(user, doc["title"], doc["body"])
    await db.posts.insert_one(doc)
    return (await serialize_posts([doc], user["id"]))[0]


@api.get("/posts/{post_id}")
async def get_post(post_id: str, user=Depends(guest_or_user)):
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Post not found")
    return (await serialize_posts([d], user["id"]))[0]


@api.delete("/posts/{post_id}")
async def delete_post(post_id: str, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id})
    if not d:
        raise HTTPException(404, "Post not found")
    if d["author_id"] != user["id"] and user.get("role") != "admin":
        raise HTTPException(403, "Not your post")
    await db.posts.delete_one({"id": post_id})
    await db.comments.delete_many({"post_id": post_id})
    await db.notifications.delete_many({"post_id": post_id})
    await db.messages.delete_many({"post_id": post_id})
    return {"ok": True}


@api.put("/posts/{post_id}")
async def edit_post(post_id: str, data: PostEditIn, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Post not found")
    if d["author_id"] != user["id"]:
        raise HTTPException(403, "You can only edit your own posts")
    title, body = data.title.strip(), data.body.strip()
    game = d.get("game", "") if data.game is None else data.game.strip()
    if not (title or body or d.get("media_path") or d.get("video_url")):
        raise HTTPException(400, "Post needs some content")
    if d["category"] in ("forum", "help") and not title:
        raise HTTPException(400, "This post needs a title")
    if d["category"] == "lfg" and not game:
        raise HTTPException(400, "Tell squads which game you're playing")
    if URL_RE.search(f"{title} {body}") and not user.get("verified"):
        raise HTTPException(403, "Verify your account to post links and videos")
    await moderation.check_text(db, user, "post edit", title, body, game)
    await db.posts.update_one({"id": post_id}, {"$set": {"title": title, "body": body, "game": game, "edited_at": now_iso(),
                                                          "emotes": await emote_resolve(user, title, body)}})
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    return (await serialize_posts([d], user["id"]))[0]


@api.post("/posts/{post_id}/like")
async def toggle_like(post_id: str, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"likes": 1, "author_id": 1, "title": 1, "body": 1})
    if not d:
        raise HTTPException(404, "Post not found")
    liked = user["id"] in d.get("likes", [])
    await db.posts.update_one({"id": post_id}, {"$pull" if liked else "$addToSet": {"likes": user["id"]}})
    if not liked:
        await notify(d["author_id"], user["id"], "like", post_id)
    d = await db.posts.find_one({"id": post_id}, {"likes": 1})
    return {"liked": not liked, "like_count": len(d.get("likes", []))}


@api.post("/posts/{post_id}/join")
async def toggle_join(post_id: str, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d or not d.get("lfg"):
        raise HTTPException(404, "Squad not found")
    if d["author_id"] == user["id"]:
        raise HTTPException(400, "You're the squad leader")
    joined = d["lfg"].get("joined", [])
    if user["id"] in joined:
        await db.posts.update_one({"id": post_id}, {"$pull": {"lfg.joined": user["id"]}})
    else:
        res = await db.posts.update_one(
            {"id": post_id, "$expr": {"$lt": [{"$size": "$lfg.joined"}, "$lfg.slots"]}},
            {"$addToSet": {"lfg.joined": user["id"]}},
        )
        if res.matched_count == 0:
            raise HTTPException(400, "Squad is full")
        await notify(d["author_id"], user["id"], "join", post_id)
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    return (await serialize_posts([d], user["id"]))[0]


@api.post("/posts/{post_id}/solve")
async def toggle_solved(post_id: str, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d or d.get("category") != "help":
        raise HTTPException(404, "Help post not found")
    if d["author_id"] != user["id"]:
        raise HTTPException(403, "Only the author can mark this solved")
    await db.posts.update_one({"id": post_id}, {"$set": {"solved": not d.get("solved", False)}})
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    return (await serialize_posts([d], user["id"]))[0]


# ---------------- Squad chat ----------------
async def squad_for_member(post_id: str, user_id: str) -> dict:
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d or not d.get("lfg"):
        raise HTTPException(404, "Squad not found")
    if user_id not in d["lfg"].get("joined", []):
        raise HTTPException(403, "Join the squad to see its chat")
    return d


@api.get("/squads/mine")
async def my_squads(user=Depends(current_user)):
    docs = await db.posts.find({"category": "lfg", "lfg.joined": user["id"]}, {"_id": 0}).sort("created_at", -1).limit(50).to_list(50)
    out = await serialize_posts(docs, user["id"])
    for p in out:
        last = await db.messages.find({"post_id": p["id"]}, {"_id": 0}).sort("created_at", -1).limit(1).to_list(1)
        p["last_message"] = last[0] if last else None
    out.sort(key=lambda p: (p["last_message"] or {}).get("created_at", p["created_at"]), reverse=True)
    return out


@api.get("/squads/{post_id}/messages")
async def list_messages(post_id: str, after: Optional[str] = None, user=Depends(current_user)):
    d = await squad_for_member(post_id, user["id"])
    q: dict = {"post_id": post_id}
    if after:
        q["created_at"] = {"$gt": after}
    docs = await db.messages.find(q, {"_id": 0}).sort("created_at", 1).limit(300).to_list(300)
    member_ids = d["lfg"].get("joined", [])
    members = [author_card(m) async for m in db.users.find({"id": {"$in": member_ids}}, CARD_FIELDS)]
    by_id = {m["id"]: m for m in members}
    for m in docs:
        m["author"] = by_id.get(m["author_id"]) or {"id": m["author_id"], "username": "former member", "avatar_color": AVATAR_COLORS[0]}
    return {"messages": await emote_attach(docs), "members": members, "leader_id": d["author_id"], "title": d.get("title") or d.get("game"),
            "logo_path": d.get("squad_logo_path")}


@api.put("/squads/{post_id}/logo")
async def set_squad_logo(post_id: str, data: LogoIn, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"_id": 0, "author_id": 1, "lfg": 1})
    if not d or not d.get("lfg"):
        raise HTTPException(404, "Squad not found")
    if d["author_id"] != user["id"]:
        raise HTTPException(403, "Only the squad leader can change the logo")
    path = data.path.strip() or None
    if path:
        await require_own_image(path, user["id"])
    await db.posts.update_one({"id": post_id}, {"$set": {"squad_logo_path": path}})
    return {"logo_path": path}


@api.post("/squads/{post_id}/messages")
async def send_message(post_id: str, data: MessageIn, user=Depends(current_user)):
    d = await squad_for_member(post_id, user["id"])
    await moderation.check_text(db, user, "squad chat", data.body)
    m = {"id": str(uuid.uuid4()), "post_id": post_id, "author_id": user["id"], "body": data.body.strip(), "created_at": now_iso(),
         "emotes": await emote_resolve(user, data.body)}
    await db.messages.insert_one(m)
    m.pop("_id", None)
    for member in d["lfg"].get("joined", []):
        await notify(member, user["id"], "message", post_id, m["body"])
    return (await emote_attach([{**m, "author": author_card(user)}]))[0]


@api.get("/posts/{post_id}/comments")
async def list_comments(post_id: str, user=Depends(guest_or_user)):
    q: dict = {"post_id": post_id}
    if user.get("blocked"):
        q["author_id"] = {"$nin": user["blocked"]}
    docs = await db.comments.find(q, {"_id": 0}).sort("created_at", 1).limit(200).to_list(200)
    ids = list({c["author_id"] for c in docs})
    authors = {a["id"]: a async for a in db.users.find({"id": {"$in": ids}}, CARD_FIELDS)}
    liked = {x["comment_id"] async for x in db.comment_likes.find({"user_id": user["id"], "comment_id": {"$in": [c["id"] for c in docs]}}, {"_id": 0, "comment_id": 1})} if user.get("id") else set()
    return await emote_attach([{**c, "like_count": c.get("like_count", 0), "liked": c["id"] in liked,
                                "author": author_card(authors.get(c["author_id"]), c["author_id"])} for c in docs])


@api.post("/comments/{comment_id}/like")
async def like_comment(comment_id: str, user=Depends(current_user)):
    c = await db.comments.find_one({"id": comment_id}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Comment not found")
    try:
        await db.comment_likes.insert_one({"comment_id": comment_id, "user_id": user["id"], "created_at": now_iso()})
        await db.comments.update_one({"id": comment_id}, {"$inc": {"like_count": 1}})
        liked = True
        await notify(c["author_id"], user["id"], "like", c["post_id"], f"liked your comment: {c['body'][:60]}")
    except DuplicateKeyError:
        if (await db.comment_likes.delete_one({"comment_id": comment_id, "user_id": user["id"]})).deleted_count:
            await db.comments.update_one({"id": comment_id, "like_count": {"$gt": 0}}, {"$inc": {"like_count": -1}})
        liked = False
    d = await db.comments.find_one({"id": comment_id}, {"_id": 0, "like_count": 1})
    return {"liked": liked, "like_count": d.get("like_count", 0)}


@api.post("/posts/{post_id}/comments")
async def add_comment(post_id: str, data: CommentIn, user=Depends(current_user)):
    if not (p := await db.posts.find_one({"id": post_id}, {"author_id": 1})):
        raise HTTPException(404, "Post not found")
    await moderation.check_text(db, user, "comment", data.body)
    c = {"id": str(uuid.uuid4()), "post_id": post_id, "author_id": user["id"], "body": data.body.strip(), "created_at": now_iso(),
         "emotes": await emote_resolve(user, data.body)}
    await db.comments.insert_one(c)
    await notify(p["author_id"], user["id"], "comment", post_id, c["body"])
    c.pop("_id", None)
    await db.posts.update_one({"id": post_id}, {"$inc": {"comment_count": 1}})
    c.pop("_id", None)
    return (await emote_attach([{**c, "author": author_card(user)}]))[0]


@api.delete("/comments/{comment_id}")
async def delete_comment(comment_id: str, user=Depends(current_user)):
    c = await db.comments.find_one({"id": comment_id}, {"_id": 0})
    if not c:
        raise HTTPException(404, "Comment not found")
    p = await db.posts.find_one({"id": c["post_id"]}, {"_id": 0, "author_id": 1})
    if user["id"] not in (c["author_id"], (p or {}).get("author_id")) and user.get("role") != "admin":
        raise HTTPException(403, "You can't delete this comment")
    if (await db.comments.delete_one({"id": comment_id})).deleted_count:
        await db.posts.update_one({"id": c["post_id"]}, {"$inc": {"comment_count": -1}})
        await db.reports.update_many({"target_id": comment_id, "status": "open"}, {"$set": {"status": "removed", "resolved_by": user["id"]}})
    return {"ok": True}


# ---------------- Account security: email codes, reset, verification ----------------
URL_RE = re.compile(r"https?://\S+|www\.\S+\.\S+", re.I)
CODE_TTL_MIN = 15
MAX_CODE_ATTEMPTS = 5


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    email: EmailStr
    code: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8)


class CodeIn(BaseModel):
    code: str = Field(min_length=6, max_length=6)


class DeleteAccountIn(BaseModel):
    password: str  # Google-only accounts (no password) confirm by sending "DELETE"


class ReportIn(BaseModel):
    target_type: Literal["post", "user", "comment"]
    target_id: str
    reason: Literal["spam", "harassment", "inappropriate", "cheating", "other"]
    details: str = Field(default="", max_length=500)


async def issue_code(user: dict, purpose: str) -> None:
    recent = await db.email_codes.find_one({"user_id": user["id"], "purpose": purpose}, sort=[("created_at", -1)])
    if recent and datetime.fromisoformat(recent["created_at"]) > datetime.now(timezone.utc) - timedelta(seconds=60):
        raise HTTPException(429, "Please wait a minute before requesting another code")
    code = f"{secrets.randbelow(1_000_000):06d}"
    await db.email_codes.delete_many({"user_id": user["id"], "purpose": purpose})
    await db.email_codes.insert_one({
        "id": str(uuid.uuid4()), "user_id": user["id"], "purpose": purpose, "code_hash": hash_pw(code), "attempts": 0,
        "created_at": now_iso(), "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=CODE_TTL_MIN)).isoformat(),
    })
    subject, html = code_email_html(user["username"], code, purpose)
    await send_email(to=user["email"], subject=subject, html=html)


async def check_code(user_id: str, purpose: str, code: str) -> None:
    rec = await db.email_codes.find_one({"user_id": user_id, "purpose": purpose}, sort=[("created_at", -1)])
    if not rec or datetime.fromisoformat(rec["expires_at"]) < datetime.now(timezone.utc):
        raise HTTPException(400, "Code expired. Request a new one")
    if rec["attempts"] >= MAX_CODE_ATTEMPTS:
        raise HTTPException(429, "Too many attempts. Request a new code")
    if not verify_pw(code, rec["code_hash"]):
        await db.email_codes.update_one({"id": rec["id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(400, "That code isn't right")
    await db.email_codes.delete_many({"user_id": user_id, "purpose": purpose})


@api.post("/auth/forgot")
async def forgot_password(data: ForgotIn):
    u = await db.users.find_one({"email": data.email.lower()}, {"_id": 0})
    if u:
        try:
            await issue_code(u, "reset")
        except HTTPException as e:
            if e.status_code == 429:
                raise
            logger.error("reset email failed: %s", e.detail)
            raise HTTPException(503, "Couldn't send the email right now, try again shortly")
    return {"ok": True, "message": "If that email has an account, a 6-digit code is on its way"}


@api.post("/auth/reset")
async def reset_password(data: ResetIn):
    u = await db.users.find_one({"email": data.email.lower()}, {"_id": 0})
    if not u:
        raise HTTPException(400, "That code isn't right")
    await check_code(u["id"], "reset", data.code)
    await db.users.update_one({"id": u["id"]}, {"$set": {"password_hash": hash_pw(data.new_password), "verified": True}})
    u = await db.users.find_one({"id": u["id"]}, {"_id": 0})
    return {"token": make_token(u["id"]), "user": await user_public(u)}


@api.post("/auth/verify/send")
async def send_verify(user=Depends(current_user)):
    if user.get("verified"):
        return {"ok": True, "already_verified": True}
    await issue_code(user, "verify")
    return {"ok": True}


@api.post("/auth/verify/confirm")
async def confirm_verify(data: CodeIn, user=Depends(current_user)):
    await check_code(user["id"], "verify", data.code)
    await db.users.update_one({"id": user["id"]}, {"$set": {"verified": True, "verified_at": now_iso()}})
    return await user_public(await db.users.find_one({"id": user["id"]}, {"_id": 0}))


@api.delete("/users/me")
async def delete_account(data: DeleteAccountIn, user=Depends(current_user)):
    if user.get("password_hash"):
        if not verify_pw(data.password, user["password_hash"]):
            raise HTTPException(401, "Incorrect password")
    elif data.password != "DELETE":
        raise HTTPException(401, "Type DELETE to confirm")
    if user.get("role") == "admin":
        raise HTTPException(400, "The admin account can't be deleted from the app")
    uid = user["id"]
    # Stop billing first: a deleted account can't reach the store to cancel.
    live = await db.badge_subscriptions.find({"user_id": uid, "status": {"$nin": list(SUB_DEAD)}}, {"_id": 0, "sub_id": 1}).to_list(50)
    for r in live:
        try:
            payments.stripe_ready()
            await run_in_threadpool(stripe.Subscription.cancel, r["sub_id"])
        except stripe.error.InvalidRequestError:
            pass  # already cancelled at Stripe
        except Exception as e:  # noqa: BLE001
            logger.error("could not cancel subscription %s on delete: %s", r["sub_id"], e)
            raise HTTPException(503, "We couldn't stop your badge subscription. Please try again in a minute.")
    await db.badge_subscriptions.update_many({"user_id": uid}, {"$set": {"status": "canceled", "updated_at": now_iso()}})
    open_tx = await db.payment_transactions.find({"user_id": uid, "payment_status": "pending", "session_id": {"$exists": True}}, {"_id": 0, "session_id": 1}).to_list(50)
    for t in open_tx:
        try:
            await run_in_threadpool(stripe.checkout.Session.expire, t["session_id"])
        except Exception:  # noqa: BLE001
            pass  # already completed or expired
    post_ids = [p["id"] async for p in db.posts.find({"author_id": uid}, {"id": 1})]
    await db.comments.delete_many({"$or": [{"author_id": uid}, {"post_id": {"$in": post_ids}}]})
    await db.messages.delete_many({"$or": [{"author_id": uid}, {"post_id": {"$in": post_ids}}]})
    await db.notifications.delete_many({"$or": [{"user_id": uid}, {"actor_id": uid}, {"post_id": {"$in": post_ids}}]})
    await db.follows.delete_many({"$or": [{"follower_id": uid}, {"following_id": uid}]})
    await db.posts.delete_many({"author_id": uid})
    await db.posts.update_many({"likes": uid}, {"$pull": {"likes": uid}})
    await db.posts.update_many({"lfg.joined": uid}, {"$pull": {"lfg.joined": uid}})
    await db.users.update_many({"blocked": uid}, {"$pull": {"blocked": uid}})
    await db.email_codes.delete_many({"user_id": uid})
    # creator's packs leave the marketplace; buyers keep what they bought
    await db.emote_packs.update_many({"creator_id": uid, "status": {"$ne": "removed"}}, {"$set": {"status": "removed", "updated_at": now_iso()}})
    thread_ids = [t["id"] async for t in db.dm_threads.find({"members": uid}, {"id": 1})]
    await db.dm_messages.delete_many({"thread_id": {"$in": thread_ids}})
    await db.dm_threads.delete_many({"id": {"$in": thread_ids}})
    await db.users.delete_one({"id": uid})
    return {"ok": True}


@api.post("/users/{user_id}/block")
async def toggle_block(user_id: str, user=Depends(current_user)):
    if user_id == user["id"]:
        raise HTTPException(400, "You can't block yourself")
    if not await db.users.find_one({"id": user_id}):
        raise HTTPException(404, "User not found")
    blocked = user_id in user.get("blocked", [])
    if blocked:
        await db.users.update_one({"id": user["id"]}, {"$pull": {"blocked": user_id}})
    else:
        await db.users.update_one({"id": user["id"]}, {"$addToSet": {"blocked": user_id}})
        await db.follows.delete_many({"$or": [{"follower_id": user["id"], "following_id": user_id}, {"follower_id": user_id, "following_id": user["id"]}]})
    return {"blocked": not blocked}


@api.get("/users/me/blocked")
async def list_blocked(user=Depends(current_user)):
    ids = user.get("blocked", [])
    return [u async for u in db.users.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "username": 1, "avatar_color": 1})]


@api.post("/reports")
async def create_report(data: ReportIn, user=Depends(current_user)):
    coll = {"post": db.posts, "user": db.users, "comment": db.comments}[data.target_type]
    if not await coll.find_one({"id": data.target_id}):
        raise HTTPException(404, "Content not found")
    await db.reports.insert_one({
        "id": str(uuid.uuid4()), "reporter_id": user["id"], "target_type": data.target_type, "target_id": data.target_id,
        "reason": data.reason, "details": data.details.strip(), "status": "open", "created_at": now_iso(),
    })
    return {"ok": True}


def require_admin(user: dict):
    if user.get("role") != "admin":
        raise HTTPException(403, "Admins only")


@api.post("/admin/users/{user_id}/badges")
async def award_badge(user_id: str, data: BadgeAwardIn, user=Depends(current_user)):
    require_admin(user)
    if data.badge not in BADGE_IDS:
        raise HTTPException(400, "Unknown badge")
    target = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not target:
        raise HTTPException(404, "User not found")
    if data.award:
        if data.badge not in target.get("badges", []):
            await db.users.update_one({"id": user_id}, {"$addToSet": {"badges": data.badge}})
            # first badge is shown automatically; users can change it in Edit profile
            if not target.get("featured_badge"):
                await db.users.update_one({"id": user_id}, {"$set": {"featured_badge": data.badge}})
            await notify(user_id, user["id"], "badge", None, BADGE_LABEL[data.badge])
    else:
        await db.users.update_one({"id": user_id}, {"$pull": {"badges": data.badge}})
        if target.get("featured_badge") == data.badge:
            await db.users.update_one({"id": user_id}, {"$set": {"featured_badge": None}})
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    return await user_public(u, user["id"], user.get("blocked", []))


@api.get("/admin/reports")
async def admin_reports(user=Depends(current_user)):
    require_admin(user)
    docs = await db.reports.find({"status": "open"}, {"_id": 0}).sort("created_at", -1).limit(100).to_list(100)
    for r in docs:
        if r["target_type"] == "post":
            p = await db.posts.find_one({"id": r["target_id"]}, {"_id": 0, "title": 1, "body": 1})
            r["preview"] = (p.get("title") or p.get("body", ""))[:120] if p else "(deleted)"
        elif r["target_type"] == "comment":
            c = await db.comments.find_one({"id": r["target_id"]}, {"_id": 0, "body": 1, "post_id": 1})
            r["preview"] = c["body"][:120] if c else "(deleted)"
        else:
            u = await db.users.find_one({"id": r["target_id"]}, {"_id": 0, "username": 1})
            r["preview"] = f"@{u['username']}" if u else "(deleted)"
    return docs


@api.post("/admin/reports/{report_id}/resolve")
async def resolve_report(report_id: str, action: Literal["dismiss", "remove"] = "dismiss", user=Depends(current_user)):
    require_admin(user)
    r = await db.reports.find_one({"id": report_id}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Report not found")
    if action == "remove":
        if r["target_type"] == "post":
            await db.posts.delete_one({"id": r["target_id"]})
            await db.comments.delete_many({"post_id": r["target_id"]})
            await db.notifications.delete_many({"post_id": r["target_id"]})
        elif r["target_type"] == "comment":
            c = await db.comments.find_one({"id": r["target_id"]})
            if c:
                await db.comments.delete_one({"id": r["target_id"]})
                await db.posts.update_one({"id": c["post_id"]}, {"$inc": {"comment_count": -1}})
    await db.reports.update_many({"target_id": r["target_id"], "status": "open"}, {"$set": {"status": "removed" if action == "remove" else "dismissed", "resolved_by": user["id"]}})
    return {"ok": True}


# ---------------- Squad invites ----------------
@api.post("/squads/{post_id}/invite")
async def create_invite(post_id: str, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d or not d.get("lfg"):
        raise HTTPException(404, "Squad not found")
    if d["author_id"] != user["id"]:
        raise HTTPException(403, "Only the squad leader can invite")
    code = d["lfg"].get("invite_code")
    if not code:
        code = secrets.token_urlsafe(6).replace("-", "x").replace("_", "y")
        await db.posts.update_one({"id": post_id}, {"$set": {"lfg.invite_code": code}})
    return {"code": code}


@api.get("/invites/{code}")
async def get_invite(code: str, user=Depends(optional_user)):
    d = await db.posts.find_one({"lfg.invite_code": code}, {"_id": 0})
    if not d:
        raise HTTPException(404, "This invite link is invalid or expired")
    return (await serialize_posts([d], user["id"]))[0]


@api.post("/invites/{code}/join")
async def join_invite(code: str, user=Depends(current_user)):
    d = await db.posts.find_one({"lfg.invite_code": code}, {"_id": 0})
    if not d:
        raise HTTPException(404, "This invite link is invalid or expired")
    if user["id"] not in d["lfg"].get("joined", []):
        res = await db.posts.update_one(
            {"id": d["id"], "$expr": {"$lt": [{"$size": "$lfg.joined"}, "$lfg.slots"]}},
            {"$addToSet": {"lfg.joined": user["id"]}},
        )
        if res.matched_count == 0:
            raise HTTPException(400, "Squad is full")
        await notify(d["author_id"], user["id"], "join", d["id"])
    d = await db.posts.find_one({"id": d["id"]}, {"_id": 0})
    return (await serialize_posts([d], user["id"]))[0]


# ---------------- Storage ----------------
storage_key: Optional[str] = None


def init_storage() -> str:
    global storage_key
    if storage_key:
        return storage_key
    resp = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_KEY}, timeout=30)
    resp.raise_for_status()
    storage_key = resp.json()["storage_key"]
    return storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    global storage_key
    key = init_storage()
    resp = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=180)
    if resp.status_code == 503:
        storage_key = None
        key = init_storage()
        resp = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=180)
    if resp.status_code == 402:
        raise HTTPException(402, "Storage is out of credits, try again later")
    resp.raise_for_status()
    return resp.json()


def get_object(path: str) -> tuple[bytes, str]:
    key = init_storage()
    resp = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=120)
    resp.raise_for_status()
    return resp.content, resp.headers.get("Content-Type", "application/octet-stream")


MAX_UPLOAD = 60 * 1024 * 1024


@api.post("/upload")
async def upload(file: UploadFile = File(...), user=Depends(current_user)):
    ctype = (file.content_type or "application/octet-stream").lower()
    if not (ctype.startswith("image/") or ctype in moderation.VIDEO_TYPES):
        raise HTTPException(400, "Only images (JPG, PNG, WEBP, GIF) and videos (MP4, MOV, WEBM) are allowed")
    is_video = ctype.startswith("video/")
    if is_video and not user.get("verified"):
        raise HTTPException(403, "Verify your account to post links and videos")
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File too large (max 60MB)")
    if is_video:
        frames = await run_in_threadpool(moderation.video_frames, data)
    else:
        ctype, preview = await run_in_threadpool(moderation.sniff_image, data)
        frames = [preview]
    if await moderation.has_nudity(frames):
        kind = "video" if is_video else "picture"
        await moderation.alert(
            db, user, "nudity", f"tried to upload a {kind} that appears to contain nudity.",
            f"Your {kind} was blocked and not posted because it appears to contain nudity. Repeated attempts may get your account removed.")
        raise HTTPException(422, f"This {kind} appears to contain nudity, so it wasn't posted. Our moderators have been notified")
    ext = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/quicktime": "mov", "video/webm": "webm"}.get(ctype, "mp4")
    path = f"{APP_NAME}/uploads/{user['id']}/{uuid.uuid4()}.{ext}"
    result = await run_in_threadpool(put_object, path, data, ctype)
    await db.files.insert_one({
        "id": str(uuid.uuid4()), "storage_path": result["path"], "owner_id": user["id"], "original_filename": file.filename,
        "content_type": ctype, "size": len(data), "created_at": now_iso(),
    })
    return {"path": result["path"], "media_type": "video" if ctype.startswith("video/") else "image"}


_file_cache: dict[str, tuple[bytes, str]] = {}
MAX_CACHE_BYTES = 300 * 1024 * 1024


def _cache_put(path: str, data: bytes, ctype: str) -> None:
    while _file_cache and sum(len(v[0]) for v in _file_cache.values()) + len(data) > MAX_CACHE_BYTES:
        _file_cache.pop(next(iter(_file_cache)))
    _file_cache[path] = (data, ctype)


@api.get("/files/{path:path}")
async def download(path: str, token: Optional[str] = None, authorization: Optional[str] = Header(default=None), range_header: Optional[str] = Header(default=None, alias="Range")):
    raw = token or (authorization.split(" ", 1)[1] if authorization and " " in authorization else None)
    rec = await db.files.find_one({"storage_path": path})
    if not rec:
        raise HTTPException(404, "File not found")
    if raw:
        decode_token(raw)  # any signed-in user can view shared post media
    elif not (
        await db.posts.find_one({"media_path": path}, {"_id": 1})
        or await db.users.find_one({"$or": [{"avatar_path": path}, {"banner_path": path}]}, {"_id": 1})
        or await creator_public_image(path)
    ):
        # signed-out visitors (public post links, link previews) may only see post media and profile photos
        raise HTTPException(401, "Not authenticated")
    if path in _file_cache:
        data, ctype = _file_cache[path]
    else:
        data, ctype = await run_in_threadpool(get_object, path)
        if len(data) <= MAX_UPLOAD:
            _cache_put(path, data, ctype)
    media_type = rec.get("content_type", ctype)
    if media_type not in ("image/jpeg", "image/png", "image/webp", "image/gif") and media_type not in moderation.VIDEO_TYPES:
        media_type = "application/octet-stream"  # never serve active content (e.g. SVG/HTML) from the app origin
    size = len(data)
    base_headers = {"Cache-Control": "private, max-age=86400", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
                    "Content-Security-Policy": "default-src 'none'; sandbox"}
    m = re.match(r"bytes=(\d*)-(\d*)", range_header or "")
    if m and (m.group(1) or m.group(2)):
        if m.group(1):
            start = int(m.group(1))
            end = int(m.group(2)) if m.group(2) else size - 1
        else:
            start, end = max(0, size - int(m.group(2))), size - 1
        end = min(end, size - 1)
        if start > end or start >= size:
            return Response(status_code=416, headers={"Content-Range": f"bytes */{size}"})
        return Response(content=data[start:end + 1], status_code=206, media_type=media_type,
                        headers={**base_headers, "Content-Range": f"bytes {start}-{end}/{size}"})
    return Response(content=data, media_type=media_type, headers=base_headers)


# ---------------- External news (RSS) ----------------
FEEDS = {
    "news": ["https://www.gamespot.com/feeds/mashup/", "https://feeds.feedburner.com/ign/games-all"],
    "esports": ["https://www.dexerto.com/feed/category/esports/", "https://esportsinsider.com/feed"],
    "general": ["https://feeds.bbci.co.uk/news/rss.xml", "https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml",
                "https://feeds.skynews.com/feeds/rss/world.xml", "https://www.aljazeera.com/xml/rss/all.xml"],
    "tech": ["https://feeds.bbci.co.uk/news/technology/rss.xml", "https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml"],
    "entertainment": ["https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml", "https://rss.nytimes.com/services/xml/rss/nyt/Movies.xml"],
    "science": ["https://feeds.bbci.co.uk/news/science_and_environment/rss.xml", "https://rss.nytimes.com/services/xml/rss/nyt/Science.xml"],
    "gaming": ["https://www.gamespot.com/feeds/mashup/", "https://feeds.feedburner.com/ign/games-all"],
    "art": ["https://rss.nytimes.com/services/xml/rss/nyt/ArtandDesign.xml", "https://www.artnews.com/feed/"],
    "money": ["https://feeds.bbci.co.uk/news/business/rss.xml", "https://rss.nytimes.com/services/xml/rss/nyt/YourMoney.xml"],
}
NEWS_TOPICS = ["tech", "entertainment", "science", "gaming", "art", "money"]
_news_cache: dict[str, tuple[float, list]] = {}
MEDIA_NS = "{http://search.yahoo.com/mrss/}"


def _strip_html(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", s or "")).strip()


def parse_feed(xml: bytes, source: str) -> list:
    items = []
    root = ET.fromstring(xml)
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        if not title or not link:
            continue
        image = None
        for tag in (f"{MEDIA_NS}content", f"{MEDIA_NS}thumbnail", "enclosure"):
            el = it.find(tag)
            if el is not None and el.get("url"):
                image = el.get("url")
                break
        desc = _strip_html(it.findtext("description") or "")
        pub = it.findtext("pubDate") or ""
        try:
            from email.utils import parsedate_to_datetime
            pub_iso = parsedate_to_datetime(pub).astimezone(timezone.utc).isoformat()
        except Exception:
            pub_iso = now_iso()
        items.append({"id": str(uuid.uuid5(uuid.NAMESPACE_URL, link)), "title": _strip_html(title), "summary": desc[:280],
                      "link": link, "image": image, "source": source, "published_at": pub_iso})
    return items


@api.get("/external-news")
async def external_news(topic: Literal["news", "esports", "general", "tech", "entertainment", "science", "gaming", "art", "money"] = "news", user=Depends(optional_user)):
    return await fetch_news(topic)


async def fetch_news(topic: str, fresh: bool = False) -> list:
    cached = _news_cache.get(topic)
    # A pull-to-refresh re-reads the outlets, but at most once a minute per topic.
    max_age = 60 if fresh else (900 if cached and cached[1] else 120)
    if cached and time.time() - cached[0] < max_age:
        return cached[1]
    items: list = []
    async with httpx.AsyncClient(timeout=12, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0 Randevu"}) as c:
        results = await asyncio.gather(*[c.get(u) for u in FEEDS[topic]], return_exceptions=True)
    for url, r in zip(FEEDS[topic], results):
        if isinstance(r, Exception) or r.status_code != 200:
            logger.warning("feed failed %s", url)
            continue
        try:
            src = re.sub(r"^www\.|^feeds\.", "", httpx.URL(url).host).split(".")[0].upper()
            if "feedburner" in url:
                src = "IGN"
            src = next((n for k, n in (("bbci", "BBC"), ("nytimes", "NYT"), ("skynews", "SKY NEWS"), ("aljazeera", "AL JAZEERA"), ("theverge", "THE VERGE"), ("polygon", "POLYGON"), ("artnews", "ARTNEWS")) if k in url), src)
            items.extend(parse_feed(r.content, src)[:15])  # cap per source so every outlet shows up
        except Exception as e:
            logger.warning("feed parse failed %s: %s", url, e)
    items.sort(key=lambda x: x["published_at"], reverse=True)
    items = items[:40]
    _news_cache[topic] = (time.time(), items)
    return items


@api.get("/news-feed")
async def news_feed(topics: Optional[str] = None, fresh: bool = False, user=Depends(optional_user)):
    """Home-feed headlines: mainly gaming + esports news, with one story from the player's picked topics every third slot."""
    chosen = topics.split(",") if topics is not None else user.get("news_topics", [])
    picked = [t for t in NEWS_TOPICS if t in chosen and t != "gaming"]
    base_topics = ["news", "esports"]
    lists = await asyncio.gather(*[fetch_news(t, fresh) for t in base_topics + picked])

    def mix(names, lsts):
        return [it for row in zip_longest(*[[{**it, "topic": n} for it in l] for n, l in zip(names, lsts)]) for it in row if it]

    gaming = iter(mix(base_topics, lists[:2]))
    extra = iter(mix(picked, lists[2:]))
    out, seen = [], set()
    while len(out) < 60:
        batch = [next(gaming, None), next(gaming, None), next(extra, None)]
        if not any(batch):
            break
        for it in batch:
            if it and it["id"] not in seen:
                seen.add(it["id"])
                out.append(it)
    return out


# ---------------- Seed ----------------
async def seed():
    admin_email = os.environ["ADMIN_EMAIL"].lower()
    admin = await db.users.find_one({"email": admin_email})
    if not admin:
        # Created once only; never overwritten, so a password changed on the live app sticks.
        # If ADMIN_PASSWORD is missing, use a random one (reset it via "Forgot password" with ADMIN_EMAIL).
        admin_pw = os.environ.get("ADMIN_PASSWORD") or secrets.token_urlsafe(24)
        admin = await create_user("RandevuAdmin", admin_email, admin_pw, ["Valorant", "League of Legends"], role="admin", bio="Keeping the lobby clean.", verified=True)
    elif admin.get("role") != "admin":
        await db.users.update_one({"id": admin["id"]}, {"$set": {"role": "admin"}})
    demo = await db.users.find_one({"email": "demo@randevu.gg"})
    if not demo:
        demo = await create_user("NeonViper", "demo@randevu.gg", "Demo@12345", ["Valorant", "Apex Legends", "Fortnite"], bio="Duelist main. Clutch or kick.", verified=True)
    # sample badges (only set once, so later admin changes stick)
    if "badges" not in admin:
        await db.users.update_one({"id": admin["id"]}, {"$set": {"badges": ["moderator", "og"], "featured_badge": "moderator"}})
    if "badges" not in demo:
        await db.users.update_one({"id": demo["id"]}, {"$set": {"badges": ["pro", "streamer"], "featured_badge": "pro"}})
    if await db.posts.count_documents({"category": "help"}) == 0:
        t0 = datetime.now(timezone.utc)
        helps = [
            (admin, "guide", "Valorant for total beginners: your first 10 hours", "Start in Unrated, not Ranked. Pick one Controller or Sentinel agent and learn their utility. Crosshair placement beats aim: keep it at head height and pre-aim corners. Buy as a team, save as a team.", "Valorant", 45),
            (admin, "guide", "Apex Legends starter guide: landing, looting, surviving", "Avoid hot drops for your first matches. Grab armor first, then a close-range and a mid-range gun. Ping everything for your squad and always know where the ring is moving.", "Apex Legends", 90),
            (demo, "stuck", "Hardstuck Gold in League, what am I missing?", "I main mid, decent mechanics, but I keep losing after laning phase. How do I learn to roam and close out games?", "League of Legends", 25),
        ]
        for author, ht, title, body, game, mins in helps:
            await db.posts.insert_one({
                "id": str(uuid.uuid4()), "author_id": author["id"], "category": "help", "title": title, "body": body, "game": game,
                "media_path": None, "media_type": None, "video_url": None, "lfg": None, "help_type": ht, "solved": False,
                "likes": [], "comment_count": 0, "created_at": (t0 - timedelta(minutes=mins)).isoformat(),
            })
    if await db.posts.count_documents({}) > 0:
        return
    t = datetime.now(timezone.utc)
    samples = [
        (demo, "general", "", "Just hit Immortal after a 14 game win streak. Never doubted it for a second (I doubted it every second).", "Valorant", None, 5),
        (admin, "forum", "Best sensitivity settings for Apex in 2026?", "I keep over-flicking on long range fights. What DPI and in-game sens are you all running? Drop your setups below.", "Apex Legends", None, 30),
        (demo, "highlight", "1v4 Ace on Ascent", "Sheriff only. Watch till the end.", "Valorant", "https://www.youtube.com/watch?v=e_E9W2vsRbQ", 60),
        (admin, "esports", "Grand Finals this weekend", "Two titans meet in the bracket final. Who takes the trophy? Predictions thread is open.", "League of Legends", None, 120),
        (admin, "news", "Season patch notes dropped", "Big balance changes to duelists and a brand new map rotation. Read the highlights and share your hot takes.", "Valorant", None, 200),
        (demo, "lfg", "Need 2 for ranked grind", "Chill vibes, comms required. Plat to Diamond.", "Apex Legends", None, 15),
    ]
    for author, cat, title, body, game, video, mins in samples:
        await db.posts.insert_one({
            "id": str(uuid.uuid4()), "author_id": author["id"], "category": cat, "title": title, "body": body, "game": game,
            "media_path": None, "media_type": None, "video_url": video,
            "lfg": {"platform": "PC", "rank": "Plat - Diamond", "slots": 3, "mic": True, "joined": [author["id"]]} if cat == "lfg" else None,
            "likes": [], "comment_count": 0, "created_at": (t - timedelta(minutes=mins)).isoformat(),
        })


# ---------------- Direct messages ----------------
class DmStartIn(BaseModel):
    user_id: str = Field(min_length=1, max_length=64)


def _dm_blocked(a: dict, b: dict) -> bool:
    return b["id"] in (a.get("blocked") or []) or a["id"] in (b.get("blocked") or [])


async def _dm_thread_for(thread_id: str, user: dict) -> tuple[dict, dict]:
    t = await db.dm_threads.find_one({"id": thread_id, "members": user["id"]}, {"_id": 0})
    if not t:
        raise HTTPException(404, "Conversation not found")
    other_id = next((m for m in t["members"] if m != user["id"]), user["id"])
    other = await db.users.find_one({"id": other_id}, {"_id": 0}) or {"id": other_id, "username": "former player", "blocked": []}
    return t, other


@api.post("/dms/start")
async def dm_start(data: DmStartIn, user=Depends(current_user)):
    if data.user_id == user["id"]:
        raise HTTPException(400, "You can't message yourself")
    other = await db.users.find_one({"id": data.user_id}, {"_id": 0})
    if not other:
        raise HTTPException(404, "Player not found")
    if _dm_blocked(user, other):
        raise HTTPException(403, "You can't message this player")
    members = sorted([user["id"], other["id"]])
    key = "|".join(members)
    now = now_iso()
    await db.dm_threads.update_one(
        {"key": key},
        {"$setOnInsert": {"id": str(uuid.uuid4()), "key": key, "members": members, "last_message": None, "created_at": now, "updated_at": now, "read_at": {}}},
        upsert=True)
    t = await db.dm_threads.find_one({"key": key}, {"_id": 0, "id": 1})
    return {"id": t["id"]}


@api.get("/dms")
async def dm_list(user=Depends(current_user)):
    docs = await db.dm_threads.find({"members": user["id"], "last_message": {"$ne": None}}, {"_id": 0}).sort("updated_at", -1).limit(100).to_list(100)
    other_ids = [next((m for m in t["members"] if m != user["id"]), user["id"]) for t in docs]
    others = {u["id"]: u async for u in db.users.find({"id": {"$in": other_ids}}, {**CARD_FIELDS, "blocked": 1})}
    out = []
    for t, oid in zip(docs, other_ids):
        o = others.get(oid)
        if o and _dm_blocked(user, o):
            continue
        lm = t["last_message"]
        read = (t.get("read_at") or {}).get(user["id"], "")
        incoming = (t.get("last_in") or {}).get(user["id"]) or (lm["created_at"] if lm["author_id"] != user["id"] else "")
        unread = incoming > read
        out.append({"id": t["id"], "other": author_card(o, oid), "last_message": lm, "updated_at": t["updated_at"], "unread": unread})
    return out


@api.get("/dms/unread")
async def dm_unread(user=Depends(current_user)):
    return {"count": sum(1 for t in await dm_list(user) if t["unread"])}


@api.get("/dms/{thread_id}/messages")
async def dm_messages(thread_id: str, user=Depends(current_user)):
    t, other = await _dm_thread_for(thread_id, user)
    docs = await db.dm_messages.find({"thread_id": thread_id}, {"_id": 0}).sort("created_at", -1).limit(300).to_list(300)
    docs.reverse()
    seen = max((m["created_at"] for m in docs if m["author_id"] != user["id"]), default=None)
    if seen:  # only messages actually returned count as read
        await db.dm_threads.update_one({"id": thread_id}, {"$max": {f"read_at.{user['id']}": seen}})
    return {"id": thread_id, "other": author_card(other, other["id"]), "messages": await emote_attach(docs),
            "can_send": not _dm_blocked(user, other) and other.get("username") != "former player"}


@api.post("/dms/{thread_id}/messages")
async def dm_send(thread_id: str, data: MessageIn, user=Depends(current_user)):
    t, other = await _dm_thread_for(thread_id, user)
    if _dm_blocked(user, other) or other.get("username") == "former player":
        raise HTTPException(403, "You can't message this player")
    await moderation.check_text(db, user, "direct message", data.body)
    m = {"id": str(uuid.uuid4()), "thread_id": thread_id, "author_id": user["id"], "body": data.body.strip(), "created_at": now_iso(),
         "emotes": await emote_resolve(user, data.body)}
    await db.dm_messages.insert_one(m)
    m.pop("_id", None)
    await db.dm_threads.update_one({"id": thread_id}, {
        "$set": {"last_message": {"body": m["body"][:140], "author_id": user["id"], "created_at": m["created_at"]}},
        "$max": {"updated_at": m["created_at"], f"last_in.{other['id']}": m["created_at"]}})
    return (await emote_attach([m]))[0]


# ---------------- Post permalinks (link previews) ----------------
YT_RE = re.compile(r"(?:youtube\.com/(?:watch\?v=|shorts/|embed/)|youtu\.be/)([A-Za-z0-9_-]{6,})")


def public_origin(request: Request) -> str:
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0].strip()
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
    return f"{proto}://{host}"


@api.get("/p/{post_id}", response_class=HTMLResponse)
async def post_permalink(post_id: str, request: Request):
    """Shareable post URL: serves Open Graph tags to link-preview bots, then sends people to the post."""
    origin = public_origin(request)
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    if not d:
        return HTMLResponse(f'<!doctype html><meta http-equiv="refresh" content="0;url={origin}/">', status_code=404)
    author = await db.users.find_one({"id": d["author_id"]}, {"_id": 0, "username": 1}) or {"username": "player"}
    target = f"{origin}/post/{post_id}"
    title = (d.get("title") or "").strip() or f"@{author['username']} on Randevu"
    desc = re.sub(r"\s+", " ", (d.get("body") or "").strip())[:200] or f"A post by @{author['username']} on Randevu, the gamer community."
    image = f"{origin}/og-image.jpg"
    if d.get("media_path") and d.get("media_type") == "image":
        image = f"{origin}/api/files/{d['media_path']}"
    elif d.get("video_url") and (m := YT_RE.search(d["video_url"])):
        image = f"https://i.ytimg.com/vi/{m.group(1)}/hqdefault.jpg"
    return share_page(title, desc, image, target, "article", "post")


def share_page(title: str, desc: str, image: str, target: str, og_type: str, what: str, image_size: bool = False) -> HTMLResponse:
    """Tiny HTML page: link-preview bots read the Open Graph tags, people are sent on to the app."""
    e = lambda v: html_escape(v, quote=True)  # noqa: E731
    js_target = json.dumps(target).replace("<", "\\u003c")
    size = '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg">' if image_size else ""
    html = f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>{e(title)} · Randevu</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(target)}">
<meta property="og:type" content="{og_type}"><meta property="og:site_name" content="Randevu">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{e(image)}"><meta property="og:image:secure_url" content="{e(image)}">{size}<meta property="og:url" content="{e(target)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}"><meta name="twitter:image" content="{e(image)}">
<meta name="theme-color" content="#D4FF00">
<meta http-equiv="refresh" content="0;url={e(target)}">
</head><body style="background:#0A0B0F;color:#F3F4F6;font-family:sans-serif">
<p>Opening {what}… <a href="{e(target)}" style="color:#D4FF00">Continue to Randevu</a></p>
<script>location.replace({js_target})</script></body></html>"""
    return HTMLResponse(html, headers={"Cache-Control": "public, max-age=300"})


async def _object_bytes(path: Optional[str]) -> Optional[bytes]:
    if not path:
        return None
    try:
        data, _ = await run_in_threadpool(get_object, path)
        return data
    except Exception:  # noqa: BLE001
        return None


def _og_version(*parts) -> str:
    return hashlib.sha1("|".join(str(p) for p in parts).encode()).hexdigest()[:10]


_og_cache: dict = {}


def _og_store(key: str, jpg: bytes) -> None:
    if len(_og_cache) > 300:
        _og_cache.clear()
    _og_cache[key] = jpg


async def _profile_card(user_id: str):
    u = await db.users.find_one({"id": user_id, "deleted": {"$ne": True}}, {"_id": 0})
    if not u:
        return None, None
    badge = await db.badge_defs.find_one({"id": u.get("featured_badge")}, {"_id": 0, "label": 1, "color": 1}) if u.get("featured_badge") else None
    followers = await db.follows.count_documents({"following_id": u["id"]})
    posts = await db.posts.count_documents({"author_id": u["id"]})
    ver = _og_version(u["username"], u.get("bio"), u.get("avatar_color"), u.get("avatar_path"), u.get("banner_path"), badge, followers, posts)
    return u, {"badge": badge, "followers": followers, "posts": posts, "ver": ver}


@api.get("/og/user/{user_id}.jpg")
async def og_user_image(user_id: str):
    u, info = await _profile_card(user_id)
    if not u:
        raise HTTPException(404, "Player not found")
    key = f"u:{user_id}:{info['ver']}"
    if key in _og_cache:
        return Response(_og_cache[key], media_type="image/jpeg", headers={"Cache-Control": "public, max-age=600"})
    avatar, banner = await _object_bytes(u.get("avatar_path")), await _object_bytes(u.get("banner_path"))
    jpg = await run_in_threadpool(og_images.render_profile, u["username"], u.get("bio") or "", u.get("avatar_color") or AVATAR_COLORS[0],
                                  avatar, banner, info["badge"], info["followers"], info["posts"])
    complete = (avatar is not None or not u.get("avatar_path")) and (banner is not None or not u.get("banner_path"))
    if complete:
        _og_store(key, jpg)
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=600" if complete else "no-store"})


@api.get("/u/{user_id}", response_class=HTMLResponse)
async def profile_permalink(user_id: str, request: Request):
    """Shareable profile URL with a preview card showing banner, avatar and featured badge."""
    origin = public_origin(request)
    u, info = await _profile_card(user_id)
    if not u:
        return HTMLResponse(f'<!doctype html><meta http-equiv="refresh" content="0;url={origin}/">', status_code=404)
    badge = f" · {info['badge']['label']}" if info["badge"] else ""
    title = f"@{u['username']}{badge} on Randevu"
    desc = re.sub(r"\s+", " ", (u.get("bio") or "").strip())[:200] or f"Follow @{u['username']} on Randevu: {info['followers']} followers, {info['posts']} posts."
    return share_page(title, desc, f"{origin}/api/og/user/{user_id}.jpg?v={info['ver']}", f"{origin}/user/{user_id}", "profile", "profile", True)


async def _squad_card(code: str):
    d = await db.posts.find_one({"lfg.invite_code": code}, {"_id": 0})
    if not d:
        return None, None
    leader = await db.users.find_one({"id": d["author_id"]}, {"_id": 0, "username": 1}) or {"username": "player"}
    lfg = d["lfg"]
    joined = len(lfg.get("joined", []))
    info = {"leader": leader["username"], "joined": joined, "slots": int(lfg.get("slots") or 0)}
    info["ver"] = _og_version(d.get("title"), d.get("game"), lfg.get("platform"), lfg.get("rank"), lfg.get("mic"), info["slots"], joined, d.get("squad_logo_path"), leader["username"])
    return d, info


@api.get("/og/squad/{code}.jpg")
async def og_squad_image(code: str):
    d, info = await _squad_card(code)
    if not d:
        raise HTTPException(404, "Invite not found")
    key = f"s:{code}:{info['ver']}"
    if key in _og_cache:
        return Response(_og_cache[key], media_type="image/jpeg", headers={"Cache-Control": "public, max-age=300"})
    lfg = d["lfg"]
    logo = await _object_bytes(d.get("squad_logo_path"))
    jpg = await run_in_threadpool(og_images.render_squad, d.get("title") or "", d.get("game") or "", info["leader"], lfg.get("platform") or "",
                                  lfg.get("rank") or "", bool(lfg.get("mic")), info["slots"], info["joined"], logo)
    complete = logo is not None or not d.get("squad_logo_path")
    if complete:
        _og_store(key, jpg)
    return Response(jpg, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=300" if complete else "no-store"})


@api.get("/i/{code}", response_class=HTMLResponse)
async def invite_permalink(code: str, request: Request):
    """Shareable squad invite: preview shows the game, open slots and a Join button."""
    origin = public_origin(request)
    d, info = await _squad_card(code)
    if not d:
        return HTMLResponse(f'<!doctype html><meta http-equiv="refresh" content="0;url={origin}/">', status_code=404)
    open_slots = max(info["slots"] - info["joined"], 0)
    game = d.get("game") or "a game"
    title = f"Join my {game} squad on Randevu" if open_slots else f"{game} squad on Randevu (full)"
    slots_txt = f"{open_slots} open slot{'s' if open_slots != 1 else ''}" if open_slots else "Squad is full"
    desc = f"{d.get('title') or 'Looking for players'} · {slots_txt} · Led by @{info['leader']}. Tap to join."
    return share_page(title, desc, f"{origin}/api/og/squad/{code}.jpg?v={info['ver']}", f"{origin}/invite/{code}", "website", "invite", True)


# ---------------- Pro Badge Store ----------------
SUB_LIVE = ("active", "trialing", "past_due")
SUB_DEAD = ("canceled", "unpaid", "incomplete_expired")


def _period_end(sub: dict) -> Optional[str]:
    end = sub.get("current_period_end") or next((i.get("current_period_end") for i in (sub.get("items") or {}).get("data", []) if i.get("current_period_end")), None)
    return datetime.fromtimestamp(end, timezone.utc).isoformat() if end else None


async def apply_badge_subscription(sub: dict) -> None:
    """Keeps a monthly badge in sync with its Stripe subscription: shown while paid, removed once it ends."""
    rec = await db.badge_subscriptions.find_one({"sub_id": sub["id"]}, {"_id": 0}) or {}
    if rec.get("status") in SUB_DEAD:
        return  # ended subscriptions never come back; ignore late or replayed events
    meta = sub.get("metadata") or {}
    user_id, badge_id = meta.get("user_id") or rec.get("user_id"), meta.get("badge_id") or rec.get("badge_id")
    if not user_id or not badge_id:
        return
    status = sub.get("status")
    await db.badge_subscriptions.update_one({"sub_id": sub["id"]}, {
        "$set": {"user_id": user_id, "badge_id": badge_id, "status": status, "renews_at": _period_end(sub),
                 "cancel_at_period_end": bool(sub.get("cancel_at_period_end")), "updated_at": now_iso()},
        "$setOnInsert": {"created_at": now_iso()}}, upsert=True)
    if status in SUB_LIVE:
        await db.users.update_one({"id": user_id}, {"$addToSet": {"badges": badge_id, "sub_badges": badge_id}})
        await db.users.update_one({"id": user_id, "featured_badge": {"$in": [None, ""]}}, {"$set": {"featured_badge": badge_id}})
    elif status in SUB_DEAD:
        if await db.badge_subscriptions.find_one({"user_id": user_id, "badge_id": badge_id, "status": {"$in": list(SUB_LIVE)}, "sub_id": {"$ne": sub["id"]}}):
            return
        if await db.users.find_one({"id": user_id, "sub_badges": badge_id}):
            await db.users.update_one({"id": user_id}, {"$pull": {"badges": badge_id, "sub_badges": badge_id}})
            await db.users.update_one({"id": user_id, "featured_badge": badge_id}, {"$set": {"featured_badge": None}})


async def _refresh_badge_subs(user: dict) -> None:
    """Safety net for missed webhooks: re-check subscriptions whose paid month is over."""
    due = await db.badge_subscriptions.find({"user_id": user["id"], "status": {"$in": list(SUB_LIVE)}, "renews_at": {"$lt": now_iso()}}, {"_id": 0}).to_list(20)
    for r in due:
        try:
            payments.stripe_ready()
            sub = await run_in_threadpool(stripe.Subscription.retrieve, r["sub_id"])
            await apply_badge_subscription(sub.to_dict())
        except Exception as e:  # noqa: BLE001
            logger.warning("badge sub refresh failed %s: %s", r["sub_id"], e)


@api.get("/store/badges")
async def store_badges(user=Depends(optional_user)):
    await _refresh_badge_subs(user)
    u = await db.users.find_one({"id": user["id"]}, {"_id": 0, "badges": 1, "sub_badges": 1}) or {}
    owned, subbed = set(u.get("badges", [])), set(u.get("sub_badges", []))
    subs = {r["badge_id"]: r async for r in db.badge_subscriptions.find({"user_id": user["id"], "status": {"$in": list(SUB_LIVE)}}, {"_id": 0}).sort("created_at", 1)}
    out = []
    # Badges taken off sale stay listed for their subscribers so they can still cancel.
    extra = [i for i in subs if i not in {x["id"] for x in STORE_BADGES}]
    listed = STORE_BADGES + [{k: d[k] for k in ("id", "label", "icon", "color")} | {"price": d.get("price_cents", 0), "off_sale": True}
                             async for d in db.badge_defs.find({"id": {"$in": extra}}, {"_id": 0})]
    for b in listed:
        s = subs.get(b["id"])
        out.append({**b, "lookup_key": f"badge_{b['id']}", "owned": b["id"] in owned, "permanent": b["id"] in owned and b["id"] not in subbed,
                    "interval": "month", "subscription": {k: s.get(k) for k in ("status", "renews_at", "cancel_at_period_end")} if s else None})
    return out


class BadgeSubCancelIn(BaseModel):
    resume: bool = False


@api.post("/store/badges/{badge_id}/cancel")
async def badge_cancel(badge_id: str, data: BadgeSubCancelIn, user=Depends(current_user)):
    r = await db.badge_subscriptions.find_one({"user_id": user["id"], "badge_id": badge_id, "status": {"$in": list(SUB_LIVE)}}, {"_id": 0})
    if not r:
        raise HTTPException(404, "You don't have a subscription for this badge")
    payments.stripe_ready()
    sub = await run_in_threadpool(lambda: stripe.Subscription.modify(r["sub_id"], cancel_at_period_end=not data.resume))
    await apply_badge_subscription(sub.to_dict())
    return {"cancel_at_period_end": not data.resume, "renews_at": _period_end(sub.to_dict())}


@api.post("/store/badges/{badge_id}/checkout")
async def badge_checkout(badge_id: str, data: payments.CheckoutRequest, request: Request, user=Depends(current_user)):
    host = (request.headers.get("x-forwarded-host") or request.url.hostname or "").split(",")[0].split(":")[0].strip()
    if urlparse(data.origin_url).hostname not in (host, request.url.hostname):
        raise HTTPException(400, "Invalid origin_url")
    lookup_key = f"badge_{badge_id}"
    await _badge_pre_check(user, lookup_key)
    b = STORE_BY_KEY[lookup_key]
    # Reuse an open checkout for the same badge and price so a double click or second tab can't charge twice.
    open_tx = await db.payment_transactions.find_one(
        {"user_id": user["id"], "lookup_key": lookup_key, "payment_status": {"$in": ["pending", "paid"]}, "checkout_url": {"$exists": True},
         "mode": "subscription", "amount_cents": b["price"],
         "created_at": {"$gt": datetime.now(timezone.utc) - timedelta(hours=23)}}, {"_id": 0}, sort=[("created_at", -1)])
    if open_tx:
        if open_tx["payment_status"] == "paid" and open_tx.get("subscription_status") in SUB_LIVE + (None,):
            raise HTTPException(400, "Your payment for this badge is being processed")
    if open_tx and open_tx["payment_status"] != "paid":
        return {"checkout_url": open_tx["checkout_url"], "session_id": open_tx["session_id"]}
    payments.stripe_ready()
    session = await run_in_threadpool(payments.create_checkout_session, dict(
        line_items=[{"price_data": {"currency": "usd", "unit_amount": b["price"],
                                    "recurring": {"interval": "month"},
                                    "product_data": {"name": f"{b['label']} badge (monthly)", "tax_code": "txcd_10000000"}}, "quantity": 1}],
        mode="subscription", success_url=f"{data.origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
        cancel_url=f"{data.origin_url}/payment/cancel", metadata={"user_id": user["id"], "lookup_key": lookup_key},
        subscription_data={"metadata": {"user_id": user["id"], "badge_id": b["id"]}}))
    await db.payment_transactions.insert_one({
        "session_id": session.id, "user_id": user["id"], "lookup_key": lookup_key, "amount_cents": b["price"], "currency": "usd", "checkout_url": session.url, "mode": "subscription",
        "status": "initiated", "payment_status": "pending", "created_at": datetime.now(timezone.utc), "updated_at": datetime.now(timezone.utc)})
    return {"checkout_url": session.url, "session_id": session.id}


async def _badge_pre_check(user: dict, lookup_key: str) -> None:
    b = STORE_BY_KEY.get(lookup_key)
    if not b:
        raise HTTPException(400, "Unknown badge")
    if b["id"] in user.get("badges", []):
        raise HTTPException(400, "You already have this badge")
    if await db.badge_subscriptions.find_one({"user_id": user["id"], "badge_id": b["id"], "status": {"$in": list(SUB_LIVE)}}):
        raise HTTPException(400, "You're already subscribed to this badge")


async def _grant_badge(user_id: str, lookup_key: str, tx: Optional[dict] = None) -> None:
    # Paid = delivered, even if an admin unlisted or hid the badge after checkout started.
    bid = lookup_key[len("badge_"):] if lookup_key.startswith("badge_") else ""
    if not await db.badge_defs.find_one({"id": bid}, {"_id": 1}):
        logger.error("paid for unknown badge %s", lookup_key)
        return
    if tx and tx.get("stripe_subscription_id"):
        payments.stripe_ready()
        sub = (await run_in_threadpool(stripe.Subscription.retrieve, tx["stripe_subscription_id"])).to_dict()
        sub["metadata"] = {"user_id": user_id, "badge_id": bid, **(sub.get("metadata") or {})}
        await apply_badge_subscription(sub)
        return
    await db.users.update_one({"id": user_id}, {"$addToSet": {"badges": bid}, "$set": {"ad_free": True}})
    await db.users.update_one({"id": user_id, "featured_badge": {"$in": [None, ""]}}, {"$set": {"featured_badge": bid}})


BADGE_CATALOG = [
    {"emergent_product_id": f"badge_{b['id']}", "name": f"{b['label']} badge", "tax_code": "txcd_10000000",
     "prices": [{"lookup_key": f"badge_{b['id']}", "amount": b["price"], "currency": "usd"}]}
    for b in STORE_BADGES
]
emotes_router, emote_resolve, emote_attach, _fulfil_emote_pack, emote_pay_pending = emotes.make_router(
    db, current_user, author_card, CARD_FIELDS, put_object, get_object, notify, require_admin, APP_NAME)


creator_hub_router, _fulfil_listing, creator_public_image, creator_hub_indexes = creator_hub.make_router(
    db, current_user, optional_user, author_card, CARD_FIELDS, put_object, get_object, notify, serialize_posts, APP_NAME,
    lambda creator: emote_pay_pending(creator))


async def _fulfil(tx: dict) -> None:
    if tx["lookup_key"].startswith("emote_pack:"):
        await _fulfil_emote_pack(tx)
    elif tx["lookup_key"].startswith("listing:"):
        await _fulfil_listing(tx)
    else:
        await _grant_badge(tx["user_id"], tx["lookup_key"], tx)


async def _no_generic_checkout(user: dict, lookup_key: str) -> None:
    raise HTTPException(400, "Use the Badge Store or emote pack page to check out")


payments_router, sync_payments_catalog = payments.make_router(db, current_user, [], _fulfil, _no_generic_checkout, apply_badge_subscription)

app.include_router(api)
app.include_router(payments_router)
app.include_router(emotes_router)
app.include_router(creator_hub_router)

app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    try:
        await seed()
    except Exception as e:
        logger.error("seed failed: %s", e)
    await seed_badge_defs()
    await sync_payments_catalog()
    try:
        await db.login_attempts.create_index("at", expireAfterSeconds=int(LOGIN_WINDOW.total_seconds()))
        await db.login_attempts.create_index([("email", 1), ("at", 1)])
        await db.dm_threads.create_index("key", unique=True)
        await db.dm_threads.create_index([("members", 1), ("updated_at", -1)])
        await db.dm_messages.create_index([("thread_id", 1), ("created_at", -1)])
        await db.dm_threads.create_index("id")
        await db.emotes.create_index("shortcode", unique=True, partialFilterExpression={"status": "active"})
        await db.emotes.create_index("id", unique=True)
        await db.comment_likes.create_index([("comment_id", 1), ("user_id", 1)], unique=True)
        await db.badge_defs.create_index("id", unique=True)
        await db.payment_transactions.create_index("session_id")
        await db.badge_subscriptions.create_index("sub_id", unique=True)
        await creator_hub_indexes()
        await db.badge_subscriptions.create_index([("user_id", 1), ("badge_id", 1)])
        await db.payment_transactions.create_index([("user_id", 1), ("lookup_key", 1), ("created_at", -1)])
        await db.emotes.create_index([("pack_id", 1), ("status", 1)])
        await db.emote_packs.create_index("id", unique=True)
        await db.emote_packs.create_index([("status", 1), ("sales_count", -1)])
        await db.emote_purchases.create_index([("user_id", 1), ("pack_id", 1)], unique=True)
        await db.creator_earnings.create_index("session_id", unique=True)
        await db.creator_earnings.create_index([("creator_id", 1), ("status", 1)])
    except Exception as e:
        logger.error("login_attempts index failed: %s", e)
    try:
        await run_in_threadpool(init_storage)
    except Exception as e:
        logger.error("storage init failed: %s", e)


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
