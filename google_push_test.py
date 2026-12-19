import os, time, uuid, asyncio
import requests
from dotenv import dotenv_values
from motor.motor_asyncio import AsyncIOMotorClient

fe = dotenv_values("/app/frontend/.env")
BASE = fe["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
be = dotenv_values("/app/backend/.env")
res = []


def chk(name, ok, info=""):
    res.append(ok)
    print(("PASS" if ok else "FAIL"), name, info)


def login(e, p):
    r = requests.post(f"{BASE}/auth/login", json={"email": e, "password": p}, timeout=30)
    return r


demo = login("demo@randevu.gg", "Demo@12345").json()
admin = login("admin@randevu.gg", "Admin@12345").json()
DH = {"Authorization": f"Bearer {demo['token']}"}
AH = {"Authorization": f"Bearer {admin['token']}"}

# 1 bogus session
r = requests.post(f"{BASE}/auth/session", json={"session_id": "bogus_session_id_123"}, timeout=30)
chk("auth/session bogus -> 401", r.status_code == 401, r.status_code)

# Google-only user inserted into mongo
gid = str(uuid.uuid4())
guname = "TEST_g" + uuid.uuid4().hex[:6]
gemail = f"test_google_{uuid.uuid4().hex[:6]}@example.com"


async def mongo(op):
    c = AsyncIOMotorClient(be["MONGO_URL"])
    db = c[be["DB_NAME"]]
    try:
        if op == "ins":
            await db.users.insert_one({"id": gid, "username": guname, "username_lower": guname.lower(), "email": gemail,
                                       "password_hash": None, "role": "user", "bio": "", "games": [], "platforms": [],
                                       "avatar_color": "#ff0000", "created_at": "2025-01-01T00:00:00+00:00",
                                       "verified": True, "blocked": [], "google_linked": True})
        else:
            await db.users.delete_one({"id": gid})
    finally:
        c.close()

asyncio.run(mongo("ins"))
try:
    r = requests.post(f"{BASE}/auth/login", json={"email": gemail, "password": "AnyPassword1!"}, timeout=30)
    chk("google-only login -> 401", r.status_code == 401, r.status_code)
    r = requests.post(f"{BASE}/auth/login", json={"email": gemail, "password": ""}, timeout=30)
    chk("google-only login empty pw -> 401", r.status_code == 401, r.status_code)
finally:
    asyncio.run(mongo("del"))

# 2 delete account
email = f"test_del_{uuid.uuid4().hex[:6]}@example.com"
uname = "TEST_d" + uuid.uuid4().hex[:6]
r = requests.post(f"{BASE}/auth/register", json={"username": uname, "email": email, "password": "Sup3rSecret!x", "games": ["Valorant"]}, timeout=30)
chk("register TEST user", r.status_code == 200, r.status_code)
t = r.json()
TH = {"Authorization": f"Bearer {t['token']}"}
tid = t["user"]["id"]
chk("register has_password true", t["user"].get("has_password") is True)
r = requests.delete(f"{BASE}/users/me", json={"password": "wrongpass"}, headers=TH, timeout=30)
chk("DELETE wrong pw -> 401", r.status_code == 401, r.status_code)

# 5 has_password demo
r = requests.get(f"{BASE}/auth/me", headers=DH, timeout=30)
chk("/auth/me demo has_password true", r.status_code == 200 and r.json().get("has_password") is True, r.text[:100])

# 3 register-push
r = requests.post(f"{BASE}/register-push", json={"platform": "ios", "device_token": "abcdefgh123"}, timeout=30)
chk("register-push no token -> 401", r.status_code == 401, r.status_code)
r = requests.post(f"{BASE}/register-push", json={"platform": "ios", "device_token": "abcdefgh123"}, headers=DH, timeout=30)
chk("register-push demo -> 500 'Push is not set up yet' or 201",
    (r.status_code == 500 and "Push is not set up yet" in r.text) or r.status_code == 201, f"{r.status_code} {r.text[:120]}")
r = requests.post(f"{BASE}/register-push", json={"platform": "windows", "device_token": "abcdefgh123"}, headers=DH, timeout=30)
chk("register-push invalid platform -> 422", r.status_code == 422, r.status_code)

# 4 regression with timing
def timed(fn, *a, **k):
    s = time.time()
    r = fn(*a, **k)
    return r, time.time() - s

# TEST user creates LFG post
r = requests.post(f"{BASE}/posts", json={"category": "lfg", "title": "TEST_ squad", "body": "TEST_ lfg", "game": "Valorant",
                                         "lfg": {"platform": "PC", "rank": "Gold", "slots": 4, "mic": True}}, headers=TH, timeout=30)
chk("TEST create lfg post", r.status_code in (200, 201), f"{r.status_code} {r.text[:150]}")
pid = r.json()["id"]
r2 = requests.post(f"{BASE}/posts", json={"category": "general", "title": "TEST_ gen", "body": "TEST_ general"}, headers=TH, timeout=30)
gpid = r2.json()["id"]

r, dt = timed(requests.post, f"{BASE}/posts/{gpid}/like", headers=DH, timeout=30)
chk("like", r.status_code == 200 and r.json()["liked"] is True, f"{r.status_code} {dt:.2f}s")
r, dt = timed(requests.post, f"{BASE}/posts/{gpid}/comments", json={"body": "TEST_ comment"}, headers=DH, timeout=30)
chk("comment", r.status_code == 200, f"{r.status_code} {dt:.2f}s")
r, dt = timed(requests.post, f"{BASE}/users/{tid}/follow", headers=DH, timeout=30)
chk("follow", r.status_code == 200, f"{r.status_code} {dt:.2f}s {r.text[:80]}")
requests.post(f"{BASE}/users/{tid}/follow", headers=DH, timeout=30) if r.status_code == 200 and r.json().get("following") else None
r, dt = timed(requests.post, f"{BASE}/posts/{pid}/join", headers=DH, timeout=30)
chk("squad join", r.status_code == 200, f"{r.status_code} {dt:.2f}s")
r, dt = timed(requests.post, f"{BASE}/squads/{pid}/messages", json={"body": "TEST_ gg"}, headers=DH, timeout=30)
chk("squad message (member)", r.status_code == 200, f"{r.status_code} {dt:.2f}s")
r, dt = timed(requests.post, f"{BASE}/admin/users/{tid}/badges", json={"badge": "helper", "award": True}, headers=AH, timeout=30)
chk("admin badge award", r.status_code == 200 and "helper" in r.json().get("badges", []), f"{r.status_code} {dt:.2f}s")
r = requests.post(f"{BASE}/admin/users/{tid}/badges", json={"badge": "helper", "award": False}, headers=AH, timeout=30)
chk("badge revoke", r.status_code == 200, r.status_code)
r = requests.get(f"{BASE}/activity", headers=TH, timeout=30)
types = {a["type"] for a in r.json()}
chk("notifications recorded for TEST user", {"like", "comment", "follow", "join", "badge"} <= types, types)

# cleanup: unfollow (follow toggles) then delete posts + user
r = requests.delete(f"{BASE}/users/me", json={"password": "Sup3rSecret!x"}, headers=TH, timeout=30)
chk("DELETE correct pw -> 200", r.status_code == 200, f"{r.status_code} {r.text[:80]}")
r = requests.get(f"{BASE}/auth/me", headers=TH, timeout=30)
chk("deleted user token -> 401", r.status_code == 401, r.status_code)
# demo's follow of the deleted user removed by delete; demo like on gpid removed with post
print("passed", sum(res), "/", len(res))
