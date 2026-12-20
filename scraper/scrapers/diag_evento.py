"""Diagnostico de un evento: compara la cuota de GetEvents (lista, ruta rapida)
con la de GetEventDetails (detalle, ruta profunda) y muestra lo que el scraper enviaria.

Copiar a  scraper/scrapers/diag_evento.py  y ejecutar, por ejemplo:

    docker exec odds-scraper python -m scrapers.diag_evento acity Ayr
    docker exec odds-scraper python -m scrapers.diag_evento doradobet Ayr

No envia nada al backend. Hace 2 peticiones (lista + detalle de 1-2 eventos).
"""
import sys

from scrapers.scraper_atlantic import AtlanticScraper
from scrapers.scraper_doradobet import DoradoBetScraper

CLASES = {"acity": AtlanticScraper, "doradobet": DoradoBetScraper}
TIPOS_GOLES = {"18", "19", "20"}


def odds_de_mercado(mk, odds_map):
    ids = []
    for grupo in (mk.get("desktopOddIds") or mk.get("mobileOddIds") or []):
        ids.extend(grupo if isinstance(grupo, list) else [grupo])
    if not ids:
        ids = mk.get("oddIds", [])
    return [odds_map[i] for i in ids if i in odds_map]


def resumen_mercados(mercados, odds_map):
    """{odd_id: (typeId, nombre_mercado, nombre_cuota, precio, estado)}"""
    out = {}
    for mk in mercados:
        if str(mk.get("typeId")) not in TIPOS_GOLES:
            continue
        for o in odds_de_mercado(mk, odds_map):
            out[o["id"]] = (str(mk.get("typeId")), mk.get("name"), o.get("name"),
                            o.get("price"), o.get("oddStatus"))
    return out


def cuotas_enviadas(s, detail, url, odds_map):
    cuotas = s._procesar_detalle(detail, url, all_odds_map=odds_map)
    return [(c["mercado"], c["seleccion"], c["cuota"]) for c in cuotas
            if "Mas/Menos" in c["mercado"] or "Más/Menos" in c["mercado"]]


def main(integ, termino):
    s = CLASES[integ]()
    data = s._fetch_events_raw()
    eventos = [e for e in data.get("events", []) if termino.lower() in str(e.get("name", "")).lower()]
    print(f"[{s.CASA}] {len(data.get('events', []))} eventos en la lista; coinciden con '{termino}': {len(eventos)}")
    lista_odds = {o["id"]: o for o in data.get("odds", []) if isinstance(o, dict) and o.get("id")}
    lista_mk = {m["id"]: m for m in data.get("markets", []) if m.get("id")}

    for ev in eventos[:2]:
        print("\n=== EVENTO:", ev.get("name"), "| id", ev.get("id"), "| inplay:", ev.get("inplay"))
        mercados_lista = [lista_mk[m] for m in ev.get("marketIds", []) if m in lista_mk]
        det = s._fetch_event_details(ev["id"]) or {}
        det_odds = {o["id"]: o for o in det.get("odds", []) if isinstance(o, dict) and o.get("id")}
        a = resumen_mercados(mercados_lista, lista_odds)
        b = resumen_mercados(det.get("markets", []), det_odds)

        print(f"Cuotas de goles: lista={len(a)} detalle={len(b)}")
        for oid in sorted(set(a) | set(b), key=lambda x: str(x)):
            la, lb = a.get(oid), b.get(oid)
            ref = la or lb
            pa = la[3] if la else "-"
            pb = lb[3] if lb else "-"
            marca = "  <-- DIFERENTE" if la and lb and la[3] != lb[3] else ""
            print(f"  tipo {ref[0]:>3} | {str(ref[1])[:28]:28s} | {str(ref[2])[:26]:26s} | lista={pa} detalle={pb} | estado={ref[4]}{marca}")

        base_detail = {"name": ev["name"], "startDate": ev.get("startDate"),
                       "champ": {"name": ""}, "markets": mercados_lista}
        print("\nLo que enviaria la ruta RAPIDA (lista):")
        for c in cuotas_enviadas(s, base_detail, s.DEFAULT_URL, lista_odds):
            print("  ", c)
        if det.get("markets"):
            print("Lo que enviaria la ruta PROFUNDA (detalle):")
            det2 = dict(det, name=det.get("name") or ev["name"])
            for c in cuotas_enviadas(s, det2, s.DEFAULT_URL, det_odds):
                print("  ", c)


if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in CLASES:
        print("Uso: python -m scrapers.diag_evento <acity|doradobet> <texto del evento>")
        raise SystemExit(2)
    main(sys.argv[1], " ".join(sys.argv[2:]))
