import asyncio
import os
import logging
import time
import uuid
import re
import xml.etree.ElementTree as ET
from contextlib import suppress
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Optional, Literal

import bcrypt
import httpx
import jwt
import requests
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, Query, HTTPException, Depends, UploadFile, File, Header, Response
from fastapi.concurrency import run_in_threadpool
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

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

Category = Literal["general", "forum", "highlight", "esports", "news", "lfg"]
AVATAR_COLORS = ["#D4FF00", "#00E676", "#FF3D00", "#FFEA00", "#FF4081", "#18FFFF"]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------- Models ----------------
class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=20)
    email: EmailStr
    password: str = Field(min_length=8)
    games: List[str] = []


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


class UserUpdate(BaseModel):
    bio: Optional[str] = Field(default=None, max_length=200)
    games: Optional[List[str]] = None
    platforms: Optional[List[str]] = None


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


class CommentIn(BaseModel):
    body: str = Field(min_length=1, max_length=1000)


# ---------------- Auth ----------------
def hash_pw(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_pw(pw: str, h: str) -> bool:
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


async def user_public(u: dict, viewer_id: Optional[str] = None) -> dict:
    followers = await db.follows.count_documents({"following_id": u["id"]})
    following = await db.follows.count_documents({"follower_id": u["id"]})
    posts = await db.posts.count_documents({"author_id": u["id"]})
    is_following = False
    if viewer_id and viewer_id != u["id"]:
        is_following = bool(await db.follows.find_one({"follower_id": viewer_id, "following_id": u["id"]}))
    return UserPublic(
        id=u["id"], username=u["username"], bio=u.get("bio", ""), avatar_color=u.get("avatar_color", AVATAR_COLORS[0]),
        games=u.get("games", []), platforms=u.get("platforms", []), role=u.get("role", "user"),
        created_at=u["created_at"], followers=followers, following=following, posts=posts, is_following=is_following,
    ).model_dump()


async def create_user(username: str, email: str, password: str, games: List[str], role: str = "user", bio: str = "") -> dict:
    doc = {
        "id": str(uuid.uuid4()), "username": username, "username_lower": username.lower(), "email": email.lower(),
        "password_hash": hash_pw(password), "role": role, "bio": bio, "games": games, "platforms": [],
        "avatar_color": AVATAR_COLORS[hash(username) % len(AVATAR_COLORS)], "created_at": now_iso(),
    }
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
    u = await create_user(data.username, data.email, data.password, data.games[:20])
    return {"token": make_token(u["id"]), "user": await user_public(u)}


@api.post("/auth/login")
async def login(data: LoginIn):
    u = await db.users.find_one({"email": data.email.lower()}, {"_id": 0})
    if not u or not verify_pw(data.password, u["password_hash"]):
        raise HTTPException(401, "Incorrect email or password")
    return {"token": make_token(u["id"]), "user": await user_public(u)}


@api.get("/auth/me")
async def me(user=Depends(current_user)):
    return await user_public(user)


# ---------------- Users ----------------
@api.put("/users/me")
async def update_me(data: UserUpdate, user=Depends(current_user)):
    upd = {k: v for k, v in data.model_dump().items() if v is not None}
    if upd:
        await db.users.update_one({"id": user["id"]}, {"$set": upd})
    u = await db.users.find_one({"id": user["id"]}, {"_id": 0})
    return await user_public(u)


@api.get("/users/{user_id}")
async def get_user(user_id: str, user=Depends(current_user)):
    u = await db.users.find_one({"id": user_id}, {"_id": 0})
    if not u:
        raise HTTPException(404, "User not found")
    return await user_public(u, user["id"])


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
    return {"following": following, "followers": await db.follows.count_documents({"following_id": user_id})}


# ---------------- Posts ----------------
async def serialize_posts(docs: List[dict], viewer_id: str) -> List[dict]:
    author_ids = list({d["author_id"] for d in docs})
    authors = {a["id"]: a async for a in db.users.find({"id": {"$in": author_ids}}, {"_id": 0, "password_hash": 0, "email": 0})}
    out = []
    for d in docs:
        a = authors.get(d["author_id"], {})
        likes = d.get("likes", [])
        lfg = d.get("lfg")
        if lfg:
            joined = lfg.get("joined", [])
            lfg = {**lfg, "joined_count": len(joined), "is_joined": viewer_id in joined}
            lfg.pop("joined", None)
        out.append({
            "id": d["id"], "category": d["category"], "title": d.get("title", ""), "body": d.get("body", ""),
            "game": d.get("game", ""), "media_path": d.get("media_path"), "media_type": d.get("media_type"),
            "video_url": d.get("video_url"), "lfg": lfg, "like_count": len(likes), "liked": viewer_id in likes,
            "comment_count": d.get("comment_count", 0), "created_at": d["created_at"],
            "author": {"id": a.get("id", d["author_id"]), "username": a.get("username", "unknown"),
                       "avatar_color": a.get("avatar_color", AVATAR_COLORS[0]), "role": a.get("role", "user")},
        })
    return out


@api.get("/posts")
async def list_posts(
    category: Optional[str] = None, sort: Literal["new", "foryou"] = "new", author_id: Optional[str] = None,
    game: Optional[str] = None, limit: int = Query(20, ge=1, le=50), skip: int = Query(0, ge=0),
    user=Depends(current_user),
):
    q: dict = {}
    if category:
        cats = category.split(",")
        q["category"] = {"$in": cats} if len(cats) > 1 else cats[0]
    if author_id:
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
    if data.video_url and data.video_url.strip() and not re.match(r"^https?://\S+$", data.video_url.strip()):
        raise HTTPException(400, "Video link must be a valid http(s) URL")
    if data.media_path:
        f = await db.files.find_one({"storage_path": data.media_path, "owner_id": user["id"]})
        if not f:
            raise HTTPException(400, "Unknown media")
    doc = {
        "id": str(uuid.uuid4()), "author_id": user["id"], "category": data.category, "title": data.title.strip(),
        "body": data.body.strip(), "game": data.game.strip(), "media_path": data.media_path,
        "media_type": data.media_type, "video_url": (data.video_url or "").strip() or None,
        "lfg": ({**data.lfg.model_dump(), "joined": [user["id"]]} if data.category == "lfg" and data.lfg else None),
        "likes": [], "comment_count": 0, "created_at": now_iso(),
    }
    if data.category == "lfg" and not doc["lfg"]:
        doc["lfg"] = {**LfgIn().model_dump(), "joined": [user["id"]]}
    await db.posts.insert_one(doc)
    return (await serialize_posts([doc], user["id"]))[0]


@api.get("/posts/{post_id}")
async def get_post(post_id: str, user=Depends(current_user)):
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
    return {"ok": True}


@api.post("/posts/{post_id}/like")
async def toggle_like(post_id: str, user=Depends(current_user)):
    d = await db.posts.find_one({"id": post_id}, {"likes": 1})
    if not d:
        raise HTTPException(404, "Post not found")
    liked = user["id"] in d.get("likes", [])
    await db.posts.update_one({"id": post_id}, {"$pull" if liked else "$addToSet": {"likes": user["id"]}})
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
    d = await db.posts.find_one({"id": post_id}, {"_id": 0})
    return (await serialize_posts([d], user["id"]))[0]


@api.get("/posts/{post_id}/comments")
async def list_comments(post_id: str, user=Depends(current_user)):
    docs = await db.comments.find({"post_id": post_id}, {"_id": 0}).sort("created_at", 1).limit(200).to_list(200)
    ids = list({c["author_id"] for c in docs})
    authors = {a["id"]: a async for a in db.users.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "username": 1, "avatar_color": 1})}
    return [{**c, "author": authors.get(c["author_id"], {"id": c["author_id"], "username": "unknown", "avatar_color": AVATAR_COLORS[0]})} for c in docs]


