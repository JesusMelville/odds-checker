"""Stake scraper — fetches odds via browser (API interception + DOM fallback)."""
from playwright.sync_api import sync_playwright
from utils.utils import enviar_oportunidad, enviar_oportunidades_batch, dom_fallback_habilitado
from config.config import URLS
from core.market_mapping import detectar_key, get_unidad
from core.normalization import normalize_text
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import navigate_with_warmup
from scrapers.base_scraper import BaseScraper
import os, unicodedata, re, json
from datetime import datetime


# Stake API uses exact keys (not substring), keep compact local map
STAKE_KEYS = {
    "total": "Goles - Mas/Menos",
    "total_rounds": "Goles - Mas/Menos",
    "goles": "Goles - Mas/Menos",
    "gol del partido": "Goles - Mas/Menos",
    "total_asian": "Goles Asiatico - Mas/Menos",
    "asian_total": "Goles Asiatico - Mas/Menos",
    "home_total": "Goles - Mas/Menos",
    "local_total": "Goles - Mas/Menos",
    "away_total": "Goles - Mas/Menos",
    "visitor_total": "Goles - Mas/Menos",
    "first_half_total": "Goles 1er Tiempo - Mas/Menos",
    "half_total": "Goles 1er Tiempo - Mas/Menos",
    "1st_half_total": "Goles 1er Tiempo - Mas/Menos",
    "second_half_total": "Goles 2do Tiempo - Mas/Menos",
    "2nd_half_total": "Goles 2do Tiempo - Mas/Menos",
    "tarjetas": "Tarjetas - Mas/Menos",
    "esquina": "Tiros de Esquina - Mas/Menos",
    "corner": "Tiros de Esquina - Mas/Menos",
    "corner_total": "Tiros de Esquina - Mas/Menos",
    "falta": "Faltas - Mas/Menos",
    "tiro al arco": "Tiros al Arco - Mas/Menos",
    "bothscore": "Ambos Equipos Anotan",
    "point_totals": "Puntos - Mas/Menos",
    "handicap": "Handicap",
    "spread": "Handicap",
    "asian_handicap": "Handicap Asiatico",
    "first_half_handicap": "Handicap 1er Tiempo",
    "second_half_handicap": "Handicap 2do Tiempo",
    "asian_handicap_1st_half": "Handicap Asiatico 1er Tiempo",
    "asian_handicap_2nd_half": "Handicap Asiatico 2do Tiempo",
    "asian_total_2nd_half": "Total Asiatico 2do Tiempo",
}


