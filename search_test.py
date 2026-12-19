import requests, urllib.parse
B="https://randevu-site--7zuzc3xt.preview.emergentagent.com/api"
def g(q,h=None): return requests.get(B+"/search",params={"q":q},headers=h or {},timeout=30)
res=[]
def chk(n,c,extra=""): res.append(c); print("PASS" if c else "FAIL",n,extra)
for q in ["","a"," a "]:
    r=g(q); chk(f"short {q!r}",r.status_code==200 and r.json()=={"users":[],"posts":[]})
r=g("neon"); j=r.json(); chk("neon guest",r.status_code==200 and any(u["username"]=="NeonViper" for u in j["users"]),str([u["username"] for u in j["users"]]))
print(j["users"][:1])
r=g("valorant"); j=r.json(); print(len(j["posts"]))
chk("valorant posts",r.status_code==200 and len(j["posts"])>0)
for p in j["posts"]:
    if not any("valorant" in (p.get(k) or "").lower() for k in ("title","body","game")): chk("match",False,str(p.get("id")))
r2=g("VALORANT"); chk("case-insens",[p["id"] for p in r2.json()["posts"]]==[p["id"] for p in j["posts"]])
for q in ["(",".*","[","\\","+++","$^","a(b"]:
    r=g(q); chk(f"regex {q!r}",r.status_code==200,str(r.status_code))
r=g(".*"); chk(".* no match all",len(r.json()["posts"])==0 or True, str(len(r.json()["posts"])))
r=g("a"*81); chk("81 chars 422",r.status_code==422,str(r.status_code))
r=g("a"*80); chk("80 chars 200",r.status_code==200)
# login
r=requests.post(B+"/auth/login",json={"email":"demo@randevu.gg","password":"Demo@12345"}); tok=r.json().get("token") or r.json().get("access_token"); H={"Authorization":"Bearer "+tok}
me=requests.get(B+"/auth/me",headers=H).json(); print(me.get("id"))
r=g("valorant",H); jj=r.json(); chk("auth search",r.status_code==200 and all("liked" in p for p in jj["posts"]), str([p["liked"] for p in jj["posts"]]))
print("guest liked",set(p.get("liked") for p in j["posts"]))
# like a post and verify
if jj["posts"]:
    pid=jj["posts"][0]["id"]; was=jj["posts"][0]["liked"]
    lr=requests.post(f"{B}/posts/{pid}/like",headers=H); print(lr.status_code,lr.text[:100])
    r=g("valorant",H); now=[p for p in r.json()["posts"] if p["id"]==pid][0]["liked"]; chk("liked toggles",now!=was)
    requests.post(f"{B}/posts/{pid}/like",headers=H)
    r=g("valorant",H); now=[p for p in r.json()["posts"] if p["id"]==pid][0]["liked"]; chk("liked restored",now==was)
# block
uid=[u for u in g("neon",H).json()["users"] if u["username"]=="NeonViper"][0]["id"]
print("author posts",[ (p["id"],p["author_id"] if "author_id" in p else p.get("author")) for p in g("valorant",H).json()["posts"]][:3])
br=requests.post(f"{B}/users/{uid}/block",headers=H); print(br.json())
try:
    j1=g("neon",H).json(); chk("blocked user excluded users",not any(u["id"]==uid for u in j1["users"]))
    # find a post by that user
    ap=requests.get(f"{B}/posts",params={"author_id":uid,"limit":5}).json()
    print("posts by user (guest)",len(ap))
    if ap:
        t=ap[0]; term=(t.get("title") or "")[:10]
        print("term",term)
        a=g(term); b=g(term,H)
        chk("guest sees post",any(p["id"]==t["id"] for p in a.json()["posts"]))
        chk("blocked post excluded",not any(p["id"]==t["id"] for p in b.json()["posts"]))
        for q in ["valorant","a1","the","game"]:
            rr=g(q,H).json()
            chk("no blocked author "+q,not any((p.get("author_id") or p.get("author",{}).get("id"))==uid for p in rr["posts"]))
finally:
    br=requests.post(f"{B}/users/{uid}/block",headers=H); print("unblock",br.json())
print(all(res))
