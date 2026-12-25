"""Branded 1200x630 link-preview images for shared profiles and squad invites."""
import io
from pathlib import Path
from typing import Optional

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

W, H = 1200, 630
BG = (10, 11, 15)
LIME = (212, 255, 0)
WHITE = (243, 244, 246)
MUTED = (150, 156, 170)
FONTS = Path(__file__).resolve().parent / "fonts"


def _font(name: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(str(FONTS / name), size)
    except OSError:
        return ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", size)


def _rgb(hex_color: Optional[str], fallback=LIME) -> tuple:
    try:
        h = (hex_color or "").lstrip("#")
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return fallback


def _open(data: Optional[bytes]) -> Optional[Image.Image]:
    if not data:
        return None
    try:
        return Image.open(io.BytesIO(data)).convert("RGB")
    except Exception:  # noqa: BLE001
        return None


def _fit(text: str, font_name: str, size: int, max_w: int, draw: ImageDraw.ImageDraw) -> ImageFont.FreeTypeFont:
    f = _font(font_name, size)
    while size > 28 and draw.textlength(text, font=f) > max_w:
        size -= 4
        f = _font(font_name, size)
    return f


def _pill(draw: ImageDraw.ImageDraw, xy: tuple, text: str, fill: tuple, fg: tuple, size: int = 30) -> int:
    f = _font("Rajdhani-Bold.ttf", size)
    x, y = xy
    w = int(draw.textlength(text, font=f)) + 44
    h = size + 22
    draw.rounded_rectangle((x, y, x + w, y + h), radius=h // 2, fill=fill)
    draw.text((x + 22, y + h / 2), text, font=f, fill=fg, anchor="lm")
    return x + w


def _brand(draw: ImageDraw.ImageDraw) -> None:
    f = _font("Rajdhani-Bold.ttf", 40)
    draw.text((W - 60, H - 52), "RANDEVU", font=f, fill=LIME, anchor="rm")


def _jpeg(img: Image.Image) -> bytes:
    out = io.BytesIO()
    img.save(out, "JPEG", quality=86, optimize=True)
    return out.getvalue()


def _contrast(rgb: tuple) -> tuple:
    return BG if (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) > 140 else WHITE


def render_profile(username: str, bio: str, avatar_color: str, avatar: Optional[bytes], banner: Optional[bytes],
                   badge: Optional[dict], followers: int, posts: int) -> bytes:
    img = Image.new("RGB", (W, H), BG)
    ban = _open(banner)
    color = _rgb(avatar_color)
    if ban:
        ban = ImageOps.fit(ban, (W, 300))
        img.paste(ban, (0, 0))
    else:
        top = Image.new("RGB", (W, 300), tuple(int(c * 0.35) for c in color))
        img.paste(top, (0, 0))
    shade = Image.new("L", (W, 300), 0)
    ImageDraw.Draw(shade).rectangle((0, 200, W, 300), fill=120)
    img.paste(Image.new("RGB", (W, 300), BG), (0, 0), shade.filter(ImageFilter.GaussianBlur(40)))
    draw = ImageDraw.Draw(img)

    size, ax, ay = 220, 70, 190
    av = _open(avatar)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size, size), fill=255)
    draw.ellipse((ax - 8, ay - 8, ax + size + 8, ay + size + 8), fill=BG)
    if av:
        img.paste(ImageOps.fit(av, (size, size)), (ax, ay), mask)
    else:
        circle = Image.new("RGB", (size, size), color)
        img.paste(circle, (ax, ay), mask)
        draw.text((ax + size / 2, ay + size / 2 + 6), (username[:1] or "?").upper(), font=_font("Rajdhani-Bold.ttf", 130), fill=_contrast(color), anchor="mm")

    tx = ax + size + 40
    name = f"@{username}"
    draw.text((tx, 330), name, font=_fit(name, "Rajdhani-Bold.ttf", 84, W - tx - 60, draw), fill=WHITE, anchor="ls")
    if badge:
        bc = _rgb(badge.get("color"))
        _pill(draw, (tx, 350), badge["label"].upper(), bc, _contrast(bc))
    stats = f"{followers} followers  ·  {posts} posts"
    draw.text((tx, 450), stats, font=_font("IBMPlexSans-SemiBold.ttf", 30), fill=MUTED)
    if bio:
        line = bio.replace("\n", " ").strip()
        f = _font("IBMPlexSans-Regular.ttf", 30)
        if draw.textlength(line, font=f) > W - 140:
            while draw.textlength(line + "…", font=f) > W - 140 and len(line) > 4:
                line = line[:-1]
            line = line.rstrip() + "…"
        draw.text((70, 520), line, font=f, fill=WHITE)
    _brand(draw)
    return _jpeg(img)


def render_squad(title: str, game: str, leader: str, platform: str, rank: str, mic: bool,
                 slots: int, joined: int, logo: Optional[bytes]) -> bytes:
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)
    for i in range(0, W, 40):
        draw.line((i, 0, i, H), fill=(18, 20, 26))
    for j in range(0, H, 40):
        draw.line((0, j, W, j), fill=(18, 20, 26))
    draw.rectangle((0, 0, 14, H), fill=LIME)

    x = 70
    lg = _open(logo)
    if lg:
        img.paste(ImageOps.fit(lg, (120, 120)), (x, 60))
        gx = x + 150
    else:
        gx = x
    draw.text((gx, 80), "SQUAD INVITE", font=_font("Rajdhani-Bold.ttf", 34), fill=LIME)
    gname = (game or "Any game").upper()
    draw.text((gx, 116), gname, font=_fit(gname, "Rajdhani-Bold.ttf", 64, W - gx - 60, draw), fill=WHITE)
    t = title or "Looking for players"
    draw.text((x, 230), t, font=_fit(t, "IBMPlexSans-SemiBold.ttf", 50, W - 140, draw), fill=WHITE)
    draw.text((x, 300), f"Led by @{leader}", font=_font("IBMPlexSans-Regular.ttf", 32), fill=MUTED)

    px = x
    for label in [p for p in (platform, rank, "Mic on" if mic else "") if p]:
        px = _pill(draw, (px, 360), label.upper(), (32, 35, 44), WHITE, 28) + 14

    open_slots = max(slots - joined, 0)
    sx, sy, dot = x, 470, 46
    for i in range(min(slots, 10)):
        cx = sx + i * (dot + 14)
        if i < joined:
            draw.ellipse((cx, sy, cx + dot, sy + dot), fill=LIME)
        else:
            draw.ellipse((cx, sy, cx + dot, sy + dot), outline=LIME, width=4)
    status = f"{open_slots} OPEN SLOT{'S' if open_slots != 1 else ''}" if open_slots else "SQUAD FULL"
    draw.text((sx, sy + dot + 18), status, font=_font("Rajdhani-Bold.ttf", 34), fill=WHITE if open_slots else MUTED)

    bw, bh = 300, 96
    bx, by = W - 60 - bw, 450
    draw.rounded_rectangle((bx, by, bx + bw, by + bh), radius=bh // 2, fill=LIME if open_slots else (60, 64, 74))
    draw.text((bx + bw / 2, by + bh / 2 + 2), "JOIN SQUAD" if open_slots else "FULL", font=_font("Rajdhani-Bold.ttf", 44), fill=BG, anchor="mm")
    _brand(draw)
    return _jpeg(img)
