import requests, uuid, base64, sys

BASE = "https://randevu-site--7zuzc3xt.preview.emergentagent.com/api"
res = []


def chk(name, cond, extra=""):
    res.append((name, bool(cond), extra))
    print(("PASS" if cond else "FAIL"), name, extra)


def login(e, p):
    r = requests.post(f"{BASE}/auth/login", json={"email": e, "password": p})
    return r


r = login("demo@randevu.gg", "Demo@12345")
chk("demo login", r.status_code == 200)
tok = r.json()["token"]
demo = r.json()["user"]
H = {"Authorization": f"Bearer {tok}"}

# --- setup: TEST_ user & posts
sfx = uuid.uuid4().hex[:6]
r = requests.post(f"{BASE}/auth/register", json={"username": f"TEST_user_{sfx}", "email": f"test_{sfx}@example.com", "password": "Passw0rd!234", "games": ["Valorant"]})
chk("register TEST user", r.status_code == 200, r.text[:200])
tu = r.json()["user"]
TH = {"Authorization": f"Bearer {r.json()['token']}"}
created_posts = []
r = requests.post(f"{BASE}/posts", headers=H, json={"category": "forum", "title": f"TEST_ demo thread {sfx}", "body": "hello squad"})
chk("demo create post", r.status_code == 200, r.text[:200])
pid = r.json()["id"]; created_posts.append(pid)
r = requests.post(f"{BASE}/posts", headers=TH, json={"category": "forum", "title": f"TEST_ blocked author thread {sfx}", "body": "from test user"})
chk("test user create post", r.status_code == 200, r.text[:200])
tpid = r.json()["id"]; created_posts.append(tpid)

# 1 guest reads
for params in ["sort=new", "sort=foryou", "sort=top", "sort=new&category=forum", "sort=new&category=lfg", "category=highlight,help", "sort=top&category=forum"]:
    r = requests.get(f"{BASE}/posts?{params}")
    ok = r.status_code == 200 and isinstance(r.json(), list)
    if ok:
        ok = all(p.get("liked") is False for p in r.json())
    chk(f"guest GET /posts?{params}", ok, f"{r.status_code} n={len(r.json()) if r.status_code==200 else ''}")
r = requests.get(f"{BASE}/posts?category=forum")
chk("category filter correct", all(p["category"] == "forum" for p in r.json()))
r = requests.get(f"{BASE}/posts/{pid}")
chk("guest GET post", r.status_code == 200 and r.json().get("liked") is False, r.text[:150])
r = requests.get(f"{BASE}/posts/{pid}/comments")
chk("guest GET comments", r.status_code == 200 and isinstance(r.json(), list))
r = requests.get(f"{BASE}/users/{demo['id']}")
chk("guest GET user", r.status_code == 200 and r.json().get("is_following") is False, r.text[:150])
r = requests.get(f"{BASE}/external-news?topic=news")
chk("guest GET external-news", r.status_code == 200 and isinstance(r.json(), list), f"{r.status_code} n={len(r.json()) if r.status_code==200 else ''}")
r = requests.get(f"{BASE}/external-news?topic=esports")
chk("guest GET external-news esports", r.status_code == 200)
r = requests.get(f"{BASE}/posts/nonexistent-id")
chk("guest GET missing post 404", r.status_code == 404)

# 2 guest writes -> 401
fake = str(uuid.uuid4())
for m, p, kw in [
    ("post", "/posts", {"json": {"category": "forum", "title": "x", "body": "y"}}),
    ("post", f"/posts/{pid}/like", {}),
    ("post", f"/posts/{pid}/comments", {"json": {"body": "hi"}}),
    ("post", f"/users/{demo['id']}/follow", {}),
    ("post", f"/posts/{pid}/join", {}),
    ("get", "/activity", {}),
    ("get", "/squads/mine", {}),
    ("get", "/auth/me", {}),
    ("post", "/upload", {"files": {"file": ("a.png", b"abc", "image/png")}}),
]:
    r = getattr(requests, m)(f"{BASE}{p}", **kw)
    chk(f"guest {m.upper()} {p.replace(pid,'{id}').replace(demo['id'],'{uid}')} -> 401", r.status_code == 401, str(r.status_code))

# 3 garbage token
for t in ["garbage.token.value", "abc", ""]:
    r = requests.get(f"{BASE}/posts", headers={"Authorization": f"Bearer {t}"})
    chk(f"garbage bearer '{t}' GET /posts 200", r.status_code == 200, str(r.status_code))
r = requests.get(f"{BASE}/posts", headers={"Authorization": "Basic xyz"})
chk("non-bearer auth header GET /posts 200", r.status_code == 200)
r = requests.get(f"{BASE}/posts/{pid}", headers={"Authorization": "Bearer garbage"})
chk("garbage bearer GET post 200", r.status_code == 200)
r = requests.get(f"{BASE}/auth/me", headers={"Authorization": "Bearer garbage"})
chk("garbage bearer /auth/me 401", r.status_code == 401)

