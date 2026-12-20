"""
AltenarScraper refactorizado usando BaseScraper.
Casas: OlimpoBet, DoradoBet, RushBet, Atlantic, Inkabet, Betsson, Meridianbet, Caliente, Coolbet, Tinbet
"""
from scrapers.base_scraper import APIScraper
from utils.utils import enviar_oportunidades_batch
from config.config import URLS
from config.proxy import get_requests_proxies
from core.market_mapping import detectar, get_unidad
from core.normalization import normalize_text
import os, re, requests
from urllib.parse import urlparse
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import List, Dict, Any

_LINE_RE = re.compile(r"(\d+[.,]?\d*)")

TEAM_TYPE_IDS = {
    '19', '20', '69', '70', '91', '92',
    '167', '168', '178', '179',
    '140', '141', '153', '154'
}
API_BASE = "https://sb2frontend-altenar2.biahosted.com/api/widget"
HEADERS = {
    "User-Agent": ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                   "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "es-PE,es;q=0.9",
}

# Whitelist: solo procesamos estos typeId (mercados confiables de Altenar)
ALLOWED_TYPE_IDS = {
    '1',                        # 1X2 / Match Result
    '6', '7',                   # 1X2 1er tiempo, 2do tiempo
    '11',                       # Apuesta sin empate (Draw No Bet)
    '64', '86',                 # Apuesta sin empate 1er y 2do tiempo
    '18', '68', '90',           # Goles full match, 1er tiempo, 2do tiempo
    '19', '20',                 # Goles local, visitante
    '69', '70',                 # Goles 1er tiempo local, visitante
    '91', '92',                 # Goles 2do tiempo local, visitante
    '29',                       # Ambos Equipos Anotan
    '75',                       # 1er Tiempo Ambos Equipos Anotan
    '95',                       # 2do Tiempo Ambos Equipos Anotan
    '166',                      # Total Córners
    '177',                      # 1er Tiempo Total Córners
    '167', '168',               # Córners local, visitante
    '178', '179',               # Córners 1er tiempo local, visitante
    '139',                      # Total Tarjetas
    '152',                      # 1er Tiempo Total Tarjetas
    '140', '141',               # Tarjetas local, visitante
    '153', '154',               # Tarjetas 1er tiempo local, visitante
}
ONE_X_TWO_TYPE_IDS = {'1', '6', '7'}
DNB_TYPE_IDS = {'11', '64', '86'}
BTTS_TYPE_IDS = {'29', '75', '95'}

# typeIds que NO procesamos aunque detectar() los clasifique
BLOCKED_TYPE_IDS = {
    '548', '549', '550', '552', '553',  # Multigoles (confusos para surebets)
}


ALTENAR_TYPEID_MAP = {
    '1': ("1X2", ""),
    '6': ("1X2 1er Tiempo", ""),
    '7': ("1X2 2do Tiempo", ""),
    '11': ("Apuesta Sin Empate", ""),
    '64': ("1er Tiempo - Apuesta Sin Empate", ""),
    '86': ("2do Tiempo - Apuesta Sin Empate", ""),
    '18': ("Goles - Mas/Menos", "goles"),
    '68': ("Goles 1er Tiempo - Mas/Menos", "goles"),
    '90': ("Goles 2do Tiempo - Mas/Menos", "goles"),
    '19': ("Goles Local - Mas/Menos", "goles"),
    '20': ("Goles Visitante - Mas/Menos", "goles"),
    '69': ("Goles 1er Tiempo Local - Mas/Menos", "goles"),
    '70': ("Goles 1er Tiempo Visitante - Mas/Menos", "goles"),
    '91': ("Goles 2do Tiempo Local - Mas/Menos", "goles"),
    '92': ("Goles 2do Tiempo Visitante - Mas/Menos", "goles"),
    '29': ("Ambos Equipos Anotan", ""),
    '75': ("1er Tiempo - Ambos Equipos Anotan", ""),
    '95': ("2do Tiempo - Ambos Equipos Anotan", ""),
    '166': ("Tiros de Esquina - Mas/Menos", "córners"),
    '177': ("Tiros de Esquina 1er Tiempo - Mas/Menos", "córners"),
    '167': ("Tiros de Esquina Local - Mas/Menos", "córners"),
    '168': ("Tiros de Esquina Visitante - Mas/Menos", "córners"),
    '178': ("Tiros de Esquina 1er Tiempo Local - Mas/Menos", "córners"),
    '179': ("Tiros de Esquina 1er Tiempo Visitante - Mas/Menos", "córners"),
    '139': ("Tarjetas - Mas/Menos", "tarjetas"),
    '152': ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas"),
    '140': ("Tarjetas Local - Mas/Menos", "tarjetas"),
    '141': ("Tarjetas Visitante - Mas/Menos", "tarjetas"),
    '153': ("Tarjetas 1er Tiempo Local - Mas/Menos", "tarjetas"),
    '154': ("Tarjetas 1er Tiempo Visitante - Mas/Menos", "tarjetas"),
}


