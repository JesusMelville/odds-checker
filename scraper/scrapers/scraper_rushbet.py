"""RushBet scraper — fetches odds via Kambi REST API directly (no Playwright)."""
from utils.utils import enviar_oportunidad, enviar_oportunidades_batch
from config.config import URLS
from core.market_mapping import detectar, get_unidad
from core.normalization import normalize_text
import os, re, requests, sys, concurrent.futures, unicodedata
from datetime import datetime

EN_TO_ES_TEAM = {
    "belgium": "B\u00e9lgica", "switzerland": "Suiza", "algeria": "Argelia",
    "egypt": "Egipto", "cape verde": "Cabo Verde", "ivory coast": "Costa de Marfil",
    "england": "Inglaterra", "germany": "Alemania", "france": "Francia",
    "italy": "Italia", "netherlands": "Pa\u00edses Bajos", "portugal": "Portugal",
    "russia": "Rusia", "turkey": "Turqu\u00eda", "morocco": "Marruecos",
    "tunisia": "T\u00fanez", "cameroon": "Camer\u00fan", "nigeria": "Nigeria",
    "brazil": "Brasil", "uruguay": "Uruguay", "paraguay": "Paraguay",
    "peru": "Per\u00fa", "chile": "Chile", "mexico": "M\u00e9xico",
    "japan": "Jap\u00f3n", "saudi arabia": "Arabia Saudita",
    "south korea": "Corea del Sur",
    "spain": "Espa\u00f1a", "colombia": "Colombia", "ecuador": "Ecuador",
    "bolivia": "Bolivia", "venezuela": "Venezuela", "paraguay": "Paraguay",
    "croatia": "Croacia", "serbia": "Serbia", "poland": "Polonia",
    "czech republic": "Chequia", "denmark": "Dinamarca", "sweden": "Suecia",
    "norway": "Noruega", "finland": "Finlandia", "ireland": "Irlanda",
    "scotland": "Escocia", "wales": "Gales", "austria": "Austria",
    "ukraine": "Ucrania", "romania": "Rumania", "hungary": "Hungr\u00eda",
    "greece": "Grecia", "australia": "Australia", "usa": "Estados Unidos",
    "united states": "Estados Unidos", "canada": "Canad\u00e1",
    "china": "China", "india": "India", "senegal": "Senegal",
    "cameroun": "Camer\u00fan", "ghana": "Ghana", "ivory coast": "Costa de Marfil",
    "united kingdom": "Inglaterra",
}

def _norm_line(val) -> str:
    try:
        fv = float(val)
        r = round(fv, 2)
        if r == int(r):
            return str(int(r))
        return f"{r}".rstrip("0").rstrip(".")
    except (ValueError, TypeError):
        return str(val).replace(",", ".")

def _parse_kambi_number(val, default=0):
    try:
        f = float(val)
        if abs(f) >= 1000:
            return f / 1000
        return f
    except (ValueError, TypeError):
        return default

LIST_VIEW_URL = "https://us.offering-api.kambicdn.com/offering/v2018/rsipe/listView.json?channel_id=1&client_id=200&lang=es_PE&market=PE"
BETOFFER_URL = "https://us.offering-api.kambicdn.com/offering/v2018/rsipe/betoffer/event/{}.json?channel_id=1&client_id=200&includeParticipants=true&lang=es_PE&market=PE"
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "application/json", "Referer": "https://www.rushbet.pe/"}


def _detectar_mercado(s):
    """Uses central MarketMapper."""
    res = detectar(s, casa="RushBet")
    return res[0] if res else None


def _extract_line(outcomes, crit):
    for o in outcomes:
        ol = o.get("line")
        if ol is not None and str(ol).strip():
            try:
                val = float(ol)
                val = val / 1000
                return _norm_line(val)
            except (ValueError, TypeError):
                return _norm_line(ol)
    for o in outcomes:
        lbl = o.get("label", "")
        if lbl:
            m = re.search(r"(\d+[.,]?\d*)", str(lbl).replace(",", "."))
            if m:
                return _norm_line(m.group(1))
    m = re.search(r"(\d+[.,]?\d*)", crit.replace(",", "."))
    return m.group(1) if m else ""


def get_str(obj, *keys):
    for k in keys:
        v = obj.get(k, "")
        if isinstance(v, dict):
            for sub in ("englishLabel", "englishName", "label", "name"):
                if sub in v and v[sub]:
                    return str(v[sub])
            return str(v)
        elif isinstance(v, str) and v:
            return v
    return ""