# 4 files
png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
r = requests.post(f"{BASE}/upload", headers=H, files={"file": (f"TEST_{sfx}.png", png, "image/png")})
chk("demo upload image", r.status_code == 200, r.text[:200])
if r.status_code == 200:
    path1 = r.json()["path"]
    r = requests.get(f"{BASE}/files/{path1}")
    chk("guest file not attached -> 401", r.status_code == 401, str(r.status_code))
    r = requests.get(f"{BASE}/files/{path1}", headers=H)
    chk("demo file not attached -> 200", r.status_code == 200, str(r.status_code))
    r = requests.get(f"{BASE}/files/{path1}?token={tok}")
    chk("file via ?token -> 200", r.status_code == 200, str(r.status_code))
    r = requests.post(f"{BASE}/posts", headers=H, json={"category": "highlight", "title": f"TEST_ clip {sfx}", "body": "", "media_path": path1, "media_type": "image"})
    chk("demo create post with media", r.status_code == 200, r.text[:200])
    if r.status_code == 200:
        mpid = r.json()["id"]; created_posts.append(mpid)
        r = requests.get(f"{BASE}/files/{path1}")
        chk("guest file attached -> 200", r.status_code == 200 and len(r.content) > 0, f"{r.status_code} {r.headers.get('content-type')}")
        r = requests.get(f"{BASE}/files/{path1}", headers={"Range": "bytes=0-9"})
        chk("guest file range -> 206", r.status_code == 206, str(r.status_code))
        r = requests.get(f"{BASE}/files/nonexistent/path.png")
        chk("guest unknown file -> 404", r.status_code == 404, str(r.status_code))

# 5 regression
r = requests.get(f"{BASE}/auth/me", headers=H)
chk("auth/me with token", r.status_code == 200 and r.json()["id"] == demo["id"])
r = requests.post(f"{BASE}/posts/{pid}/like", headers=H)
chk("like", r.status_code == 200 and r.json()["liked"] is True, r.text)
r = requests.get(f"{BASE}/posts/{pid}", headers=H)
chk("liked flag true on get post", r.json().get("liked") is True)
r = requests.get(f"{BASE}/posts?sort=new&limit=50", headers=H)
chk("liked flag true in list", any(p["id"] == pid and p["liked"] for p in r.json()))
r = requests.get(f"{BASE}/posts/{pid}")
chk("guest still sees liked=false, like_count>=1", r.json().get("liked") is False and r.json().get("like_count", 1) >= 1, str({k: r.json().get(k) for k in ("liked", "like_count")}))
r = requests.post(f"{BASE}/posts/{pid}/like", headers=H)
chk("unlike", r.status_code == 200 and r.json()["liked"] is False)
r = requests.post(f"{BASE}/posts/{pid}/comments", headers=TH, json={"body": f"TEST_ comment {sfx}"})
chk("comment by test user", r.status_code == 200, r.text[:150])
cid = r.json().get("id")
r = requests.get(f"{BASE}/posts/{pid}/comments")
chk("guest sees comment", any(c["id"] == cid for c in r.json()))
r = requests.get(f"{BASE}/posts/{pid}", headers=H)
chk("comment_count >=1", r.json().get("comment_count", 0) >= 1)
r = requests.get(f"{BASE}/posts?sort=foryou", headers=H)
chk("foryou with token", r.status_code == 200 and isinstance(r.json(), list))
r = requests.get(f"{BASE}/activity", headers=H)
chk("activity with token", r.status_code == 200)
r = requests.get(f"{BASE}/squads/mine", headers=H)
chk("squads/mine with token", r.status_code == 200)
r = requests.get(f"{BASE}/users/{tu['id']}", headers=H)
chk("get user with token", r.status_code == 200 and r.json()["id"] == tu["id"])
# follow
r = requests.post(f"{BASE}/users/{tu['id']}/follow", headers=H)
chk("follow", r.status_code == 200, r.text)
r = requests.get(f"{BASE}/users/{tu['id']}", headers=H)
chk("is_following true for demo", r.json().get("is_following") is True)
r = requests.get(f"{BASE}/users/{tu['id']}")
chk("is_following false for guest", r.json().get("is_following") is False)
r = requests.post(f"{BASE}/users/{tu['id']}/follow", headers=H)  # unfollow

# blocked
r = requests.get(f"{BASE}/posts?limit=50", headers=H)
chk("demo sees test post pre-block", any(p["id"] == tpid for p in r.json()))
r = requests.post(f"{BASE}/users/{tu['id']}/block", headers=H)
chk("block", r.status_code == 200 and r.json()["blocked"] is True)
for s in ["new", "foryou", "top"]:
    r = requests.get(f"{BASE}/posts?sort={s}&limit=50", headers=H)
    chk(f"blocked author hidden sort={s}", r.status_code == 200 and not any(p["author"]["id"] == tu["id"] for p in r.json()))
r = requests.get(f"{BASE}/posts?author_id={tu['id']}", headers=H)
chk("author_id blocked -> []", r.status_code == 200 and r.json() == [])
r = requests.get(f"{BASE}/posts/{pid}/comments", headers=H)
chk("blocked comments hidden", not any(c["id"] == cid for c in r.json()))
r = requests.get(f"{BASE}/posts?limit=50")
chk("guest still sees blocked author's post", any(p["id"] == tpid for p in r.json()))
r = requests.post(f"{BASE}/users/{tu['id']}/block", headers=H)
chk("unblock", r.status_code == 200 and r.json()["blocked"] is False)
r = requests.get(f"{BASE}/users/me/blocked", headers=H)
chk("demo blocked list clean", not any(u["id"] == tu["id"] for u in r.json()))

# cleanup (own posts only)
for p in created_posts:
    owner = TH if p == tpid else H
    requests.delete(f"{BASE}/posts/{p}", headers=owner)
requests.delete(f"{BASE}/users/me", headers=TH, json={"password": "Passw0rd!234"})

fails = [x for x in res if not x[1]]
print(f"\n{len(res)-len(fails)}/{len(res)} passed")
for f in fails:
    print("FAILED:", f)
sys.exit(1 if fails else 0)