class AltenarScraper(APIScraper):
    CASA = ""  # Override en subclass
    INTEGRATION = ""
    DEFAULT_URL = ""

    def __init__(self):
        super().__init__()
        self.session.headers.update(HEADERS)
        self.session.headers.update(self._origin_headers())
        self.session.max_redirects = 5
        adapter = HTTPAdapter(pool_connections=20, pool_maxsize=20, max_retries=Retry(total=2, backoff_factor=0.5))
        self.session.mount('https://', adapter)
        self.session.mount('http://', adapter)
        proxies = get_requests_proxies()
        if proxies:
            self.session.proxies.update(proxies)

    def _origin_headers(self) -> dict:
        """Origin/Referer de la web de la casa: sin ellos la API de Altenar responde 403 (Cloudflare)."""
        p = urlparse(self.DEFAULT_URL)
        if not p.scheme or not p.netloc:
            return {}
        origin = f"{p.scheme}://{p.netloc}"
        return {"Origin": origin, "Referer": origin + "/"}

    def _norm(self, s: str) -> str:
        return normalize_text(s)

    def _detectar_mercado(self, type_id: str, nombre: str) -> tuple | None:
        if type_id and str(type_id) in ALTENAR_TYPEID_MAP:
            return ALTENAR_TYPEID_MAP[str(type_id)]
        if type_id and type_id not in ALLOWED_TYPE_IDS:
            return None
        res = detectar(nombre, casa=self.CASA)
        if res:
            return res
        return None

    def _extraer_linea(self, name: str) -> str:
        if not name:
            return ""
        m = _LINE_RE.search(name)
        return m.group(1).replace(",", ".") if m else ""

    def _detectar_live(self, ev, now=None):
        if ev.get("inplay"):
            return True
        sd = ev.get("startDate", "")
        if sd:
            try:
                dt = datetime.fromisoformat(sd.replace("Z", "+00:00"))
                if now is None:
                    now = datetime.now(timezone.utc)
                if now >= dt and (now - dt).total_seconds() < 120 * 60:
                    return True
            except Exception:
                pass
        return False

    def _fetch_events_raw(self) -> dict:
        url = f"{API_BASE}/GetEvents?culture=es-ES&timezoneOffset=300&integration={self.INTEGRATION}&sportId=66"
        try:
            r = self.session.get(url, timeout=15)
            if r.status_code == 200:
                return r.json()
            bloqueo = "no-js ie6 oldie" in r.text or "cloudflare" in r.text.lower()
            motivo = "bloqueo de Cloudflare" if bloqueo else "respuesta inesperada"
            print(f"[{self.CASA}] GetEvents HTTP {r.status_code} ({motivo}), "
                  f"integracion={self.INTEGRATION}")
        except Exception as e:
            print(f"[{self.CASA}] Error fetching GetEvents: {e}")
        return {}

    def _fetch_events(self) -> tuple:
        data = self._fetch_events_raw()
        events = data.get("events", [])
        champs = {c["id"]: c["name"] for c in data.get("champs", []) if c.get("id")}
        return events, champs

    def _fetch_event_details(self, event_id: str) -> dict | None:
        url = f"{API_BASE}/GetEventDetails?culture=es-ES&timezoneOffset=300&integration={self.INTEGRATION}&eventId={event_id}"
        try:
            r = self.session.get(url, timeout=10)
            if r.status_code == 200:
                return r.json()
        except Exception:
            pass
        return None

    def _procesar_detalle(self, detail: dict, base_url: str, is_live: bool = False, all_odds_map: dict = None) -> List[Dict]:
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
        if all_odds_map is not None:
            all_odds = all_odds_map
        else:
            odds = detail.get("odds", [])
            all_odds = {o["id"]: o for o in odds if isinstance(o, dict) and o.get("id")}
        seen_lines = set()
        seen_bothscore = False
        seen_1x2 = False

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

            merged = mk.get("desktopOddIds") or mk.get("mobileOddIds")
            if not merged:
                raw_odd_ids = mk.get("oddIds", [])
                if raw_odd_ids:
                    merged = [[oid] for oid in raw_odd_ids]
            if not isinstance(merged, list) or len(merged) < 2 or not merged[0] or not merged[1]:
                if type_id in BTTS_TYPE_IDS or mercado in ("Ambos Equipos Anotan", "1er Tiempo - Ambos Equipos Anotan", "2do Tiempo - Ambos Equipos Anotan"):
                    si_odd = next((all_odds.get(oid) for group in merged for oid in (group if isinstance(group, list) else [group]) if all_odds.get(oid) and ('si' in self._norm(all_odds[oid].get('name', '')) or 'yes' in self._norm(all_odds[oid].get('name', '')) or all_odds[oid].get('typeId') in (74, 182))), None)
                    no_odd = next((all_odds.get(oid) for group in merged for oid in (group if isinstance(group, list) else [group]) if all_odds.get(oid) and ('no' in self._norm(all_odds[oid].get('name', '')) or all_odds[oid].get('typeId') in (76, 183))), None)
                    if not si_odd or not no_odd:
                        if len(merged) >= 2:
                            oid0 = merged[0][0] if isinstance(merged[0], list) and merged[0] else merged[0]
                            oid1 = merged[1][0] if isinstance(merged[1], list) and merged[1] else merged[1]
                            si_odd = all_odds.get(oid0)
                            no_odd = all_odds.get(oid1)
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
                    continue

            if type_id in DNB_TYPE_IDS or mercado in ("Apuesta Sin Empate", "1er Tiempo - Apuesta Sin Empate", "2do Tiempo - Apuesta Sin Empate"):
                if len(merged) < 2 or not merged[0] or not merged[1]:
                    continue
                home_oid = merged[0][0] if isinstance(merged[0], list) and merged[0] else merged[0]
                away_oid = merged[1][0] if isinstance(merged[1], list) and merged[1] else merged[1]
                home_odd = all_odds.get(home_oid)
                away_odd = all_odds.get(away_oid)
                if not home_odd or not away_odd:
                    continue
                try:
                    home_price = float(home_odd.get("price", 0))
                    away_price = float(away_odd.get("price", 0))
                except (ValueError, TypeError):
                    continue
                if not (1.01 <= home_price <= 50.0 and 1.01 <= away_price <= 50.0):
                    continue
                d = {**base, "mercado": mercado, "tipo_mercado": str(type_id)}
                d["cuota"] = home_price; d["seleccion"] = p1; cuotas.append(dict(d))
                d["cuota"] = away_price; d["seleccion"] = p2; cuotas.append(dict(d))
                continue

            if type_id in ONE_X_TWO_TYPE_IDS:
                if seen_1x2:
                    continue
                if len(merged) < 3 or not merged[0] or not merged[1] or not merged[2]:
                    continue
                home_odd_id = merged[0][0] if isinstance(merged[0], list) and merged[0] else None
                draw_odd_id = merged[1][0] if isinstance(merged[1], list) and merged[1] else None
                away_odd_id = merged[2][0] if isinstance(merged[2], list) and merged[2] else None
                if not home_odd_id or not draw_odd_id or not away_odd_id:
                    continue
                home_odd = all_odds.get(home_odd_id)
                draw_odd = all_odds.get(draw_odd_id)
                away_odd = all_odds.get(away_odd_id)
                if not home_odd or not draw_odd or not away_odd:
                    continue
                try:
                    home_price = float(home_odd.get("price", 0))
                    draw_price = float(draw_odd.get("price", 0))
                    away_price = float(away_odd.get("price", 0))
                except (ValueError, TypeError):
                    continue
                if not (1.01 <= home_price <= 50.0 and 1.01 <= draw_price <= 50.0 and 1.01 <= away_price <= 50.0):
                    continue
                mk_name = mk.get("name", "1X2")
                if "1er" in mk_name or "1°" in mk_name:
                    mk_label = "1X2 1er Tiempo"
                elif "2do" in mk_name or "2°" in mk_name:
                    mk_label = "1X2 2do Tiempo"
                else:
                    mk_label = "1X2"
                d = {**base, "mercado": mk_label, "tipo_mercado": str(type_id)}
                d["cuota"] = home_price; d["seleccion"] = p1; cuotas.append(dict(d))
                d = {**base, "mercado": mk_label, "tipo_mercado": str(type_id)}
                d["cuota"] = draw_price; d["seleccion"] = "Empate"; cuotas.append(dict(d))
                d = {**base, "mercado": mk_label, "tipo_mercado": str(type_id)}
                d["cuota"] = away_price; d["seleccion"] = p2; cuotas.append(dict(d))
                seen_1x2 = True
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
                if type_id in ('19', '69', '91', '167', '178', '140', '153'):
                    team_suffix = f" ({p1})" if p1 else " (Local)"
                elif type_id in ('20', '70', '92', '168', '179', '141', '154'):
                    team_suffix = f" ({p2})" if p2 else " (Visitante)"
                else:
                    mk_name = mk.get("name", "")
                    team_found = None
                    teams_sorted = sorted([t for t in (p1, p2) if t], key=lambda x: -len(x))
                    for team in teams_sorted:
                        if team and self._norm(team) in self._norm(mk_name):
                            team_found = team
                            break
                    if team_found:
                        team_suffix = f" ({team_found})"

            under_map = {}
            for u in under_list:
                ul = self._extraer_linea(u.get("name", ""))
                if ul:
                    under_map[ul] = u

            pairs = []
            for o_odd in over_list:
                o_line = self._extraer_linea(o_odd.get("name", ""))
                if not o_line:
                    continue
                try:
                    o_price = float(o_odd.get("price", 0))
                except (ValueError, TypeError):
                    continue
                if not (1.01 <= o_price <= 50.0):
                    continue
                try:
                    line_val = float(o_line)
                except ValueError:
                    continue
                if line_val <= 0:
                    continue

                u_odd = under_map.get(o_line)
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
                sel_suffix = f" {unidad.strip()}" if unidad and unidad.strip() else ""
                sel_team = f" {team_suffix.strip()}" if team_suffix and team_suffix.strip() else ""
                d["cuota"] = o_price; d["seleccion"] = f"Más de {line_str}{sel_suffix}{sel_team}".strip(); cuotas.append(dict(d))
                d["cuota"] = u_price; d["seleccion"] = f"Menos de {line_str}{sel_suffix}{sel_team}".strip(); cuotas.append(dict(d))

        return cuotas

    def scrape_fast(self, sport_id: int = 66) -> List[Dict[str, Any]]:
        """Tier 1: Extrae mercados principales de GetEvents en ~1-2 segundos."""
        url = URLS.get(self.CASA, {}).get("Futbol", self.DEFAULT_URL)
        data = self._fetch_events_raw()
        events = data.get("events", [])
        champs = {c["id"]: c["name"] for c in data.get("champs", []) if c.get("id")}
        all_markets = {m["id"]: m for m in data.get("markets", []) if m.get("id")}
        raw_odds = data.get("odds", [])
        all_odds = {o["id"]: o for o in raw_odds if isinstance(o, dict) and o.get("id")}
        now = datetime.now(timezone.utc)
        todas_cuotas = []

        for ev in events:
            if not isinstance(ev, dict) or not ev.get("name"):
                continue
            mids = ev.get("marketIds", [])
            ev_markets = [all_markets[mid] for mid in mids if mid in all_markets]
            if not ev_markets:
                continue
            detail = {
                "name": ev["name"],
                "startDate": ev.get("startDate"),
                "champ": {"name": champs.get(ev.get("champId"), "")},
                "markets": ev_markets,
            }
            cuotas = self._procesar_detalle(detail, url, is_live=self._detectar_live(ev, now), all_odds_map=all_odds)
            if cuotas:
                todas_cuotas.extend(cuotas)
        return todas_cuotas

    def scrape_deep(self) -> List[Dict[str, Any]]:
        """Tier 2 Híbrido: Extrae TODOS los eventos de GetEvents + Detalles para hasta 600 eventos."""
        url = URLS.get(self.CASA, {}).get("Futbol", self.DEFAULT_URL)
        # 1. Base rápida: todos los eventos disponibles
        fast_odds = self.scrape_fast()
        events, champs = self._fetch_events()
        now = datetime.now(timezone.utc)
        ev_list = [ev for ev in events if isinstance(ev, dict) and ev.get("id")]

        # Limit deep details to top 600 events
        MAX_EVENTS = 600
        if len(ev_list) > MAX_EVENTS:
            ev_list = ev_list[:MAX_EVENTS]

        def fetch_and_process(eid, ev_name, is_live):
            detail = self._fetch_event_details(eid)
            if detail and detail.get("markets"):
                cuotas = self._procesar_detalle(detail, url, is_live=is_live)
                return eid, ev_name, cuotas, None
            return eid, ev_name, [], "sin datos"

        deep_cuotas = []
        with ThreadPoolExecutor(max_workers=30) as pool:
            futs = {pool.submit(fetch_and_process, ev["id"], ev.get("name", ""), self._detectar_live(ev, now)): ev for ev in ev_list}
            for fut in as_completed(futs):
                eid, ev_name, cuotas, err = fut.result()
                if cuotas:
                    deep_cuotas.extend(cuotas)

        # Merge and dedup by (evento, mercado, seleccion)
        seen = set()
        final_odds = []
        for o in deep_cuotas + fast_odds:
            key = (o.get("evento"), o.get("mercado"), o.get("seleccion"))
            if key not in seen:
                seen.add(key)
                final_odds.append(o)

        return final_odds

    def scrape(self) -> List[Dict[str, Any]]:
        mode = os.getenv("SCRAPER_MODE", "deep").lower()
        if mode == "fast":
            return self.scrape_fast()
        return self.scrape_deep()

    def execute(self) -> int:
        odds = self.scrape()
        if odds:
            enviar_oportunidades_batch(odds)
        else:
            print(f"[{self.CASA}] 0 cuotas obtenidas: nada que enviar")
        return len(odds)

    def ejecutar_scraping(self) -> int:
        """Compat con la interfaz de los módulos individuales legacy."""
        return self.execute()


