"""Upload safety (file sniffing + AI nudity check) and hate-speech filter, with admin alerts."""
import asyncio
import base64
import io
import logging
import os
import re
import subprocess
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from html import escape

import imageio_ffmpeg
from emergentintegrations.llm.chat import ImageContent, LlmChat, UserMessage
from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool
from PIL import Image

from email_service import send_email

logger = logging.getLogger(__name__)

IMAGE_FORMATS = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp", "GIF": "image/gif"}
VIDEO_TYPES = {"video/mp4", "video/quicktime", "video/webm", "video/x-m4v", "video/3gpp", "video/x-matroska"}
VIDEO_FRAMES = 6

HATE_TERMS = [
    "nigger", "niggers", "nigga", "niggas", "faggot", "faggots", "fag", "fags", "kike", "kikes", "spic", "spics",
    "chink", "chinks", "gook", "gooks", "wetback", "wetbacks", "tranny", "trannies", "retard", "retards", "coon", "coons",
    "raghead", "ragheads", "towelhead", "towelheads", "beaner", "beaners", "dyke", "dykes", "sandnigger", "porchmonkey",
    "kys", "kill yourself", "heil hitler", "sieg heil", "white power", "gas the jews", "1488",
]
_LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "$": "s", "5": "s", "7": "t", "!": "i", "|": "i"})
_HATE_RE = re.compile(r"\b(" + "|".join(re.escape(t) for t in sorted(HATE_TERMS, key=len, reverse=True)) + r")\b")


def find_hate(text: str) -> str | None:
    if not text:
        return None
    raw = text.lower()
    norm = re.sub(r"(.)\1{2,}", r"\1\1", raw.translate(_LEET))
    norm = re.sub(r"[*_.\-]", "", norm)
    for candidate in (raw, norm):
        m = _HATE_RE.search(candidate)
        if m:
            return m.group(1)
    return None


# ---------- file checks ----------
def _to_jpeg(img: Image.Image) -> bytes:
    img = img.convert("RGB")
    img.thumbnail((1024, 1024))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    return buf.getvalue()


def sniff_image(data: bytes) -> tuple[str, bytes]:
    """Return (real content type, jpeg preview for the AI check). Rejects anything that isn't a real raster image."""
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()
        img = Image.open(io.BytesIO(data))
        fmt = img.format
        if fmt not in IMAGE_FORMATS:
            raise ValueError(fmt)
        img.seek(0)
        return IMAGE_FORMATS[fmt], _to_jpeg(img)
    except Exception:
        raise HTTPException(400, "That file isn't a supported image (use JPG, PNG, WEBP or GIF)")


def video_frames(data: bytes) -> list[bytes]:
    """Grab evenly spaced frames from a video; rejects files ffmpeg can't decode."""
    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    with tempfile.TemporaryDirectory() as tmp:
        src = os.path.join(tmp, "in")
        with open(src, "wb") as f:
            f.write(data)
        probe = subprocess.run([ffmpeg, "-i", src], capture_output=True, text=True, timeout=60)
        m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", probe.stderr)
        if not m or "Video:" not in probe.stderr:
            raise HTTPException(400, "That file isn't a supported video")
        duration = max(int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)), 0.5)
        fps = VIDEO_FRAMES / duration
        subprocess.run(
            [ffmpeg, "-loglevel", "error", "-i", src, "-vf", f"fps={fps:.5f},scale=768:-2", "-frames:v", str(VIDEO_FRAMES), os.path.join(tmp, "f%02d.jpg")],
            capture_output=True, timeout=120,
        )
        frames = [open(os.path.join(tmp, n), "rb").read() for n in sorted(os.listdir(tmp)) if n.endswith(".jpg")]
    if not frames:
        raise HTTPException(400, "That file isn't a supported video")
    return frames


_ai_lock = asyncio.Lock()  # one model request at a time


