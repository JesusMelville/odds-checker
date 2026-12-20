import sys, os, requests, json, time
from concurrent.futures import ThreadPoolExecutor, as_completed

scraper_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.')
sys.path.insert(0, scraper_dir)
os.chdir(scraper_dir)

from core.normalization import normalize_text, canonical_mercado, es_cuota_sospechosa
from core.market_mapping import detectar
from utils.utils import enviar_oportunidades_batch

API = "https://sb2frontend-altenar2.biahosted.com/api/widget"
INTEGRATION = "acity"

# Fetch events
r = requests.get(f"{API}/GetEvents", params={"culture": "es-ES", "timezoneOffset": 300, "integration": INTEGRATION, "sportId": 66}, timeout=15)
data = r.json()
events = data.get("events", [])[:20]
champs = {c["id"]: c["name"] for c in data.get("champs", []) if c.get("id")}
print(f"Testing {len(events)} Atlantic events")

def process_event(ev):
    eid = ev["id"]
    ev_name = ev.get("name", "")
    try:
        r2 = requests.get(f"{API}/GetEventDetails", params={"culture": "es-ES", "timezoneOffset": 300, "integration": INTEGRATION, "eventId": eid}, timeout=15)
        detail = r2.json()
    except:
        return []

    markets = detail.get("markets", [])
    odds_map = {o["id"]: o for o in detail.get("odds", [])}
    base = {
        "casa": "Atlantic",
        "evento": normalize_text(ev_name),
        "liga": normalize_text(champs.get(ev.get("champId", ""), "")),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }

    results = []
    for mk in markets:
        if not isinstance(mk, dict):
            continue
        type_id = str(mk.get("typeId", ""))
        mk_name = mk.get("name", "")
        res = detectar(mk_name, casa="Atlantic") or detectar(type_id, casa="Atlantic")
        if not res:
            continue
        mercado_canon, unidad = res

        merged = mk.get("desktopOddIds", mk.get("mobileOddIds", []))
        if not isinstance(merged, list) or len(merged) < 2 or not merged[0] or not merged[1]:
            continue

        all_group = []
        for group in merged:
            if isinstance(group, list):
                for oid in group:
                    odd = odds_map.get(oid)
                    if odd:
                        all_group.append(odd)

        over_list = [o for o in all_group if "mas de" in o.get("name", "").lower() or "m\u00e1s de" in o.get("name", "").lower()]
        under_list = [o for o in all_group if "menos de" in o.get("name", "").lower()]

        if over_list and under_list:
            try:
                o_price = float(over_list[0].get("price", 0))
                u_price = float(under_list[0].get("price", 0))
            except (ValueError, TypeError):
                continue
            if es_cuota_sospechosa(o_price) or es_cuota_sospechosa(u_price):
                continue

            d = {**base, "mercado": mercado_canon, "tipo_mercado": type_id}
            d["cuota"] = o_price; d["seleccion"] = f"M\u00e1s de {unidad}"; results.append(dict(d))
            d["cuota"] = u_price; d["seleccion"] = f"Menos de {unidad}"; results.append(dict(d))
    return results

# Parallel fetch details (5 workers)
all_odds = []
with ThreadPoolExecutor(max_workers=5) as pool:
    futs = {pool.submit(process_event, ev): ev for ev in events}
    for fut in as_completed(futs):
        odds = fut.result()
        all_odds.extend(odds)

print(f"\nTotal odds extracted: {len(all_odds)}")
for o in all_odds[:10]:
    print(f"  {o['casa']} | {o['evento'][:35]:<35} | {o['mercado']:<25} | {o['cuota']}")

if all_odds:
    print(f"\nSending {len(all_odds)} odds to backend...")
    enviar_oportunidades_batch(all_odds)
    print("DONE!")