@api.post("/posts/{post_id}/comments")
async def add_comment(post_id: str, data: CommentIn, user=Depends(current_user)):
    if not await db.posts.find_one({"id": post_id}):
        raise HTTPException(404, "Post not found")
    c = {"id": str(uuid.uuid4()), "post_id": post_id, "author_id": user["id"], "body": data.body.strip(), "created_at": now_iso()}
    await db.comments.insert_one(c)
    c.pop("_id", None)
    await db.posts.update_one({"id": post_id}, {"$inc": {"comment_count": 1}})
    return {**c, "author": {"id": user["id"], "username": user["username"], "avatar_color": user.get("avatar_color")}}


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
    ctype = file.content_type or "application/octet-stream"
    if not (ctype.startswith("image/") or ctype.startswith("video/")):
        raise HTTPException(400, "Only images and videos are allowed")
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File too large (max 60MB)")
    ext = (file.filename or "").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ("mp4" if ctype.startswith("video/") else "jpg")
    path = f"{APP_NAME}/uploads/{user['id']}/{uuid.uuid4()}.{ext}"
    result = await run_in_threadpool(put_object, path, data, ctype)
    await db.files.insert_one({
        "id": str(uuid.uuid4()), "storage_path": result["path"], "owner_id": user["id"], "original_filename": file.filename,
        "content_type": ctype, "size": len(data), "created_at": now_iso(),
    })
    return {"path": result["path"], "media_type": "video" if ctype.startswith("video/") else "image"}