class RushBetScraper:
    def __init__(self):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)

    def ejecutar_scraping(self):
        url = URLS.get("RushBet", {}).get("Futbol", "https://www.rushbet.pe/?page=sportsbook#filter/football//upcoming")
        print(f"\nRushBet Scraper (API directa Kambi)")
        print(f"URL: {url}")

        # 1. Fetch event list
        try:
            r = self.session.get(LIST_VIEW_URL, timeout=30)
            if r.status_code != 200:
                print(f"  Error listView: HTTP {r.status_code}")
                return 0
            data = r.json()
        except Exception as e:
            print(f"  Error fetching listView: {e}")
            return 0

        events = data.get("events", [])
        if not events:
            print("  No events found")
            return 0

        # Build event map (only real football, filter out eSports)
        from datetime import timezone
        now_utc = datetime.now(timezone.utc).timestamp()
        events_map = {}
        for ev_wrapper in events:
            ev = ev_wrapper.get("event", ev_wrapper)
            if ev.get("sport") != "FOOTBALL":
                continue
            eid = str(ev.get("id", ""))
            home = ev.get("homeName", ev.get("participant1", "")) or ""
            away = ev.get("awayName", ev.get("participant2", "")) or ""
            if not eid or not home or not away:
                continue
            # Filter out eSports (have nickname patterns like "Team (username)")
            if re.search(r'\([^)]+\)', home) or re.search(r'\([^)]+\)', away):
                continue
            is_live = (
                ev.get("state") == "STARTED" or
                ev.get("openForLiveBetting") is True or
                ev.get("live", False)
            )
            start_str = ev.get("start")
            if start_str and not is_live:
                try:
                    if isinstance(start_str, (int, float)):
                        start_ts = start_str / 1000 if start_str > 1e11 else start_str
                        if start_ts <= now_utc:
                            is_live = True
                    elif isinstance(start_str, str):
                        dt = datetime.fromisoformat(start_str.replace("Z", "+00:00"))
                        if dt.timestamp() <= now_utc:
                            is_live = True
                except Exception:
                    pass
            events_map[eid] = {
                "nombre": f"{home} vs {away}",
                "equipo1": home,
                "equipo2": away,
                "liga": ev.get("group", ""),
                "live": is_live,
            }

        print(f"  Eventos encontrados (reales): {len(events_map)}")
        event_ids = list(events_map.keys())[:250]

        mode = os.getenv("SCRAPER_MODE", "deep").lower()
        api_data = []

        if mode == "fast":
            print("  [FAST MODE] Extrayendo mercados principales de listView...")
            for ev_wrapper in events:
                ev = ev_wrapper.get("event", ev_wrapper)
                eid = str(ev.get("id", ""))
                bos = ev_wrapper.get("betOffers", [])
                if eid in events_map and bos:
                    api_data.append({"betOffers": bos, "_eventId": eid})
        else:
            print("  [DEEP MODE] Descargando todas las estadísticas de submercados...")
            # 2. Fetch betoffers for events in parallel
            with concurrent.futures.ThreadPoolExecutor(max_workers=15) as exec:
                futs = {exec.submit(self.session.get, BETOFFER_URL.format(eid), timeout=30): eid for eid in event_ids}
                for fut in concurrent.futures.as_completed(futs):
                    eid = futs[fut]
                    try:
                        r = fut.result()
                        if r.status_code == 200:
                            bo_data = r.json()
                            if bo_data and bo_data.get("betOffers"):
                                bo_data["_eventId"] = eid
                                api_data.append(bo_data)
                    except Exception as e:
                        print(f"  [WARN] RushBet betoffer fetch error event {eid}: {e}")

        if not api_data:
            print("  No betoffers fetched")
            return 0

        print(f"  Eventos con betoffers: {len(api_data)}")

        # 3. Process betoffers
        total_odds = self._procesar_betoffers(api_data, events_map)
        print(f"Cuotas enviadas: {total_odds}")
        return total_odds

    def _procesar_betoffers(self, api_data, events_map):
        total = 0
        batch = []
        processed = set()
        url = URLS.get("RushBet", {}).get("Futbol", "https://www.rushbet.pe/?page=sportsbook#filter/football//upcoming")

        all_bo = []
        for data in api_data:
            eid = data.get("_eventId", "")
            ev_info = events_map.get(eid, {})
            if not ev_info.get("nombre"):
                continue
            for bo in data.get("betOffers", []):
                if isinstance(bo, dict):
                    bo["_eventId"] = eid
                    bo["_evInfo"] = ev_info
                    all_bo.append(bo)

        def _sort_key(bo):
            outcomes = bo.get("outcomes", [])
            crit = get_str(bo, "criterion", "englishLabel", "label")
            line = _extract_line(outcomes, crit)
            try:
                return (bo.get("_eventId", ""), float(line))
            except (ValueError, TypeError):
                return (bo.get("_eventId", ""), 999.0)

        all_bo.sort(key=_sort_key)

        for bo in all_bo:
            eid = bo.get("_eventId", "")
            ev_info = bo.get("_evInfo", {})

            bo_type = get_str(bo, "betOfferType", "englishName", "name")
            outcomes = bo.get("outcomes", [])
            crit = get_str(bo, "criterion", "englishLabel", "label")
            crit_lower = crit.lower()

            # Non-1X2 criteria words that indicate half-time, props, corners, cards, etc.
            is_non_full_match = any(w in crit_lower for w in (
                "1.ª parte", "2.ª parte", "1ª mitad", "2ª mitad", "1ra mitad", "2da mitad",
                "1er tiempo", "2do tiempo", "primer tiempo", "segundo tiempo", "descanso",
                "1st half", "2nd half", "half time", "halftime",
                "corner", "tiro", "esquina", "tarjeta", "card", "foul", "falta",
                "sin empate", "draw no bet", "doble", "double", "handicap",
                "primer gol", "ultimo gol", "first goal", "marcador", "correcto", "correct score"
            ))

            is_1x2 = not is_non_full_match and (
                bo_type.lower() in ("1x2", "match result") or
                crit_lower in ("resultado final", "match", "full time", "tiempo reglamentario", "resultado del partido", "partido", "ganador del partido", "1x2") or
                ("match" in bo_type.lower() and "handicap" not in bo_type.lower() and "double" not in bo_type.lower())
            )
            if is_1x2 and len(outcomes) == 3:
                has_lines = any(o.get("line") is not None for o in outcomes)
                if not has_lines:
                    base = {
                        "evento": ev_info["nombre"], "casa": "RushBet",
                        "deporte": "Futbol", "liga": ev_info.get("liga", ""),
                        "fecha_hora": "", "participantes": [ev_info["equipo1"], ev_info["equipo2"]],
                        "es_pre_live": not ev_info.get("live", False), "url_completa": url,
                        "timestamp": datetime.now().isoformat(),
                    }
                    sel_map = {}
                    for o in outcomes:
                        lbl = o.get("label", "")
                        if not lbl:
                            lbl = get_str(o, "type", "label")
                        raw_odds = _parse_kambi_number(o.get("odds", 0), 0)
                        if raw_odds < 1.01:
                            continue
                        if lbl in ("1", "Home", "LOCAL", "OT_ONE"):
                            sel_map["LOCAL"] = {"cuota": raw_odds, "seleccion": ev_info["equipo1"]}
                        elif lbl in ("X", "Draw", "EMPATE", "OT_CROSS"):
                            sel_map["EMPATE"] = {"cuota": raw_odds, "seleccion": "Empate"}
                        elif lbl in ("2", "Away", "VISITANTE", "OT_TWO"):
                            sel_map["VISITANTE"] = {"cuota": raw_odds, "seleccion": ev_info["equipo2"]}
                    if not sel_map:
                        valid_outcomes = [o for o in outcomes if _parse_kambi_number(o.get("odds", 0), 0) >= 1.01]
                        if len(valid_outcomes) >= 3:
                            sel_map["LOCAL"] = {"cuota": _parse_kambi_number(valid_outcomes[0].get("odds", 0), 0), "seleccion": ev_info["equipo1"]}
                            sel_map["EMPATE"] = {"cuota": _parse_kambi_number(valid_outcomes[1].get("odds", 0), 0), "seleccion": "Empate"}
                            sel_map["VISITANTE"] = {"cuota": _parse_kambi_number(valid_outcomes[2].get("odds", 0), 0), "seleccion": ev_info["equipo2"]}
                    for key, info in sel_map.items():
                        if info["cuota"] >= 1.01:
                            d = {**base, "mercado": "1X2", "tipo_mercado": "1X2",
                                 "cuota": info["cuota"], "seleccion": info["seleccion"]}
                            print(f"  {ev_info['nombre'][:40]:40s} {'1X2':30s} {info['seleccion'][:20]:20s} {info['cuota']:.2f}")
                            batch.append(d); total += 1
                    continue

            crit = get_str(bo, "criterion", "englishLabel", "label")
            mercado = _detectar_mercado(crit)
            if not mercado:
                continue

            crit_norm = normalize_text(crit)
            team_suffix = ""
            for team_key in ("equipo1", "equipo2"):
                team = ev_info.get(team_key, "")
                if not team:
                    continue
                team_norm = normalize_text(team)
                # Full match: "Legia Varsovia" in "total goals by legia varsovia"
                if team_norm in crit_norm:
                    team_suffix = f" ({team})"
                    break
                # Word match: "Legia" in "total goals by legia" (API may abbreviate)
                team_words = [w for w in team_norm.split() if len(w) > 3]
                if team_words and any(w in crit_norm for w in team_words):
                    # Confirm: criterion must contain "by" indicator to be team-specific
                    if re.search(r'\bby\b', crit_norm):
                        team_suffix = f" ({team})"
                        break
            if not team_suffix:
                for team_key in ("equipo1", "equipo2"):
                    team = ev_info.get(team_key, "")
                    if not team: continue
                    for eng_name, esp_name in EN_TO_ES_TEAM.items():
                        if normalize_text(esp_name) == normalize_text(team) and normalize_text(eng_name) in crit_norm:
                            team_suffix = f" ({team})"
                            break
                    if team_suffix: break
            if team_suffix:
                mercado += team_suffix

            unidad = get_unidad(mercado) or get_unidad(mercado.split(" (")[0]) or ""
            sel_unidad = f"{unidad}{team_suffix}" if team_suffix else unidad

            base = {
                "evento": ev_info["nombre"], "casa": "RushBet",
                "deporte": "Futbol", "liga": ev_info.get("liga", ""),
                "fecha_hora": "", "participantes": [ev_info["equipo1"], ev_info["equipo2"]],
                "es_pre_live": not ev_info.get("live", False), "url_completa": url,
                "timestamp": datetime.now().isoformat(),
            }

            # Group outcomes by line value
            from collections import defaultdict
            line_groups = defaultdict(list)
            for o in outcomes:
                ol = o.get("line")
                if ol is None or not str(ol).strip():
                    continue
                try:
                    raw = float(ol)
                    raw = raw / 1000
                    line_key = _norm_line(raw)
                except (ValueError, TypeError) as e:
                    print(f"  [WARN] RushBet invalid line {ol}: {e}")
                    continue
                line_groups[line_key].append(o)

            for line_val, group in line_groups.items():
                try:
                    if float(line_val) <= 0:
                        continue
                except ValueError:
                    continue

                over = under = None
                for o in group:
                    t = get_str(o, "type", "label")
                    if "OVER" in t.upper():
                        over = o
                    elif "UNDER" in t.upper():
                        under = o

                if over is None or under is None:
                    print(f"  [WARN] RushBet no over/under pair for {ev_info['nombre']} {mercado} line {line_val}")
                    continue

                try:
                    over_raw = over.get("odds", 0)
                    under_raw = under.get("odds", 0)
                    over_odds = _parse_kambi_number(over_raw, 0)
                    under_odds = _parse_kambi_number(under_raw, 0)
                except (ValueError, TypeError) as e:
                    print(f"  [WARN] RushBet error parsing odds for {ev_info['nombre']} {mercado} line {line_val}: {e}")
                    continue

                key = f"{eid}_{mercado}_{line_val}"
                if key in processed:
                    continue
                processed.add(key)

                sel_over = f"M\u00e1s de {line_val} {sel_unidad}".strip()
                sel_under = f"Menos de {line_val} {sel_unidad}".strip()

                if line_val not in sel_over or line_val not in sel_under:
                    print(f"  [WARN] RushBet line mismatch: '{line_val}' not in '{sel_over}' / '{sel_under}'")
                    continue

                if over_odds >= 1.01:
                    d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                         "cuota": over_odds, "seleccion": sel_over}
                    print(f"  {ev_info['nombre'][:40]:40s} {mercado:30s} {sel_over[:20]:20s} {over_odds:.2f}")
                    batch.append(d); total += 1
                if under_odds >= 1.01:
                    d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                         "cuota": under_odds, "seleccion": sel_under}
                    print(f"  {ev_info['nombre'][:40]:40s} {mercado:30s} {sel_under[:20]:20s} {under_odds:.2f}")
                    batch.append(d); total += 1

        if batch: enviar_oportunidades_batch(batch)
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = RushBetScraper()
    s.ejecutar_scraping()