class StakeScraper(BaseScraper):
    CASA = "Stake"

    def __init__(self):
        super().__init__()
        pass

    def _fallback_dom_extract(self, page):
        """Extract match data from rendered DOM text as fallback.
        WARNING: No market context — all odds are labeled as Goles - Mas/Menos.
        """
        import time as _time
        _time.sleep(3)
        try:
            text = page.inner_text('body')
        except:
            return None

        lines = [l.strip() for l in text.split('\n') if l.strip()]
        events = []
        i = 0
        while i < len(lines):
            m = re.match(r'^(.+?)\s+vs\s+(.+)$', lines[i], re.IGNORECASE)
            if m:
                home = m.group(1).strip()
                away = m.group(2).strip()
                if len(home) > 1 and len(away) > 1:
                    ev = {"home": home, "away": away, "main_odds": {}}
                    for j in range(i+1, min(i+8, len(lines))):
                        line = lines[j]
                        if re.match(r'^.+?\s+vs\s+.+$', line, re.IGNORECASE):
                            break
                        odds = re.findall(r'(\d+\.\d+)', line)
                        line_val = re.search(r'(\d+[.,]?\d*)', line)
                        if line_val and len(odds) >= 2:
                            lv = line_val.group(1).replace(',', '.')
                            try:
                                f_lv = float(lv)
                                if f_lv < 0.5 or f_lv > 15:
                                    continue
                                ev["main_odds"]["total"] = ev["main_odds"].get("total", {})
                                ev["main_odds"]["total"][f"over_{lv}"] = {"odd_value": odds[0], "ttl": "_OVR", "name": ""}
                                ev["main_odds"]["total"][f"under_{lv}"] = {"odd_value": odds[1], "ttl": "_UND", "name": ""}
                            except:
                                pass
                    if ev["main_odds"]:
                        events.append(ev)
            i += 1

        if events:
            return {"events": events}
        return None

    def _fetch_via_browser(self):
        """Hybrid: primary API interception, fallback DOM text extraction."""
        p = sync_playwright().__enter__()
        self.playwright = p
        proxy_cfg = get_proxy()
        browser = p.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=["--disable-blink-features=AutomationControlled", "--no-sandbox", "--disable-dev-shm-usage"],
            proxy=proxy_cfg,
        )
        ctx = create_stealth_context(browser)
        page = ctx.new_page()
        page.set_default_timeout(60000)

        events_data = [None]
        all_api_data = []
        def capture_response(resp):
            if resp.status != 200:
                return
            url = resp.url
            try:
                ct = resp.headers.get('content-type', '')
                if 'json' not in ct:
                    return
            except:
                pass
            try:
                j = resp.json()
                if isinstance(j, dict):
                    all_api_data.append(j)
                    evs = j.get("events", [])
                    if evs and isinstance(evs, list) and isinstance(evs[0], dict):
                        if len(evs) > len(events_data[0].get("events", [])) if events_data[0] else True:
                            events_data[0] = j
            except:
                pass

        page.on('response', capture_response)
        navigate_with_warmup(page, "https://stake.pe/deportes/football?tab=upcoming", google_warmup=False)
        try:
            page.wait_for_load_state('networkidle', timeout=30000)
        except:
            pass

        import time as _time
        for _ in range(15):
            if events_data[0] is not None and len(events_data[0].get("events", [])) > 20:
                break
            _time.sleep(1)

        # API success
        if events_data[0] and len(events_data[0].get("events", [])) > 0:
            evs_sample = events_data[0].get("events", [])
            if evs_sample and isinstance(evs_sample[0], dict):
                page.close()
                browser.close()
                return events_data[0]

        # Fallback: try prematch-by-tournaments from captured APIs
        for resp_data in all_api_data:
            evs = resp_data.get("events", [])
            if evs and isinstance(evs, list) and isinstance(evs[0], dict):
                page.close()
                browser.close()
                return resp_data

        # Last resort: DOM text extraction
        if not dom_fallback_habilitado():
            print("  Sin datos por API; fallback DOM desactivado (ALLOW_DOM_FALLBACK=1 para activarlo)")
            page.close()
            browser.close()
            return None
        print("  API interception failed, trying DOM text extraction...")
        dom_data = self._fallback_dom_extract(page)
        page.close()
        browser.close()
        return dom_data

    def ejecutar_scraping(self):
        url = URLS.get("Stake", {}).get("Futbol", "https://stake.pe/deportes/football?tab=upcoming")
        print(f"\nStake Scraper (API directa)")
        print(f"URL: {url}")

        # Fetch events via browser (bypasses Cloudflare)
        print("  Obteniendo eventos via browser...")
        data = self._fetch_via_browser()
        if not data:
            print("  No se pudieron obtener eventos")
            return []

        events = data.get("events", [])
        print(f"  Eventos: {len(events)}")

        total = 0
        batch = []
        processed = set()
        def _norm(s):
            return normalize_text(s)

        for ev in events:
            if not isinstance(ev, dict):
                continue
            teams = ev.get("teams", {})
            if isinstance(teams, dict):
                home = teams.get("home", "").strip()
                away = teams.get("away", "").strip()
            else:
                home = (ev.get("home") or "").strip()
                away = (ev.get("away") or "").strip()
            if not home or not away:
                continue

            nombre = f"{home} vs {away}"
            tournament = ev.get("tournament_name", "") or ev.get("league", "") or ""
            country = ev.get("country_name", "") or ""

            date_start = ev.get("date_start", "")
            if date_start:
                try:
                    dt = datetime.fromisoformat(date_start.replace("Z", "+00:00"))
                    fecha_hora = dt.strftime("%Y-%m-%d %H:%M")
                except:
                    fecha_hora = ""
            else:
                fecha_hora = ""

            base = {
                "evento": nombre, "casa": "Stake",
                "deporte": "Futbol", "liga": f"{country} - {tournament}".strip(" - "),
                "fecha_hora": fecha_hora, "participantes": [home, away],
                "es_pre_live": True, "url_completa": url,
                "timestamp": datetime.now().isoformat(),
            }

            main_odds = ev.get("main_odds", {})
            if not main_odds:
                continue

            # Debug: log all market keys from first event to identify API keys
            if total == 0:
                print(f"  [Stake API keys] {list(main_odds.keys())}")

            for mk in main_odds:
                mkt_data = main_odds.get(mk, {})
                if not mkt_data or not isinstance(mkt_data, dict):
                    continue

                mercado = None
                mercado = STAKE_KEYS.get(mk) or STAKE_KEYS.get(_norm(mk))
                if not mercado:
                    res = detectar_key(mk, casa="Stake")
                    if res: mercado = res[0]
                if not mercado:
                    continue

                unidad = get_unidad(mercado) or "goles"
                is_binary = (mk == "bothscore")

                lines = {}
                for oid, odd_data in mkt_data.items():
                    if not isinstance(odd_data, dict):
                        continue
                    odd_val = odd_data.get("odd_value", 0)
                    if not odd_val:
                        continue
                    odd_val = float(odd_val)
                    if odd_val < 1.01:
                        continue
                    ttl = odd_data.get("ttl", "")
                    name = odd_data.get("name", "")

                    if is_binary:
                        dedup_key = f"{nombre}_{mercado}_{name}_{ttl}"
                        if dedup_key in processed:
                            continue
                        processed.add(dedup_key)
                        label = "SI" if str(name) == "1" else "NO"
                        d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                             "cuota": odd_val, "seleccion": f"{label} - {unidad}".strip() if unidad else label}
                        batch.append(d)
                        total += 1
                        continue

                    # Try to extract line value from additional_value, or from the key name (fallback format: "over_2.5")
                    line = odd_data.get("additional_value_raw", odd_data.get("additional_value", ""))
                    if not line:
                        m_line = re.search(r'(\d+\.?\d*)$', str(oid))
                        if m_line:
                            line = m_line.group(1)
                    if not line:
                        continue
                    try:
                        line_key = float(line)
                    except (ValueError, TypeError):
                        continue
                    if line_key < 0.5 or line_key > 15:
                        continue
                    if line_key not in lines:
                        lines[line_key] = {}
                    ttl_upper = ttl.upper()
                    if "_OVR" in ttl_upper or "_OVER" in ttl_upper or "over" in str(oid).lower():
                        lines[line_key]["over"] = odd_val
                    elif "_UND" in ttl_upper or "_UNDER" in ttl_upper or "under" in str(oid).lower():
                        lines[line_key]["under"] = odd_val

                for line_key in sorted(lines.keys()):
                    pair = lines[line_key]
                    linea_str = f"{line_key:g}"
                    dedup_key = f"{nombre}_{mercado}_{linea_str}"
                    if dedup_key in processed:
                        continue
                    processed.add(dedup_key)

                    for side_key, prefix in [("over", "M\u00e1s de"), ("under", "Menos de")]:
                        odds = pair.get(side_key)
                        if odds is None or odds < 1.01:
                            continue
                        d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                             "cuota": odds,
                             "seleccion": f"{prefix} {linea_str} {unidad}".strip()}
                        batch.append(d)
                        total += 1

        enviar_oportunidades_batch(batch, batch_size=200)
        print(f"Cuotas enviadas: {total}")
        return batch

    def scrape(self):
        """Interfaz BaseScraper: retorna la lista de odds recopilada."""
        return self.ejecutar_scraping()

    def ejecutar_scraping_optimizado(self):
        return self.execute()


if __name__ == "__main__":
    s = StakeScraper()
    odds = s.scrape()
    print(f"Total: {len(odds)}")
