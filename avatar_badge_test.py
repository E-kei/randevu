import base64, uuid, requests

BASE = [l.split("=", 1)[1].strip().strip('"') for l in open("/app/frontend/.env") if l.startswith("EXPO_PUBLIC_BACKEND_URL")][0] + "/api"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
res = []


def chk(name, cond, extra=""):
    res.append(cond)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else extra)


def H(t):
    return {"Authorization": f"Bearer {t}"} if t else {}


def login(e, p):
    r = requests.post(f"{BASE}/auth/login", json={"email": e, "password": p})
    return r.json()["token"], r.json()["user"]


def upload(tok, name="a.png"):
    r = requests.post(f"{BASE}/upload", headers=H(tok), files={"file": (name, PNG, "image/png")})
    return r


sfx = uuid.uuid4().hex[:6]
admin_t, admin_u = login("admin@randevu.gg", "Admin@12345")
demo_t, demo_u = login("demo@randevu.gg", "Demo@12345")
chk("login admin/demo", bool(admin_t and demo_t))

users = {}
for k in ("a", "b"):
    r = requests.post(f"{BASE}/auth/register", json={"username": f"TEST_{k}{sfx}", "email": f"test_{k}{sfx}@randevu.gg", "password": "Gamer@12345"})
    chk(f"register {k}", r.status_code == 200, r.text)
    users[k] = (r.json()["token"], r.json()["user"]["id"])