async def has_nudity(jpegs: list[bytes]) -> bool:
    chat = LlmChat(
        api_key=os.environ["EMERGENT_LLM_KEY"], session_id=f"mod-{uuid.uuid4()}",
        system_message="You are a strict content-safety classifier for a gaming community. You only answer YES or NO.",
    ).with_model("gemini", "gemini-3-flash-preview")
    msg = UserMessage(
        text=("Do any of these images show nudity or sexual content: exposed genitals, exposed female nipples, exposed buttocks, "
              "sexual acts, or pornographic material (real, drawn or AI-generated)? Answer with exactly one word: YES or NO."),
        file_contents=[ImageContent(image_base64=base64.b64encode(j).decode()) for j in jpegs],
    )
    try:
        async with _ai_lock:
            reply = await chat.send_message(msg)
    except Exception as e:
        logger.error("nudity check failed: %s", str(e)[:200])
        raise HTTPException(503, "We couldn't safety-check this upload right now. Please try again in a moment")
    verdict = str(reply).strip().upper()
    if verdict.startswith("NO"):
        return False
    if verdict.startswith("YES"):
        return True
    logger.error("nudity check gave an unclear answer: %s", verdict[:40])
    raise HTTPException(503, "We couldn't safety-check this upload right now. Please try again in a moment")


# ---------- alerts ----------
def _alert_email(username: str, what: str) -> tuple[str, str]:
    app = escape(os.environ.get("EMAIL_FROM_NAME", "Randevu"))
    subject = f"{app} moderation alert: content blocked"
    html = (
        '<table role="presentation" width="100%" style="background:#0A0B0F"><tr><td style="padding:32px;font-family:Arial,sans-serif;color:#F3F4F6">'
        f'<p style="font-size:22px;font-weight:bold;letter-spacing:2px;margin:0 0 16px">RANDE<span style="color:#D4FF00">VU</span></p>'
        '<p style="margin:0 0 12px">Moderation alert</p>'
        f'<p style="margin:0 0 20px;color:#D1D5DB"><b>@{escape(username)}</b> {escape(what)} It was blocked automatically and was not posted.</p>'
        '<p style="font-size:13px;color:#9CA3AF;margin:0 0 8px">Open Activity in the app to see the alert and review the account.</p>'
        f'<p style="font-size:12px;color:#6B7280;margin:0">Sent by {app} to its admins.</p>'
        '</td></tr></table>'
    )
    return subject, html


_bg: set = set()


async def _email_admins(emails: list[str], username: str, what: str) -> None:
    subject, html = _alert_email(username, what)
    for e in emails:
        try:
            await send_email(to=e, subject=subject, html=html)
        except Exception as exc:
            logger.error("admin alert email failed: %s", exc)


async def alert(db, offender: dict, kind: str, admin_text: str, user_text: str | None = None) -> None:
    """Log the event, alert admins in-app (+ email, max one per offender/kind per 5 min) and optionally the offender."""
    now = datetime.now(timezone.utc)
    recent = await db.moderation_events.find_one(
        {"user_id": offender["id"], "kind": kind, "created_at": {"$gt": (now - timedelta(minutes=5)).isoformat()}})
    await db.moderation_events.insert_one({"id": str(uuid.uuid4()), "user_id": offender["id"], "kind": kind, "detail": admin_text, "created_at": now.isoformat()})
    admins = [a async for a in db.users.find({"role": "admin"}, {"_id": 0, "id": 1, "email": 1})]
    docs = [{"id": str(uuid.uuid4()), "user_id": a["id"], "actor_id": offender["id"], "type": "moderation", "post_id": None,
             "text": admin_text[:140], "read": False, "created_at": now.isoformat()} for a in admins if a["id"] != offender["id"]]
    if user_text:
        docs.append({"id": str(uuid.uuid4()), "user_id": offender["id"], "actor_id": offender["id"], "type": "moderation", "post_id": None,
                     "text": user_text[:140], "read": False, "created_at": now.isoformat()})
    if docs:
        await db.notifications.insert_many(docs)
    emails = [a["email"] for a in admins if a.get("email") and a["id"] != offender["id"]]
    if emails and not recent:
        t = asyncio.create_task(_email_admins(emails, offender.get("username", "unknown"), admin_text))
        _bg.add(t)
        t.add_done_callback(_bg.discard)


async def check_text(db, user: dict, where: str, *texts: str) -> None:
    hit = next((h for h in (find_hate(t) for t in texts) if h), None)
    if hit:
        await alert(db, user, "hate", f"tried to post hateful language in a {where}.")
        raise HTTPException(400, "That contains hateful language, so it wasn't posted")
