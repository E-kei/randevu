# LobbyLink iteration 3: password reset, email verification (2FA), link gating, account deletion,
# block/report/admin moderation, squad invites, latest_comment on feed
import os
import uuid
from datetime import datetime, timezone, timedelta

import bcrypt
import pytest
import requests
from pymongo import MongoClient

BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@lobbylink.gg", "password": "Admin@12345"}
DEMO = {"email": "demo@lobbylink.gg", "password": "Demo@12345"}


def _env(key):
    for line in open("/app/backend/.env"):
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip('"')


mdb = MongoClient(_env("MONGO_URL"))[_env("DB_NAME")]


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def login(c):
    r = requests.post(f"{API}/auth/login", json=c, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


def register(domain="example.com"):
    suf = uuid.uuid4().hex[:8]
    p = {"username": f"TEST_{suf}", "email": f"test_{suf}@{domain}", "password": "Passw0rd!", "games": ["Valorant"]}
    r = requests.post(f"{API}/auth/register", json=p, timeout=20)
    assert r.status_code == 200, r.text
    d = r.json()
    d["email"] = p["email"]
    return d


def plant_code(user_id, purpose, code="123456", created_delta_s=-120):
    mdb.email_codes.delete_many({"user_id": user_id, "purpose": purpose})
    now = datetime.now(timezone.utc)
    mdb.email_codes.insert_one({
        "id": str(uuid.uuid4()), "user_id": user_id, "purpose": purpose,
        "code_hash": bcrypt.hashpw(code.encode(), bcrypt.gensalt()).decode(), "attempts": 0,
        "created_at": (now + timedelta(seconds=created_delta_s)).isoformat(),
        "expires_at": (now + timedelta(minutes=15)).isoformat(),
    })


created_users = []


@pytest.fixture(scope="module")
def admin():
    return login(ADMIN)


@pytest.fixture(scope="module")
def demo():
    return login(DEMO)


@pytest.fixture(scope="module")
def ua():
    u = register()
    created_users.append(u)
    return u


@pytest.fixture(scope="module")
def ub():
    u = register()
    created_users.append(u)
    return u


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for u in created_users:
        requests.delete(f"{API}/users/me", json={"password": u.get("pw", "Passw0rd!")}, headers=H(u["token"]), timeout=20)


# ---- Password reset ----
class TestReset:
    def test_forgot_unknown_ok(self):
        r = requests.post(f"{API}/auth/forgot", json={"email": f"nobody_{uuid.uuid4().hex[:6]}@example.com"})
        assert r.status_code == 200 and r.json()["ok"] is True

    def test_reset_flow_wrong_code_attempts_and_success(self, ua):
        uid = ua["user"]["id"]
        plant_code(uid, "reset", "123456")
        for i in range(5):
            r = requests.post(f"{API}/auth/reset", json={"email": ua["email"], "code": "000000", "new_password": "NewPassw0rd!"})
            assert r.status_code == 400, (i, r.text)
        r = requests.post(f"{API}/auth/reset", json={"email": ua["email"], "code": "123456", "new_password": "NewPassw0rd!"})
        assert r.status_code == 429, r.text
        plant_code(uid, "reset", "654321")
        r = requests.post(f"{API}/auth/reset", json={"email": ua["email"], "code": "654321", "new_password": "NewPassw0rd!"})
        assert r.status_code == 200, r.text
        assert r.json()["token"] and r.json()["user"]["id"] == uid
        ua["pw"] = "NewPassw0rd!"
        ua["token"] = r.json()["token"]
        assert requests.post(f"{API}/auth/login", json={"email": ua["email"], "password": "NewPassw0rd!"}).status_code == 200
        assert requests.post(f"{API}/auth/login", json={"email": ua["email"], "password": "Passw0rd!"}).status_code == 401
        # code consumed
        r = requests.post(f"{API}/auth/reset", json={"email": ua["email"], "code": "654321", "new_password": "Another1!"})
        assert r.status_code == 400

    def test_forgot_cooldown_429(self, ub):
        plant_code(ub["user"]["id"], "reset", "111111", created_delta_s=-5)
        r = requests.post(f"{API}/auth/forgot", json={"email": ub["email"]})
        assert r.status_code == 429, r.text


# ---- Verification + link gating ----
class TestVerify:
    def test_unverified_me_and_link_gate(self, ub):
        me = requests.get(f"{API}/auth/me", headers=H(ub["token"])).json()
        assert me["verified"] is False
        for payload in [
            {"category": "highlight", "title": "TEST_clip", "video_url": "https://youtube.com/watch?v=x"},
            {"category": "general", "body": "TEST_ check https://evil.com now"},
            {"category": "general", "title": "TEST_ www.site.com here"},
        ]:
            r = requests.post(f"{API}/posts", json=payload, headers=H(ub["token"]))
            assert r.status_code == 403, r.text
            assert "Verify your account" in r.json()["detail"]
        r = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ plain text"}, headers=H(ub["token"]))
        assert r.status_code == 200

    def test_upload_video_unverified_403(self, ub):
        r = requests.post(f"{API}/upload", files={"file": ("a.mp4", b"0000", "video/mp4")}, headers=H(ub["token"]))
        assert r.status_code == 403, r.text

    def test_upload_image_unverified_ok(self, ub):
        png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6300010000000500010d0a2db40000000049454e44ae426082")
        r = requests.post(f"{API}/upload", files={"file": ("a.png", png, "image/png")}, headers=H(ub["token"]), timeout=60)
        assert r.status_code == 200, r.text
        assert r.json()["media_type"] == "image"

    def test_verify_confirm(self, ub):
        uid = ub["user"]["id"]
        plant_code(uid, "verify", "222222")
        r = requests.post(f"{API}/auth/verify/confirm", json={"code": "999999"}, headers=H(ub["token"]))
        assert r.status_code == 400
        r = requests.post(f"{API}/auth/verify/confirm", json={"code": "222222"}, headers=H(ub["token"]))
        assert r.status_code == 200 and r.json()["verified"] is True
        assert requests.get(f"{API}/auth/me", headers=H(ub["token"])).json()["verified"] is True
        r = requests.post(f"{API}/auth/verify/send", headers=H(ub["token"]))
        assert r.status_code == 200 and r.json().get("already_verified") is True
        r = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ link https://example.com"}, headers=H(ub["token"]))
        assert r.status_code == 200, r.text
        assert r.json()["author"]["verified"] is True


# ---- Block / report / admin ----
class TestModeration:
    def test_block_hides_posts_and_comments(self, ua, ub, demo):
        p = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ blockable"}, headers=H(ub["token"])).json()
        requests.post(f"{API}/posts/{p['id']}/comments", json={"body": "TEST_ c by b"}, headers=H(ub["token"]))
        dp = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ demo-less post by a"}, headers=H(ua["token"])).json()
        requests.post(f"{API}/posts/{dp['id']}/comments", json={"body": "TEST_ b comment on a"}, headers=H(ub["token"]))
        r = requests.post(f"{API}/users/{ub['user']['id']}/block", headers=H(ua["token"]))
        assert r.status_code == 200 and r.json()["blocked"] is True
        feed = requests.get(f"{API}/posts?limit=50", headers=H(ua["token"])).json()
        assert all(x["author"]["id"] != ub["user"]["id"] for x in feed)
        cm = requests.get(f"{API}/posts/{dp['id']}/comments", headers=H(ua["token"])).json()
        assert all(c["author_id"] != ub["user"]["id"] for c in cm)
        mine = [x for x in feed if x["id"] == dp["id"]]
        assert mine, "own post missing"
        # latest_comment preview should not leak blocked author's comment
        lc = mine[0]["latest_comment"]
        assert lc is None or lc["username"] != ub["user"]["username"], f"latest_comment leaks blocked user: {lc}"

    def test_blocked_list_and_unblock(self, ua, ub):
        bl = requests.get(f"{API}/users/me/blocked", headers=H(ua["token"])).json()
        assert any(b["id"] == ub["user"]["id"] for b in bl)
        prof = requests.get(f"{API}/users/{ub['user']['id']}", headers=H(ua["token"])).json()
        assert prof["is_blocked"] is True
        r = requests.post(f"{API}/users/{ub['user']['id']}/block", headers=H(ua["token"]))
        assert r.json()["blocked"] is False
        assert requests.get(f"{API}/users/me/blocked", headers=H(ua["token"])).json() == []

    def test_block_self_400(self, ua):
        assert requests.post(f"{API}/users/{ua['user']['id']}/block", headers=H(ua["token"])).status_code == 400

    def test_reports_admin_queue(self, ua, ub, admin):
        p = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ reportable"}, headers=H(ub["token"])).json()
        r = requests.post(f"{API}/reports", json={"target_type": "post", "target_id": p["id"], "reason": "spam"}, headers=H(ua["token"]))
        assert r.status_code == 200
        r = requests.post(f"{API}/reports", json={"target_type": "user", "target_id": ub["user"]["id"], "reason": "harassment"}, headers=H(ua["token"]))
        assert r.status_code == 200
        assert requests.post(f"{API}/reports", json={"target_type": "post", "target_id": "nope", "reason": "spam"}, headers=H(ua["token"])).status_code == 404
        assert requests.get(f"{API}/admin/reports", headers=H(ua["token"])).status_code == 403
        q = requests.get(f"{API}/admin/reports", headers=H(admin["token"])).json()
        rp = [x for x in q if x["target_id"] == p["id"]][0]
        ru = [x for x in q if x["target_id"] == ub["user"]["id"]][0]
        assert rp["preview"] == "TEST_ reportable"
        assert requests.post(f"{API}/admin/reports/{rp['id']}/resolve?action=remove", headers=H(ua["token"])).status_code == 403
        assert requests.post(f"{API}/admin/reports/{rp['id']}/resolve?action=remove", headers=H(admin["token"])).status_code == 200
        assert requests.get(f"{API}/posts/{p['id']}", headers=H(ua["token"])).status_code == 404
        assert requests.post(f"{API}/admin/reports/{ru['id']}/resolve?action=dismiss", headers=H(admin["token"])).status_code == 200
        q2 = requests.get(f"{API}/admin/reports", headers=H(admin["token"])).json()
        assert not any(x["id"] in (rp["id"], ru["id"]) for x in q2)


# ---- Squad invites + latest_comment ----
class TestInvites:
    def test_invite_flow(self, ua, ub, admin):
        sq = requests.post(f"{API}/posts", json={"category": "lfg", "game": "Valorant", "title": "TEST_ squad", "lfg": {"slots": 2}}, headers=H(ua["token"])).json()
        assert requests.post(f"{API}/squads/{sq['id']}/invite", headers=H(ub["token"])).status_code == 403
        r = requests.post(f"{API}/squads/{sq['id']}/invite", headers=H(ua["token"]))
        assert r.status_code == 200
        code = r.json()["code"]
        assert requests.post(f"{API}/squads/{sq['id']}/invite", headers=H(ua["token"])).json()["code"] == code
        # not exposed to non-leaders
        other = requests.get(f"{API}/posts/{sq['id']}", headers=H(ub["token"])).json()
        assert "invite_code" not in other["lfg"]
        own = requests.get(f"{API}/posts/{sq['id']}", headers=H(ua["token"])).json()
        assert own["lfg"].get("invite_code") == code
        pv = requests.get(f"{API}/invites/{code}", headers=H(ub["token"]))
        assert pv.status_code == 200 and pv.json()["id"] == sq["id"] and "invite_code" not in pv.json()["lfg"]
        assert requests.get(f"{API}/invites/badcode123", headers=H(ub["token"])).status_code == 404
        j = requests.post(f"{API}/invites/{code}/join", headers=H(ub["token"]))
        assert j.status_code == 200 and j.json()["lfg"]["is_joined"] is True and j.json()["lfg"]["joined_count"] == 2
        # idempotent re-join
        assert requests.post(f"{API}/invites/{code}/join", headers=H(ub["token"])).status_code == 200
        full = requests.post(f"{API}/invites/{code}/join", headers=H(admin["token"]))
        assert full.status_code == 400 and "full" in full.json()["detail"].lower()
        msgs = requests.get(f"{API}/squads/{sq['id']}/messages", headers=H(ub["token"]))
        assert msgs.status_code == 200

    def test_latest_comment(self, ua, ub):
        p = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ lc"}, headers=H(ua["token"])).json()
        assert p["latest_comment"] is None
        requests.post(f"{API}/posts/{p['id']}/comments", json={"body": "TEST_ first"}, headers=H(ua["token"]))
        requests.post(f"{API}/posts/{p['id']}/comments", json={"body": "TEST_ second"}, headers=H(ub["token"]))
        feed = requests.get(f"{API}/posts?limit=50", headers=H(ua["token"])).json()
        f = [x for x in feed if x["id"] == p["id"]][0]
        assert f["latest_comment"]["body"] == "TEST_ second" and f["latest_comment"]["username"] == ub["user"]["username"]


# ---- Account deletion ----
class TestDelete:
    def test_admin_cannot_delete(self, admin):
        r = requests.delete(f"{API}/users/me", json={"password": ADMIN["password"]}, headers=H(admin["token"]))
        assert r.status_code == 400

    def test_delete_account(self, demo):
        u = register()
        requests.post(f"{API}/users/{demo['user']['id']}/follow", headers=H(u["token"]))
        p = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ delme"}, headers=H(u["token"])).json()
        requests.post(f"{API}/posts/{p['id']}/comments", json={"body": "TEST_ c"}, headers=H(u["token"]))
        assert requests.delete(f"{API}/users/me", json={"password": "wrong"}, headers=H(u["token"])).status_code == 401
        assert requests.delete(f"{API}/users/me", json={"password": "Passw0rd!"}, headers=H(u["token"])).status_code == 200
        assert mdb.users.find_one({"id": u["user"]["id"]}) is None
        assert mdb.posts.count_documents({"author_id": u["user"]["id"]}) == 0
        assert mdb.comments.count_documents({"author_id": u["user"]["id"]}) == 0
        assert mdb.follows.count_documents({"follower_id": u["user"]["id"]}) == 0
        assert requests.get(f"{API}/auth/me", headers=H(u["token"])).status_code == 401
        assert requests.post(f"{API}/auth/login", json={"email": u["email"], "password": "Passw0rd!"}).status_code == 401