_file_cache: dict[str, tuple[bytes, str]] = {}


@api.get("/files/{path:path}")
async def download(path: str, token: Optional[str] = None, authorization: Optional[str] = Header(default=None)):
    raw = token or (authorization.split(" ", 1)[1] if authorization and " " in authorization else None)
    if not raw:
        raise HTTPException(401, "Not authenticated")
    decode_token(raw)  # any signed-in user can view shared post media
    rec = await db.files.find_one({"storage_path": path})
    if not rec:
        raise HTTPException(404, "File not found")
    if path in _file_cache:
        data, ctype = _file_cache[path]
    else:
        data, ctype = await run_in_threadpool(get_object, path)
        if len(data) < 8 * 1024 * 1024:
            if len(_file_cache) >= 40:
                _file_cache.pop(next(iter(_file_cache)))
            _file_cache[path] = (data, ctype)
    return Response(content=data, media_type=rec.get("content_type", ctype), headers={"Cache-Control": "private, max-age=86400"})


# ---------------- External news (RSS) ----------------
FEEDS = {
    "news": ["https://www.gamespot.com/feeds/mashup/", "https://feeds.feedburner.com/ign/games-all"],
    "esports": ["https://www.dexerto.com/feed/category/esports/", "https://esportsinsider.com/feed"],
}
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
async def external_news(topic: Literal["news", "esports"] = "news", user=Depends(current_user)):
    cached = _news_cache.get(topic)
    if cached and time.time() - cached[0] < (900 if cached[1] else 120):
        return cached[1]
    items: list = []
    async with httpx.AsyncClient(timeout=12, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0 LobbyLink"}) as c:
        results = await asyncio.gather(*[c.get(u) for u in FEEDS[topic]], return_exceptions=True)
    for url, r in zip(FEEDS[topic], results):
        if isinstance(r, Exception) or r.status_code != 200:
            logger.warning("feed failed %s", url)
            continue
        try:
            src = re.sub(r"^www\.|^feeds\.", "", httpx.URL(url).host).split(".")[0].upper()
            if "feedburner" in url:
                src = "IGN"
            items.extend(parse_feed(r.content, src))
        except Exception as e:
            logger.warning("feed parse failed %s: %s", url, e)
    items.sort(key=lambda x: x["published_at"], reverse=True)
    items = items[:40]
    _news_cache[topic] = (time.time(), items)
    return items


# ---------------- Seed ----------------
async def seed():
    admin_email = os.environ["ADMIN_EMAIL"].lower()
    admin = await db.users.find_one({"email": admin_email})
    if not admin:
        admin = await create_user("LobbyAdmin", admin_email, os.environ["ADMIN_PASSWORD"], ["Valorant", "League of Legends"], role="admin", bio="Keeping the lobby clean.")
    elif not verify_pw(os.environ["ADMIN_PASSWORD"], admin["password_hash"]):
        await db.users.update_one({"email": admin_email}, {"$set": {"password_hash": hash_pw(os.environ["ADMIN_PASSWORD"])}})
    demo = await db.users.find_one({"email": "demo@lobbylink.gg"})
    if not demo:
        demo = await create_user("NeonViper", "demo@lobbylink.gg", "Demo@12345", ["Valorant", "Apex Legends", "Fortnite"], bio="Duelist main. Clutch or kick.")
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


app.include_router(api)

app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    try:
        await seed()
    except Exception as e:
        logger.error("seed failed: %s", e)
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
