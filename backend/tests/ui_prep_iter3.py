# UI test prep for iteration 3: creates TEST users/squad and watches email_codes to plant known code 123456
import json, sys, time, uuid, bcrypt, requests
from pymongo import MongoClient

API = "https://randevu-site--7zuzc3xt.preview.emergentagent.com/api"
db = MongoClient("mongodb://localhost:27017")["test_database"]

if sys.argv[1] == "prep":
    out = {}
    for k in ("u1", "u2"):
        suf = uuid.uuid4().hex[:8]
        p = {"username": f"TEST_{suf}", "email": f"test_{suf}@example.com", "password": "Passw0rd!", "games": ["Valorant"]}
        r = requests.post(f"{API}/auth/register", json=p).json()
        out[k] = {**p, "id": r["user"]["id"], "token": r["token"]}
    demo = requests.post(f"{API}/auth/login", json={"email": "demo@lobbylink.gg", "password": "Demo@12345"}).json()
    H = {"Authorization": f"Bearer {demo['token']}"}
    sq = requests.post(f"{API}/posts", json={"category": "lfg", "game": "Valorant", "title": "TEST_ UI squad", "lfg": {"slots": 4}}, headers=H).json()
    code = requests.post(f"{API}/squads/{sq['id']}/invite", headers=H).json()["code"]
    H2 = {"Authorization": f"Bearer {out['u2']['token']}"}
    p2 = requests.post(f"{API}/posts", json={"category": "general", "body": "TEST_ post by u2 for moderation"}, headers=H2).json()
    out.update({"squad_id": sq["id"], "invite_code": code, "u2_post": p2["id"], "demo_id": demo["user"]["id"]})
    json.dump(out, open("/tmp/ui_prep.json", "w"))
    print(json.dumps(out))
elif sys.argv[1] == "watch":
    d = json.load(open("/tmp/ui_prep.json"))
    ids = [d["u1"]["id"], d["u2"]["id"]]
    h = bcrypt.hashpw(b"123456", bcrypt.gensalt()).decode()
    end = time.time() + 1200
    while time.time() < end:
        for rec in db.email_codes.find({"user_id": {"$in": ids}, "planted": {"$ne": True}}):
            db.email_codes.update_one({"id": rec["id"]}, {"$set": {"code_hash": h, "planted": True}})
            print("planted", rec["user_id"], rec["purpose"], flush=True)
        time.sleep(0.3)
