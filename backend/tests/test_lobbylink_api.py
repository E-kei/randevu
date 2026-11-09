# LobbyLink backend regression tests: auth, posts, likes, comments, LFG, users/follow, upload, RSS
import os
import uuid
import pytest
import requests

BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@lobbylink.gg", "password": "Admin@12345"}
DEMO = {"email": "demo@lobbylink.gg", "password": "Demo@12345"}


def login(creds):
    r = requests.post(f"{API}/auth/login", json=creds, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def demo():
    return login(DEMO)


@pytest.fixture(scope="module")
def admin():
    return login(ADMIN)


@pytest.fixture(scope="module")
def newuser():
    suf = uuid.uuid4().hex[:8]
    payload = {"username": f"TEST_{suf}", "email": f"test_{suf}@example.com", "password": "Passw0rd!", "games": ["Valorant"]}
    r = requests.post(f"{API}/auth/register", json=payload, timeout=20)
    assert r.status_code == 200, r.text
    d = r.json()
    d["payload"] = payload
    return d


created_posts = []


@pytest.fixture(scope="module", autouse=True)
def cleanup(demo, admin):
    yield
    for pid in created_posts:
        requests.delete(f"{API}/posts/{pid}", headers=H(admin["token"]), timeout=20)


# --- Auth
class TestAuth:
    def test_login_demo(self, demo):
        assert demo["user"]["username"] == "NeonViper" and demo["token"]
        assert "password_hash" not in demo["user"] and "email" not in demo["user"]

    def test_login_bad(self):
        r = requests.post(f"{API}/auth/login", json={"email": DEMO["email"], "password": "wrong"})
        assert r.status_code == 401

    def test_register_and_me(self, newuser):
        r = requests.get(f"{API}/auth/me", headers=H(newuser["token"]))
        assert r.status_code == 200
        assert r.json()["username"] == newuser["payload"]["username"]
        assert r.json()["games"] == ["Valorant"]

    def test_register_duplicate(self, newuser):
        r = requests.post(f"{API}/auth/register", json=newuser["payload"])
        assert r.status_code == 409

    def test_register_invalid(self):
        r = requests.post(f"{API}/auth/register", json={"username": "a b!", "email": "x@example.com", "password": "Passw0rd!"})
        assert r.status_code in (400, 422)
        r = requests.post(f"{API}/auth/register", json={"username": "abcd", "email": "bad", "password": "short"})
        assert r.status_code == 422

    def test_me_noauth(self):
        assert requests.get(f"{API}/auth/me").status_code == 401


# --- Posts
class TestPosts:
    def test_list_new_and_foryou(self, demo):
        r = requests.get(f"{API}/posts?sort=new", headers=H(demo["token"]))
        assert r.status_code == 200 and isinstance(r.json(), list) and len(r.json()) > 0
        dates = [p["created_at"] for p in r.json()]
        assert dates == sorted(dates, reverse=True)
        r2 = requests.get(f"{API}/posts?sort=foryou", headers=H(demo["token"]))
        assert r2.status_code == 200 and isinstance(r2.json(), list)

    def test_filters(self, demo):
        r = requests.get(f"{API}/posts?category=forum", headers=H(demo["token"]))
        assert all(p["category"] == "forum" for p in r.json())
        r = requests.get(f"{API}/posts?category=esports,news", headers=H(demo["token"]))
        assert all(p["category"] in ("esports", "news") for p in r.json())
        r = requests.get(f"{API}/posts?game=valorant", headers=H(demo["token"]))
        assert all(p["game"].lower() == "valorant" for p in r.json())
        r = requests.get(f"{API}/posts?author_id={demo['user']['id']}&limit=2", headers=H(demo["token"]))
        assert len(r.json()) <= 2 and all(p["author"]["id"] == demo["user"]["id"] for p in r.json())

    def test_validation(self, demo):
        h = H(demo["token"])
        assert requests.post(f"{API}/posts", json={"category": "general"}, headers=h).status_code == 400
        assert requests.post(f"{API}/posts", json={"category": "forum", "body": "x"}, headers=h).status_code == 400
        assert requests.post(f"{API}/posts", json={"category": "highlight", "body": "x"}, headers=h).status_code == 400
        assert requests.post(f"{API}/posts", json={"category": "lfg", "body": "x"}, headers=h).status_code == 400
        assert requests.post(f"{API}/posts", json={"category": "bogus", "body": "x"}, headers=h).status_code == 422
        assert requests.post(f"{API}/posts", json={"category": "general", "media_path": "nope/x.jpg"}, headers=h).status_code == 400

    def test_create_get_like_comment_delete(self, demo, newuser):
        h = H(demo["token"])
        r = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ hello world", "game": "Valorant"}, headers=h)
        assert r.status_code == 200
        p = r.json()
        assert p["body"] == "TEST_ hello world" and p["like_count"] == 0
        pid = p["id"]
        g = requests.get(f"{API}/posts/{pid}", headers=h).json()
        assert g["id"] == pid
        l1 = requests.post(f"{API}/posts/{pid}/like", headers=h).json()
        assert l1 == {"liked": True, "like_count": 1}
        l2 = requests.post(f"{API}/posts/{pid}/like", headers=h).json()
        assert l2 == {"liked": False, "like_count": 0}
        c = requests.post(f"{API}/posts/{pid}/comments", json={"body": "TEST_ nice"}, headers=H(newuser["token"]))
        assert c.status_code == 200 and c.json()["author"]["id"] == newuser["user"]["id"]
        assert requests.post(f"{API}/posts/{pid}/comments", json={"body": ""}, headers=h).status_code == 422
        cl = requests.get(f"{API}/posts/{pid}/comments", headers=h).json()
        assert len(cl) == 1 and cl[0]["body"] == "TEST_ nice" and "_id" not in cl[0]
        assert requests.get(f"{API}/posts/{pid}", headers=h).json()["comment_count"] == 1
        # non-owner cannot delete
        assert requests.delete(f"{API}/posts/{pid}", headers=H(newuser["token"])).status_code == 403
        assert requests.delete(f"{API}/posts/{pid}", headers=h).status_code == 200
        assert requests.get(f"{API}/posts/{pid}", headers=h).status_code == 404

    def test_admin_can_delete(self, admin, newuser):
        r = requests.post(f"{API}/posts", json={"category": "forum", "title": "TEST_ thread", "body": "b"}, headers=H(newuser["token"]))
        assert r.status_code == 200
        pid = r.json()["id"]
        assert requests.delete(f"{API}/posts/{pid}", headers=H(admin["token"])).status_code == 200

    def test_highlight_video_url(self, demo):
        r = requests.post(f"{API}/posts", json={"category": "highlight", "title": "TEST_ clip", "video_url": "https://youtu.be/dQw4w9WgXcQ"}, headers=H(demo["token"]))
        assert r.status_code == 200 and r.json()["video_url"] == "https://youtu.be/dQw4w9WgXcQ"
        created_posts.append(r.json()["id"])


# --- LFG
class TestLfg:
    def test_join_flow(self, demo, newuser, admin):
        r = requests.post(f"{API}/posts", json={"category": "lfg", "title": "TEST_ squad", "game": "Apex Legends",
                                                "lfg": {"platform": "PC", "rank": "Gold", "slots": 2, "mic": True}}, headers=H(demo["token"]))
        assert r.status_code == 200
        p = r.json()
        created_posts.append(p["id"])
        assert p["lfg"]["joined_count"] == 1 and p["lfg"]["is_joined"] is True
        assert requests.post(f"{API}/posts/{p['id']}/join", headers=H(demo["token"])).status_code == 400
        j = requests.post(f"{API}/posts/{p['id']}/join", headers=H(newuser["token"])).json()
        assert j["lfg"]["joined_count"] == 2 and j["lfg"]["is_joined"] is True
        full = requests.post(f"{API}/posts/{p['id']}/join", headers=H(admin["token"]))
        assert full.status_code == 400 and "full" in full.json()["detail"].lower()
        lv = requests.post(f"{API}/posts/{p['id']}/join", headers=H(newuser["token"])).json()
        assert lv["lfg"]["joined_count"] == 1 and lv["lfg"]["is_joined"] is False

    def test_join_non_lfg(self, demo, newuser):
        posts = requests.get(f"{API}/posts?category=forum&limit=1", headers=H(demo["token"])).json()
        if posts:
            assert requests.post(f"{API}/posts/{posts[0]['id']}/join", headers=H(newuser["token"])).status_code == 404


# --- Users / follow / profile
class TestUsers:
    def test_get_user_and_follow(self, demo, newuser):
        uid = demo["user"]["id"]
        h = H(newuser["token"])
        u = requests.get(f"{API}/users/{uid}", headers=h).json()
        assert u["username"] == "NeonViper" and u["is_following"] is False and "email" not in u
        f = requests.post(f"{API}/users/{uid}/follow", headers=h).json()
        assert f["following"] is True
        assert requests.get(f"{API}/users/{uid}", headers=h).json()["is_following"] is True
        assert requests.get(f"{API}/auth/me", headers=h).json()["following"] == 1
        # foryou now includes demo's posts
        fy = requests.get(f"{API}/posts?sort=foryou&limit=50", headers=h).json()
        assert any(p["author"]["id"] == uid for p in fy)
        f2 = requests.post(f"{API}/users/{uid}/follow", headers=h).json()
        assert f2["following"] is False
        assert requests.post(f"{API}/users/{newuser['user']['id']}/follow", headers=h).status_code == 400
        assert requests.get(f"{API}/users/nonexistent", headers=h).status_code == 404

    def test_update_me_affects_foryou(self, newuser):
        h = H(newuser["token"])
        r = requests.put(f"{API}/users/me", json={"bio": "TEST_ bio", "games": ["Apex Legends"], "platforms": ["PC"]}, headers=h)
        assert r.status_code == 200 and r.json()["games"] == ["Apex Legends"] and r.json()["bio"] == "TEST_ bio"
        me = requests.get(f"{API}/auth/me", headers=h).json()
        assert me["platforms"] == ["PC"]
        fy = requests.get(f"{API}/posts?sort=foryou&limit=50", headers=h).json()
        assert len(fy) > 0 and all(p["game"].lower() == "apex legends" for p in fy)
        assert requests.put(f"{API}/users/me", json={"bio": "x" * 201}, headers=h).status_code == 422


# --- Upload / files
class TestUpload:
    PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a0e5d1d90000000049454e44ae426082")

    def test_upload_and_download(self, demo):
        h = H(demo["token"])
        r = requests.post(f"{API}/upload", files={"file": ("t.png", self.PNG, "image/png")}, headers=h, timeout=60)
        assert r.status_code == 200, r.text
        path = r.json()["path"]
        assert r.json()["media_type"] == "image"
        d = requests.get(f"{API}/files/{path}?token={demo['token']}", timeout=60)
        assert d.status_code == 200 and d.content == self.PNG
        assert requests.get(f"{API}/files/{path}", timeout=30).status_code == 401
        p = requests.post(f"{API}/posts", json={"category": "highlight", "title": "TEST_ img", "media_path": path, "media_type": "image"}, headers=h)
        assert p.status_code == 200
        created_posts.append(p.json()["id"])

    def test_upload_reject_type(self, demo):
        r = requests.post(f"{API}/upload", files={"file": ("t.txt", b"hello", "text/plain")}, headers=H(demo["token"]))
        assert r.status_code == 400


# --- External RSS
class TestNews:
    @pytest.mark.parametrize("topic", ["news", "esports"])
    def test_external(self, demo, topic):
        r = requests.get(f"{API}/external-news?topic={topic}", headers=H(demo["token"]), timeout=40)
        assert r.status_code == 200
        items = r.json()
        assert len(items) > 0, f"no RSS items for {topic}"
        assert all(k in items[0] for k in ("title", "link", "source", "published_at"))
