# LobbyLink iteration 2: activity inbox, squad chat, help hub, game hub filters
import os
import uuid
import time
import pytest
import requests

BASE_URL = (os.environ.get("EXPO_BACKEND_URL") or os.environ.get("EXPO_PUBLIC_BACKEND_URL")).rstrip("/")
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@lobbylink.gg", "password": "Admin@12345"}


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def register():
    suf = uuid.uuid4().hex[:8]
    payload = {"username": f"TEST_{suf}", "email": f"test_{suf}@example.com", "password": "Passw0rd!", "games": ["Valorant"]}
    r = requests.post(f"{API}/auth/register", json=payload, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture(scope="module")
def ua():
    return register()


@pytest.fixture(scope="module")
def ub():
    return register()


@pytest.fixture(scope="module")
def admin():
    r = requests.post(f"{API}/auth/login", json=ADMIN, timeout=20)
    assert r.status_code == 200
    return r.json()


@pytest.fixture(scope="module")
def created():
    ids = []
    yield ids
    # cleanup posts created (by owner token)
    for tok, pid in ids:
        requests.delete(f"{API}/posts/{pid}", headers=H(tok), timeout=20)


def acts(u):
    r = requests.get(f"{API}/activity", headers=H(u["token"]), timeout=20)
    assert r.status_code == 200
    return r.json()


# ---- Activity inbox ----
class TestActivity:
    def test_like_notifies_not_unlike_not_self(self, ua, ub, created):
        p = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ like me"}, headers=H(ua["token"])).json()
        created.append((ua["token"], p["id"]))
        # self like -> no notif
        requests.post(f"{API}/posts/{p['id']}/like", headers=H(ua["token"]))
        assert not [a for a in acts(ua) if a["type"] == "like"]
        r = requests.post(f"{API}/posts/{p['id']}/like", headers=H(ub["token"]))
        assert r.json()["liked"] is True
        likes = [a for a in acts(ua) if a["type"] == "like"]
        assert len(likes) == 1 and likes[0]["actor"]["id"] == ub["user"]["id"] and likes[0]["post_id"] == p["id"]
        assert likes[0]["post_title"]
        # unlike -> no new notif
        requests.post(f"{API}/posts/{p['id']}/like", headers=H(ub["token"]))
        assert len([a for a in acts(ua) if a["type"] == "like"]) == 1

    def test_comment_and_follow_notify(self, ua, ub, created):
        pid = created[0][1]
        requests.post(f"{API}/posts/{pid}/comments", json={"body": "TEST_ nice"}, headers=H(ub["token"]))
        c = [a for a in acts(ua) if a["type"] == "comment"]
        assert len(c) == 1 and c[0]["text"] == "TEST_ nice"
        r = requests.post(f"{API}/users/{ua['user']['id']}/follow", headers=H(ub["token"]))
        assert r.json()["following"] is True
        assert len([a for a in acts(ua) if a["type"] == "follow"]) == 1

    def test_unread_and_mark_read(self, ua):
        r = requests.get(f"{API}/activity/unread", headers=H(ua["token"]))
        assert r.status_code == 200 and r.json()["count"] >= 3
        r = requests.post(f"{API}/activity/read", headers=H(ua["token"]))
        assert r.json()["ok"] is True
        assert requests.get(f"{API}/activity/unread", headers=H(ua["token"])).json()["count"] == 0
        assert all(a["read"] for a in acts(ua))

    def test_activity_requires_auth(self):
        assert requests.get(f"{API}/activity").status_code in (401, 403)


# ---- Squad chat ----
class TestSquadChat:
    def test_squad_flow(self, ua, ub, admin, created):
        r = requests.post(f"{API}/posts", json={"category": "lfg", "title": "TEST_ squad", "game": "Valorant",
                                                "lfg": {"slots": 3}}, headers=H(ua["token"]))
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        created.append((ua["token"], sid))
        # non-member 403
        assert requests.get(f"{API}/squads/{sid}/messages", headers=H(ub["token"])).status_code == 403
        assert requests.post(f"{API}/squads/{sid}/messages", json={"body": "hi"}, headers=H(ub["token"])).status_code == 403
        # join -> join notif
        j = requests.post(f"{API}/posts/{sid}/join", headers=H(ub["token"]))
        assert j.status_code == 200 and j.json()["lfg"]["is_joined"] is True
        assert [a for a in acts(ua) if a["type"] == "join" and a["post_id"] == sid]
        # my squads
        mine = requests.get(f"{API}/squads/mine", headers=H(ub["token"])).json()
        assert any(s["id"] == sid for s in mine)
        # send message
        m = requests.post(f"{API}/squads/{sid}/messages", json={"body": "TEST_ gg"}, headers=H(ub["token"]))
        assert m.status_code == 200 and m.json()["body"] == "TEST_ gg" and m.json()["author"]["id"] == ub["user"]["id"]
        # empty message 422
        assert requests.post(f"{API}/squads/{sid}/messages", json={"body": ""}, headers=H(ub["token"])).status_code == 422
        g = requests.get(f"{API}/squads/{sid}/messages", headers=H(ua["token"])).json()
        assert g["leader_id"] == ua["user"]["id"]
        assert {x["id"] for x in g["members"]} == {ua["user"]["id"], ub["user"]["id"]}
        assert g["messages"][-1]["body"] == "TEST_ gg"
        # message notif to leader, not sender
        assert [a for a in acts(ua) if a["type"] == "message" and a["post_id"] == sid]
        assert not [a for a in acts(ub) if a["type"] == "message" and a["post_id"] == sid]
        mine2 = requests.get(f"{API}/squads/mine", headers=H(ub["token"])).json()
        s = [x for x in mine2 if x["id"] == sid][0]
        assert s["last_message"]["body"] == "TEST_ gg"
        # admin non-member 403
        assert requests.get(f"{API}/squads/{sid}/messages", headers=H(admin["token"])).status_code == 403
        assert requests.get(f"{API}/squads/nonexistent/messages", headers=H(ua["token"])).status_code == 404


# ---- Help hub ----
class TestHelp:
    def test_help_create_filter_solve(self, ua, ub, created):
        assert requests.post(f"{API}/posts", json={"category": "help", "body": "no title", "help_type": "guide"},
                             headers=H(ua["token"])).status_code == 400
        assert requests.post(f"{API}/posts", json={"category": "help", "title": "x", "help_type": "bogus"},
                             headers=H(ua["token"])).status_code == 422
        g = requests.post(f"{API}/posts", json={"category": "help", "title": "TEST_ guide", "body": "b", "game": "Valorant",
                                                "help_type": "guide"}, headers=H(ua["token"])).json()
        s = requests.post(f"{API}/posts", json={"category": "help", "title": "TEST_ stuck", "body": "b",
                                                "help_type": "stuck"}, headers=H(ua["token"])).json()
        created.extend([(ua["token"], g["id"]), (ua["token"], s["id"])])
        assert g["help_type"] == "guide" and s["help_type"] == "stuck" and s["solved"] is False
        guides = requests.get(f"{API}/posts", params={"category": "help", "help_type": "guide", "limit": 50}, headers=H(ua["token"])).json()
        assert any(p["id"] == g["id"] for p in guides) and not any(p["id"] == s["id"] for p in guides)
        assert all(p["help_type"] == "guide" for p in guides)
        # solve: non-author 403
        assert requests.post(f"{API}/posts/{s['id']}/solve", headers=H(ub["token"])).status_code == 403
        r = requests.post(f"{API}/posts/{s['id']}/solve", headers=H(ua["token"]))
        assert r.status_code == 200 and r.json()["solved"] is True
        assert requests.get(f"{API}/posts/{s['id']}", headers=H(ua["token"])).json()["solved"] is True
        r = requests.post(f"{API}/posts/{s['id']}/solve", headers=H(ua["token"]))
        assert r.json()["solved"] is False
        # solve on non-help 404
        gp = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ gen"}, headers=H(ua["token"])).json()
        created.append((ua["token"], gp["id"]))
        assert requests.post(f"{API}/posts/{gp['id']}/solve", headers=H(ua["token"])).status_code == 404


# ---- Game hub filters ----
class TestGameHub:
    def test_top_by_game(self, ua):
        r = requests.get(f"{API}/posts", params={"sort": "top", "game": "valorant"}, headers=H(ua["token"]))
        assert r.status_code == 200
        posts = r.json()
        assert all(p["game"].lower() == "valorant" for p in posts)
        scores = [p["like_count"] * 2 + p["comment_count"] * 3 for p in posts]
        assert scores == sorted(scores, reverse=True)

    def test_multi_category(self, ua):
        r = requests.get(f"{API}/posts", params={"category": "news,esports"}, headers=H(ua["token"]))
        assert r.status_code == 200
        assert all(p["category"] in ("news", "esports") for p in r.json())
