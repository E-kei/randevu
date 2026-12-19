import requests
B="https://randevu-site--7zuzc3xt.preview.emergentagent.com/api"
def g(q,h=None): return requests.get(B+"/search",params={"q":q},headers=h or {},timeout=30).json()
r=requests.post(B+"/auth/login",json={"email":"demo@randevu.gg","password":"Demo@12345"}); tok=r.json().get("token") or r.json().get("access_token"); H={"Authorization":"Bearer "+tok}
uid="d1d8cdc4-bb4c-4ca4-8162-7b8fece5f191"
ap=requests.get(f"{B}/posts",params={"author_id":uid,"limit":5}).json(); print(len(ap))
t=ap[0]; term=t["title"][:10]; print(term)
print("before: users",[u["username"] for u in g("randevu",H)["users"]],"posts has",any(p["id"]==t["id"] for p in g(term,H)["posts"]))
print(requests.post(f"{B}/users/{uid}/block",headers=H).json())
try:
    print("after users",[u["username"] for u in g("randevu",H)["users"]])
    print("post excluded",not any(p["id"]==t["id"] for p in g(term,H)["posts"]))
    print("guest still sees",any(p["id"]==t["id"] for p in g(term)["posts"]), [u["username"] for u in g("randevu")["users"]])
finally:
    print(requests.post(f"{B}/users/{uid}/block",headers=H).json())
print("after unblock",[u["username"] for u in g("randevu",H)["users"]],any(p["id"]==t["id"] for p in g(term,H)["posts"]))
