from utils.utils import enviar_oportunidades_batch
from config.config import URLS
from config.proxy import get_requests_proxies
from core.market_mapping import detectar, get_unidad
import re, unicodedata, requests
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor, as_completed

TEAM_TYPE_IDS = {'19', '20', '69', '70', '91', '92'}
API_BASE = "https://sb2frontend-altenar2.biahosted.com/api/widget"
HEADERS = {"User-Agent": "Mozilla/5.0", "Accept": "application/json"}

# Whitelist: solo procesamos estos typeId (mercados confiables de Altenar)
ALLOWED_TYPE_IDS = {
    '18', '68', '90',           # Goles full match, 1er tiempo, 2do tiempo
    '19', '20',                 # Goles local, visitante
    '69', '70',                 # Goles 1er tiempo local, visitante
    '91', '92',                 # Goles 2do tiempo local, visitante
    '29',                       # Ambos Equipos Anotan
    '548', '549', '550',        # Intervalo/Multigoles
    '552', '553',               # Multigoles mitades
}
# typeIds que NO procesamos aunque detectar() los clasifique
BLOCKED_TYPE_IDS = {
    '548', '549', '550', '552', '553',  # Multigoles (confusos para surebets)
}


class AltenarScraper:
    CASA = ""
    INTEGRATION = ""
    DEFAULT_URL = ""

    def __init__(self):
        self.session = requests.Session()
        self.session.headers.update(HEADERS)
        proxies = get_requests_proxies()
        if proxies:
            self.session.proxies.update(proxies)

    def _norm(self, s):
        t = unicodedata.normalize("NFD", s.lower())
        return re.sub(r"[\u0300-\u036f]", "", t)

    def _detectar_mercado(self, type_id, nombre):
        # Whitelist: solo procesar typeIds conocidos
        if type_id and type_id not in ALLOWED_TYPE_IDS:
            return None
        res = detectar(str(type_id), casa=self.CASA)
        if res:
            return res
        res = detectar(nombre, casa=self.CASA)
        if res:
            return res
        return None

    def _extraer_linea(self, name):
        m = re.search(r"(\d+[.,]?\d*)", name.replace(",", "."))
        return m.group(1) if m else ""

    def _fetch_events(self):
        url = f"{API_BASE}/GetEvents?culture=es-ES&timezoneOffset=300&integration={self.INTEGRATION}&sportId=66"
        r = self.session.get(url, timeout=15)
        data = r.json()
        events = data.get("events", [])
        champs = {c["id"]: c["name"] for c in data.get("champs", []) if c.get("id")}
        return events, champs

    def _fetch_event_details(self, event_id):
        url = f"{API_BASE}/GetEventDetails?culture=es-ES&timezoneOffset=300&integration={self.INTEGRATION}&eventId={event_id}"
        try:
            r = self.session.get(url, timeout=15)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return None

    def _procesar_detalle(self, detail, base_url, is_live=False):
        cuotas = []
        ev_name = detail.get("name", "")

        p1 = p2 = liga = ""
        if " vs. " in ev_name or " vs " in ev_name:
            parts = re.split(r"\s+vs\.?\s+", ev_name, maxsplit=1)
            if len(parts) == 2:
                p1, p2 = parts[0].strip(), parts[1].strip()
        if not p1:
            for sep in (" - ", " v ", " x "):
                if sep in ev_name:
                    parts = ev_name.split(sep, 1)
                    p1, p2 = parts[0].strip(), parts[1].strip()
                    break
        if not p1:
            return cuotas

        if isinstance(detail.get("champ"), dict):
            liga = detail["champ"].get("name", "")

        fecha = ""
        if detail.get("startDate"):
            try:
                d = datetime.fromisoformat(detail["startDate"].replace("Z", "+00:00"))
                fecha = d.isoformat()
            except Exception:
                pass

        base = {
            "evento": f"{p1} vs {p2}",
            "casa": self.CASA,
            "deporte": "Futbol",
            "liga": liga,
            "fecha_hora": fecha,
            "participantes": [p1, p2],
            "es_pre_live": not is_live,
            "url_completa": base_url,
            "timestamp": datetime.now().isoformat(),
        }

        mks = detail.get("markets", [])
        odds = detail.get("odds", [])
        all_odds = {o["id"]: o for o in odds}
        seen_lines = set()
        seen_bothscore = False

        for mk in mks:
            if not isinstance(mk, dict):
                continue
            type_id = str(mk.get("typeId", ""))
            if type_id in BLOCKED_TYPE_IDS:
                continue
            res = self._detectar_mercado(type_id, mk.get("name", ""))
            if not res:
                continue
            mercado, unidad = res

            merged = mk.get("desktopOddIds", mk.get("mobileOddIds", []))
            if not isinstance(merged, list) or len(merged) < 2 or not merged[0] or not merged[1]:
                continue

            if mercado == "Ambos Equipos Anotan":
                if seen_bothscore:
                    continue
                seen_bothscore = True
                si_odd = next((all_odds.get(oid) for oid in merged[0] if all_odds.get(oid)), None)
                no_odd = next((all_odds.get(oid) for oid in merged[1] if all_odds.get(oid)), None)
                if not si_odd or not no_odd:
                    continue
                try:
                    si_price = float(si_odd.get("price", 0))
                    no_price = float(no_odd.get("price", 0))
                except (ValueError, TypeError):
                    continue
                if not (1.01 <= si_price <= 50.0 and 1.01 <= no_price <= 50.0):
                    continue

                d = {**base, "mercado": mercado, "tipo_mercado": str(type_id)}
                d["cuota"] = si_price; d["seleccion"] = "Sí"; cuotas.append(dict(d))
                d["cuota"] = no_price; d["seleccion"] = "No"; cuotas.append(dict(d))
                print(f"  {p1[:15]:15s} vs {p2[:15]:15s} {mercado:25s}  Sí:{si_price:.2f} No:{no_price:.2f}")
                continue

            all_group_odds = []
            for group in merged:
                if isinstance(group, list):
                    for oid in group:
                        odd = all_odds.get(oid)
                        if odd:
                            all_group_odds.append(odd)
            if not all_group_odds:
                continue

            def _is_over(odd_name):
                n = odd_name.lower()
                return ('mas de' in n or 'más de' in n or 'over' in n)

            def _is_under(odd_name):
                n = odd_name.lower()
                return ('menos de' in n or 'under' in n)

            over_list = [o for o in all_group_odds if _is_over(o.get("name", ""))]
            under_list = [o for o in all_group_odds if _is_under(o.get("name", ""))]
            if not over_list or not under_list:
                continue

            team_suffix = ""
            if type_id in TEAM_TYPE_IDS:
                mk_name = mk.get("name", "")
                team_found = None
                for team in (p1, p2):
                    if team and self._norm(team) in self._norm(mk_name):
                        team_found = team
                        break
                if team_found:
                    team_suffix = f" ({team_found})"
                elif type_id in ('19', '69', '91'):
                    team_suffix = " (Local)"
                elif type_id in ('20', '70', '92'):
                    team_suffix = " (Visitante)"

            pairs = []
            for o_odd in over_list:
                o_line = self._extraer_linea(o_odd.get("name", ""))
                try:
                    o_price = float(o_odd.get("price", 0))
                except (ValueError, TypeError):
                    continue
                if not o_line or not (1.01 <= o_price <= 50.0):
                    continue
                line_val = float(o_line)
                if line_val <= 0:
                    continue
                u_odd = next((u for u in under_list if self._extraer_linea(u.get("name", "")) == o_line), None)
                if not u_odd:
                    continue
                try:
                    u_price = float(u_odd.get("price", 0))
                except (ValueError, TypeError):
                    continue
                if not (1.01 <= u_price <= 50.0):
                    continue
                if o_price == u_price and o_price >= 10.0:
                    continue
                pairs.append((line_val, o_line, o_price, u_price))

            if not pairs:
                continue

            pairs.sort(key=lambda x: x[0])
            mercado_label = mercado + team_suffix

            for line_val, line_str, o_price, u_price in pairs:
                key = (mercado_label, line_str)
                if key in seen_lines:
                    continue
                seen_lines.add(key)

                d = {**base, "mercado": mercado_label, "tipo_mercado": str(type_id)}
                sel_suffix = f" {unidad}".strip() if unidad else ""
                d["cuota"] = o_price; d["seleccion"] = f"Más de {line_str}{sel_suffix}".strip(); cuotas.append(dict(d))
                d["cuota"] = u_price; d["seleccion"] = f"Menos de {line_str}{sel_suffix}".strip(); cuotas.append(dict(d))
                print(f"  {p1[:15]:15s} vs {p2[:15]:15s} {mercado_label:30s} {line_str:>4s} O:{o_price:.2f} U:{u_price:.2f}")

        return cuotas

    def ejecutar_scraping(self):
        url = URLS.get(self.CASA, {}).get("Futbol", self.DEFAULT_URL)
        print(f"\n{self.CASA} Scraper (Altenar)")
        print(f"URL: {url}")

        events, champs = self._fetch_events()
        print(f"  Eventos: {len(events)}")

        now = datetime.now(timezone.utc)
        todas_cuotas = []
        ev_list = [ev for ev in events if isinstance(ev, dict) and ev.get("id")]
        print(f"  Obteniendo detalles de {len(ev_list)} eventos...")

        def _detectar_live(ev):
            if ev.get("inplay"):
                return True
            sd = ev.get("startDate", "")
            if sd:
                try:
                    dt = datetime.fromisoformat(sd.replace("Z", "+00:00"))
                    if now >= dt and (now - dt).total_seconds() < 120 * 60:
                        return True
                except Exception:
                    pass
            return False

        def fetch_and_process(eid, ev_name, is_live):
            detail = self._fetch_event_details(eid)
            if detail and detail.get("markets"):
                cuotas = self._procesar_detalle(detail, url, is_live=is_live)
                return eid, ev_name, cuotas, None
            return eid, ev_name, [], "sin datos"

        with ThreadPoolExecutor(max_workers=10) as pool:
            futs = {pool.submit(fetch_and_process, ev["id"], ev.get("name", ""), _detectar_live(ev)): ev for ev in ev_list}
            done = 0
            for fut in as_completed(futs):
                done += 1
                eid, ev_name, cuotas, err = fut.result()
                if err:
                    print(f"  [{done}/{len(ev_list)}] {ev_name} -> {err}")
                elif cuotas:
                    print(f"  [{done}/{len(ev_list)}] {ev_name} -> {len(cuotas)} cuotas")
                todas_cuotas.extend(cuotas)

        print(f"\nTotal cuotas generadas: {len(todas_cuotas)}")
        if todas_cuotas:
            enviar_oportunidades_batch(todas_cuotas)
        return len(todas_cuotas)

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()