ta, ida = users["a"]
tb, idb = users["b"]
post_ids = []
try:
    # badges list
    r = requests.get(f"{BASE}/badges")
    chk("GET /badges", r.status_code == 200 and len(r.json()) == 8 and {"id", "label", "icon", "color"} <= set(r.json()[0]), r.text)

    # award
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", headers=H(admin_t), json={"badge": "streamer"})
    j = r.json()
    chk("admin award streamer", r.status_code == 200 and "streamer" in j["badges"] and j["featured_badge"] == "streamer", r.text)
    r = requests.get(f"{BASE}/activity", headers=H(ta))
    chk("activity has badge notif", any(n["type"] == "badge" for n in r.json()), r.text)
    bn = [n for n in r.json() if n["type"] == "badge"]
    print("  badge notif:", bn[:1])
    # second award doesn't change featured
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", headers=H(admin_t), json={"badge": "coach"})
    chk("second award keeps featured", r.status_code == 200 and r.json()["featured_badge"] == "streamer" and set(r.json()["badges"]) == {"streamer", "coach"}, r.text)
    # idempotent award
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", headers=H(admin_t), json={"badge": "coach"})
    chk("duplicate award idempotent", r.status_code == 200 and r.json()["badges"].count("coach") == 1)
    # non-admin
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", headers=H(tb), json={"badge": "pro"})
    chk("non-admin award 403", r.status_code == 403, r.text)
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", json={"badge": "pro"})
    chk("no token award 401", r.status_code == 401, r.text)
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", headers=H(admin_t), json={"badge": "nonsense"})
    chk("unknown badge 400", r.status_code == 400, r.text)
    r = requests.post(f"{BASE}/admin/users/{uuid.uuid4()}/badges", headers=H(admin_t), json={"badge": "pro"})
    chk("unknown user 404", r.status_code == 404, r.text)

    # featured_badge updates
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"featured_badge": "coach"})
    chk("PUT featured owned", r.status_code == 200 and r.json()["featured_badge"] == "coach", r.text)
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"featured_badge": "pro"})
    chk("PUT featured not owned 400", r.status_code == 400, r.text)
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"featured_badge": ""})
    chk("PUT featured '' clears", r.status_code == 200 and r.json()["featured_badge"] is None, r.text)
    requests.put(f"{BASE}/users/me", headers=H(ta), json={"featured_badge": "coach"})
    # revoke featured
    r = requests.post(f"{BASE}/admin/users/{ida}/badges", headers=H(admin_t), json={"badge": "coach", "award": False})
    chk("revoke featured clears", r.status_code == 200 and r.json()["featured_badge"] is None and "coach" not in r.json()["badges"], r.text)
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"featured_badge": "streamer"})
    chk("re-feature streamer", r.json().get("featured_badge") == "streamer", r.text)

    # upload + avatar
    r = upload(ta)
    chk("upload A", r.status_code == 200, r.text)
    pa = r.json()["path"]
    r = upload(tb)
    pb = r.json()["path"]
    r = upload(demo_t)
    chk("upload demo", r.status_code == 200, r.text)
    pd = r.json()["path"]
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"avatar_path": pb})
    chk("avatar other user's file 400", r.status_code == 400, r.text)
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"avatar_path": "nope/none.png"})
    chk("avatar bogus path 400", r.status_code == 400, r.text)
    # unattached file guest -> 401
    r = requests.get(f"{BASE}/files/{pa}")
    chk("unattached file guest 401", r.status_code == 401, str(r.status_code))
    r = requests.get(f"{BASE}/files/{pa}", headers=H(ta))
    chk("unattached file with token 200", r.status_code == 200, str(r.status_code))
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"avatar_path": pa})
    chk("PUT avatar own", r.status_code == 200 and r.json()["avatar_path"] == pa, r.text)
    r = requests.get(f"{BASE}/files/{pa}")
    chk("avatar file guest 200", r.status_code == 200 and r.headers.get("content-type", "").startswith("image/"), str(r.status_code))
    r = requests.get(f"{BASE}/files/{pb}")
    chk("other unattached guest still 401", r.status_code == 401, str(r.status_code))

    # post, comment, squad messages
    r = requests.post(f"{BASE}/posts", headers=H(ta), json={"category": "general", "body": "TEST_ avatar post"})
    chk("create post A", r.status_code == 200, r.text)
    gp = r.json()["id"]
    post_ids.append((gp, ta))
    au = r.json()["author"]
    chk("create_post author avatar+badge", au["avatar_path"] == pa and au["badge"] == "streamer", str(au))
    r = requests.get(f"{BASE}/posts", params={"author_id": ida})
    au = r.json()[0]["author"]
    chk("/posts author avatar+badge", au["avatar_path"] == pa and au["badge"] == "streamer", str(au))
    r = requests.get(f"{BASE}/posts/{gp}")
    chk("/posts/{id} author", r.json()["author"]["avatar_path"] == pa and r.json()["author"]["badge"] == "streamer")
    r = requests.post(f"{BASE}/posts/{gp}/comments", headers=H(ta), json={"body": "TEST_ comment"})
    chk("add comment", r.status_code == 200, r.text)
    print("  add_comment author:", r.json().get("author"))
    r = requests.get(f"{BASE}/posts/{gp}/comments")
    au = r.json()[0]["author"]
    chk("comments author avatar+badge", au["avatar_path"] == pa and au["badge"] == "streamer", str(au))

    # squad
    r = requests.post(f"{BASE}/posts", headers=H(demo_t), json={"category": "lfg", "title": "TEST_ squad", "game": "Valorant", "body": "TEST_", "lfg": {"platform": "PC", "rank": "Gold", "slots": 4, "mic": True}})
    chk("demo create lfg", r.status_code == 200, r.text)
    sq = r.json()["id"]
    post_ids.append((sq, demo_t))
    r = requests.post(f"{BASE}/posts/{sq}/join", headers=H(ta))
    chk("A joins squad", r.status_code == 200, r.text)
    r = requests.post(f"{BASE}/squads/{sq}/messages", headers=H(ta), json={"body": "TEST_ hello squad"})
    chk("A sends msg", r.status_code == 200, r.text)
    print("  send_message author:", r.json().get("author"))
    r = requests.get(f"{BASE}/squads/{sq}/messages", headers=H(ta))
    j = r.json()
    ma = j["messages"][0]["author"]
    chk("messages author avatar+badge", ma.get("avatar_path") == pa and ma.get("badge") == "streamer", str(ma))
    mem = [m for m in j["members"] if m["id"] == ida][0]
    chk("members avatar+badge", mem["avatar_path"] == pa and mem["badge"] == "streamer", str(mem))
    chk("logo_path initially None", j["logo_path"] is None)

    # logo
    r = requests.put(f"{BASE}/squads/{sq}/logo", headers=H(demo_t), json={"path": pd})
    chk("leader set logo 200", r.status_code == 200 and r.json()["logo_path"] == pd, r.text)
    r = requests.get(f"{BASE}/posts/{sq}")
    chk("post squad_logo_path", r.json()["squad_logo_path"] == pd, r.text)
    r = requests.get(f"{BASE}/squads/{sq}/messages", headers=H(ta))
    chk("messages logo_path", r.json()["logo_path"] == pd)
    r = requests.get(f"{BASE}/squads/mine", headers=H(ta))
    chk("squads/mine has logo", any(p["id"] == sq and p["squad_logo_path"] == pd for p in r.json()))
    r = requests.get(f"{BASE}/files/{pd}")
    chk("logo file guest 200", r.status_code == 200, str(r.status_code))
    r = requests.put(f"{BASE}/squads/{sq}/logo", headers=H(ta), json={"path": pa})
    chk("non-leader logo 403", r.status_code == 403, r.text)
    r = requests.put(f"{BASE}/squads/{sq}/logo", headers=H(demo_t), json={"path": pa})
    chk("leader logo other's file 400", r.status_code == 400, r.text)
    r = requests.put(f"{BASE}/squads/{gp}/logo", headers=H(ta), json={"path": pa})
    chk("non-lfg post logo 404", r.status_code == 404, r.text)
    r = requests.put(f"{BASE}/squads/{sq}/logo", headers=H(demo_t), json={"path": ""})
    chk("logo '' clears", r.status_code == 200 and r.json()["logo_path"] is None, r.text)
    r = requests.get(f"{BASE}/posts/{sq}")
    chk("post logo cleared", r.json()["squad_logo_path"] is None)

    # avatar clear
    r = requests.put(f"{BASE}/users/me", headers=H(ta), json={"avatar_path": ""})
    chk("avatar '' clears", r.status_code == 200 and r.json()["avatar_path"] is None, r.text)
    r = requests.get(f"{BASE}/posts/{gp}")
    chk("post author avatar cleared", r.json()["author"]["avatar_path"] is None)
    # activity actor card with badge
    r = requests.get(f"{BASE}/activity", headers=H(ta))
    chk("activity actor has avatar_path/badge keys", all("badge" in n["actor"] for n in r.json() if n["actor"]["username"] != "unknown"), str(r.json()[:1]))

    # regression
    r = requests.get(f"{BASE}/posts")
    chk("posts feed", r.status_code == 200 and len(r.json()) > 0)
    for s in ("foryou", "top"):
        chk(f"posts {s}", requests.get(f"{BASE}/posts", params={"sort": s}, headers=H(demo_t)).status_code == 200)
    r = requests.get(f"{BASE}/search", params={"q": "neon"})
    chk("search", r.status_code == 200 and any(u["username"] == "NeonViper" for u in r.json()["users"]), r.text[:200])
    r = requests.get(f"{BASE}/users/{ida}")
    chk("GET user has badges/featured", r.json()["badges"] == ["streamer"] and r.json()["featured_badge"] == "streamer", r.text)
    r = requests.get(f"{BASE}/auth/me", headers=H(demo_t))
    chk("auth/me demo", r.status_code == 200)
finally:
    for pid, tok in post_ids:
        requests.delete(f"{BASE}/posts/{pid}", headers=H(tok))
    for t in (ta, tb):
        requests.delete(f"{BASE}/users/me", headers=H(t), json={"password": "Gamer@12345"})

print(f"\n{sum(res)}/{len(res)} passed")