# === Subclasses para cada casa ===

class OlimpoBetScraper(AltenarScraper):
    CASA = "OlimpoBet"
    INTEGRATION = "olimpope"
    DEFAULT_URL = "https://www.olimpo.bet/"


class DoradoBetScraper(AltenarScraper):
    CASA = "DoradoBet"
    INTEGRATION = "doradobet"
    DEFAULT_URL = "https://doradobet.com/"


class RushBetScraper(AltenarScraper):
    CASA = "RushBet"
    INTEGRATION = "rushbetpe"
    DEFAULT_URL = "https://www.rushbet.pe/"


class AtlanticScraper(AltenarScraper):
    CASA = "Atlantic"
    INTEGRATION = "acity"
    DEFAULT_URL = "https://www.casinoatlanticcity.com/"


class InkabetScraper(AltenarScraper):
    CASA = "Inkabet"
    INTEGRATION = "inkabetpe"
    DEFAULT_URL = "https://inkabet.pe/"


class BetssonScraper(AltenarScraper):
    CASA = "Betsson"
    INTEGRATION = "betssonpe"
    DEFAULT_URL = "https://www.betsson.pe/"


class MeridianbetScraper(AltenarScraper):
    CASA = "Meridianbet"
    INTEGRATION = "meridianbetpe"
    DEFAULT_URL = "https://meridianbet.pe/"


