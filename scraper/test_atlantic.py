import requests, json

API_BASE = "https://sb2frontend-altenar2.biahosted.com/api/widget"
r = requests.get(f"{API_BASE}/GetEvents?culture=es-ES&timezoneOffset=300&integration=acity&sportId=66", timeout=15)
data = r.json()
events = data.get("events", [])
if events:
    eid = events[0]["id"]
    r2 = requests.get(f"{API_BASE}/GetEventDetails?culture=es-ES&timezoneOffset=300&integration=acity&eventId={eid}", timeout=15)
    d = r2.json()
    all_odds = {o["id"]: o for o in d.get("odds", [])}
    for mk in d.get("markets", [])[:10]:
        tid = mk.get("typeId")
        mname = mk.get("name", "")
        merged_desktop = mk.get("desktopOddIds", [])
        merged_mobile = mk.get("mobileOddIds", [])
        print(f"typeId={tid} name={mname}")
        print(f"  desktopOddIds={json.dumps(merged_desktop)[:200]}")
        print(f"  mobileOddIds={json.dumps(merged_mobile)[:200]}")
        
        merged = merged_desktop or merged_mobile
        if not isinstance(merged, list) or len(merged) < 2:
            print(f"  -> SKIP: merged not list or <2 groups")
            continue
        if not merged[0] or not merged[1]:
            print(f"  -> SKIP: empty first or second group")
            continue
        
        all_group_odds = []
        for group in merged:
            if isinstance(group, list):
                for oid in group:
                    odd = all_odds.get(oid)
                    if odd:
                        all_group_odds.append(odd)
        
        over_list = [o for o in all_group_odds if 'mas de' in o.get("name", "").lower() or 'más de' in o.get("name", "").lower()]
        under_list = [o for o in all_group_odds if 'menos de' in o.get("name", "").lower()]
        print(f"  all_group={len(all_group_odds)} over={len(over_list)} under={len(under_list)}")
        if over_list and under_list:
            print(f"  -> PAIR FOUND! over[0]={over_list[0].get('name')} under[0]={under_list[0].get('name')}")