class CalienteScraper(AltenarScraper):
    CASA = "Caliente"
    INTEGRATION = "calientepe"
    DEFAULT_URL = "https://sports.caliente.pe/"


class CoolbetScraper(AltenarScraper):
    CASA = "Coolbet"
    INTEGRATION = "coolbetpe"
    DEFAULT_URL = "https://www.coolbet.com/"


class TinbetScraper(AltenarScraper):
    CASA = "Tinbet"
    INTEGRATION = "tinbetpe"
    DEFAULT_URL = "https://tinbet.pe/"


# === Entry points para compatibilidad hacia atrás ===

def main():
    import sys
    casa_map = {
        "olimpo": OlimpoBetScraper,
        "doradobet": DoradoBetScraper,
        "rushbet": RushBetScraper,
        "atlantic": AtlanticScraper,
        "inkabet": InkabetScraper,
        "betsson": BetssonScraper,
        "meridian": MeridianbetScraper,
        "caliente": CalienteScraper,
        "coolbet": CoolbetScraper,
        "tinbet": TinbetScraper,
    }
    if len(sys.argv) < 2:
        print("Uso: python -m scrapers.base_altenar <casa>")
        print(f"Disponibles: {', '.join(casa_map.keys())}")
        sys.exit(1)
    casa = sys.argv[1].lower()
    if casa not in casa_map:
        print(f"Casa desconocida: {casa}")
        sys.exit(1)
    scraper = casa_map[casa]()
    total = scraper.execute()
    print(f"Total: {total}")


if __name__ == "__main__":
    main()