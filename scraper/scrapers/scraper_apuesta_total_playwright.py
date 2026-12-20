import re, requests, time, os
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

from utils.utils import enviar_oportunidad, enviar_oportunidades_batch
from utils.session_manager import save_cookies, load_cookies, has_saved_cookies, get_cookie_age
from config.config import URLS
from core.market_mapping import detectar, get_unidad
from core.normalization import normalize_text
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import random_delay, navigate_with_warmup, human_type, human_click
from scrapers.base_scraper import BaseScraper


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
}



MARKET_TYPE_CONFIG = {
    "OU0":    {"mercado": "Goles Asiatico - Mas/Menos",           "main_line": 2.5},
    "OU1":    {"mercado": "Goles 1er Tiempo Asiatico - Mas/Menos","main_line": 1.25},
    "OU200":  {"mercado": "Goles - Mas/Menos",                   "main_line": 2.5},
    "OU201":  {"mercado": "Goles 1er Tiempo - Mas/Menos",       "main_line": 1.5},
    "OU249":  {"mercado": "Goles - Mas/Menos",                   "main_line": 2.5},
    "OU39":   {"mercado": "Goles - Mas/Menos",                   "main_line": 2.5},
    "OU6001": {"mercado": "Goles - Mas/Menos",                   "main_line": 2.5},
    "OU1697": {"mercado": "Goles - Mas/Menos",                   "main_line": 2.5},
    "OU7":    {"mercado": "Goles - Mas/Menos",                   "main_line": 2.5, "team_specific": True},
    "OU257":  {"mercado": "Goles 1er Tiempo - Mas/Menos",       "main_line": 1.5, "team_specific": True},
    "OU615":  {"mercado": "Tiros de Esquina - Mas/Menos",       "main_line": 9.5},
    "OU619":  {"mercado": "Tiros de Esquina Asiatico - Mas/Menos", "main_line": 9.5},
    "OU616":  {"mercado": "Tiros de Esquina - Mas/Menos",       "main_line": 9.5},
    "OU620":  {"mercado": "Tiros de Esquina Asiatico - Mas/Menos", "main_line": 9.5},
    # Tarjetas (Cards)
    "OU630":  {"mercado": "Tarjetas - Mas/Menos",                "main_line": 4.5},
    "OU631":  {"mercado": "Tarjetas - Mas/Menos",                "main_line": 4.5},
    "OU632":  {"mercado": "Tarjetas - Mas/Menos",                "main_line": 4.5, "team_specific": True},
    "OU633":  {"mercado": "Tarjetas - Mas/Menos",                "main_line": 4.5, "team_specific": True},
    # Tiros al Arco (Shots on Target)
    "OU640":  {"mercado": "Tiros al Arco - Mas/Menos",           "main_line": 9.5},
    "OU641":  {"mercado": "Tiros al Arco - Mas/Menos",           "main_line": 9.5},
    "OU642":  {"mercado": "Tiros al Arco - Mas/Menos",           "main_line": 9.5, "team_specific": True},
    "OU643":  {"mercado": "Tiros al Arco - Mas/Menos",           "main_line": 9.5, "team_specific": True},
    # Faltas (Fouls)
    "OU650":  {"mercado": "Faltas - Mas/Menos",                  "main_line": 20.5},
    "OU651":  {"mercado": "Faltas - Mas/Menos",                  "main_line": 20.5},
    "OU652":  {"mercado": "Faltas - Mas/Menos",                  "main_line": 20.5, "team_specific": True},
    "OU653":  {"mercado": "Faltas - Mas/Menos",                  "main_line": 20.5, "team_specific": True},
}


class ApuestaTotalPlaywrightScraper(BaseScraper):
    CASA = "Apuesta Total"
    KAMBI_BASE = "https://prod20392.kmianko.com"
    KAMBI_PAGE = KAMBI_BASE + "/es-pe/spbkv3/sports/1/daily?operatorToken=logout"
    KAMBI_PAGE_AUTH = KAMBI_BASE + "/es-pe/spbkv3/sports/1/daily"
    OU_MARKET_TYPES = list(MARKET_TYPE_CONFIG.keys()) + ["MW3W"]
    BATCH_SIZE = 80
    COOKIE_MAX_AGE_HOURS = 12

    def __init__(self):
        super().__init__()
        self._cookies = {}
        self._logged_in = False

    def _init_browser_and_get_cookies(self):
        """Playwright session: carga cookies guardadas o va ANON. Login manual via at_login_manual.py.
        Returns (snapshot_data, page, ctx, browser) — caller must close browser when done."""
        p = sync_playwright().__enter__()
        self.playwright = p
        proxy_cfg = get_proxy()
        browser = p.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=["--disable-blink-features=AutomationControlled", "--no-sandbox",
                  "--disable-dev-shm-usage", "--disable-gpu", "--disable-software-rasterizer"],
            proxy=proxy_cfg,
        )
        ctx = create_stealth_context(browser)

        # Intentar cargar cookies guardadas
        cookies_loaded = False
        if has_saved_cookies("Apuesta Total"):
            age = get_cookie_age("Apuesta Total")
            cookies_loaded = load_cookies(ctx, "Apuesta Total")
            if cookies_loaded:
                if age >= 0:
                    print(f"  [AT Session] Cookies cargadas del disco (edad: {age:.1f}h)")
                else:
                    print(f"  [AT Session] Cookies cargadas del disco")

        if not cookies_loaded:
            print("  [AT Session] Sin cookies validas. Ejecuta: python scraper/at_login_manual.py")
            print("  [AT Session] Continuando en modo ANON...")

        page = ctx.new_page()
        page.set_default_timeout(60000)

        snapshot_data = None
        def capture_snapshot(response):
            nonlocal snapshot_data
            if response.status == 200 and "api/pulse/snapshot/events" in response.url and snapshot_data is None:
                try:
                    data = response.json()
                    if isinstance(data, list) and len(data) > 100:
                        snapshot_data = data
                except Exception:
                    pass

        page.on("response", capture_snapshot)

        # Navigate to main site to establish session
        try:
            page.goto("https://www.apuestatotal.com", wait_until="domcontentloaded", timeout=20000)
        except Exception:
            pass

        random_delay(2.0, 3.0)

        # Verificar si las cookies siguen validas
        if cookies_loaded:
            try:
                page_content = page.content().lower()
                if "iniciar sesion" in page_content or "login" in page_content[:500]:
                    print("  [AT Session] Cookies expiradas. Ejecuta: python scraper/at_login_manual.py")
                    cookies_loaded = False
                    self._logged_in = False
                else:
                    print("  [AT Session] Sesion activa confirmada")
                    self._logged_in = True
            except Exception:
                pass

        # Seleccionar URL de Kambi segun estado de sesion
        kambi_url = self.KAMBI_PAGE_AUTH if self._logged_in else self.KAMBI_PAGE
        print(f"  [AT Session] Kambi URL: {'AUTH' if self._logged_in else 'ANON'}")

        # Navigate to Kambi page for snapshot
        navigate_with_warmup(page, kambi_url, google_warmup=False)

        try:
            page.wait_for_load_state('networkidle', timeout=15000)
        except Exception:
            pass

        # Guardar cookies despues de la sesion
        if self._logged_in:
            save_cookies(ctx, "Apuesta Total")

        # Extract cookies
        cookies = ctx.cookies()
        self._cookies = {c['name']: c['value'] for c in cookies}

        # Keep browser open for market fetch via page.evaluate(fetch())
        return snapshot_data, page, ctx, browser

    def _fetch_markets_via_browser(self, page, event_ids):
        """Fetch market data using page.evaluate(fetch()) from within the browser context.
        This bypasses Cloudflare by making the request from the browser itself."""
        all_markets = []
        market_types_str = "|".join(self.OU_MARKET_TYPES)

        for i in range(0, len(event_ids), self.BATCH_SIZE):
            batch = event_ids[i:i + self.BATCH_SIZE]
            ids_str = "|".join(batch)
            url = f"{self.KAMBI_BASE}/api/eventlist/eu/markets/all?markets={ids_str}:{market_types_str}"

            for attempt in range(3):
                try:
                    result = page.evaluate("""async (url) => {
                        try {
                            const resp = await fetch(url, {
                                credentials: 'include',
                                headers: {
                                    'Accept': 'application/json, text/plain, */*'
                                }
                            });
                            if (!resp.ok) {
                                return { error: 'HTTP ' + resp.status, text: await resp.text().then(t => t.substring(0, 300)) };
                            }
                            return { data: await resp.json() };
                        } catch (e) {
                            return { error: e.message };
                        }
                    }""", url)

                    if 'error' in result:
                        print(f"  [AT WARN] Batch {i//self.BATCH_SIZE + 1} intento {attempt+1}: {result['error']}")
                        if result.get('text'):
                            print(f"    Detalle: {result['text'][:200]}")
                    else:
                        data = result.get('data')
                        if isinstance(data, list):
                            all_markets.extend(data)
                        else:
                            print(f"  [AT WARN] Batch {i//self.BATCH_SIZE + 1}: Expected list, got {type(data).__name__}")
                        break
                except Exception as e:
                    print(f"  [AT ERROR] Batch {i//self.BATCH_SIZE + 1} intento {attempt+1}: {e}")

                if attempt < 2:
                    time.sleep(2 ** attempt)

            if (i // self.BATCH_SIZE) % 5 == 0:
                print(f"  Procesados {min(i + self.BATCH_SIZE, len(event_ids))}/{len(event_ids)} eventos")

        if not all_markets:
            print(f"  [AT WARN] API Kambi devolvió 0 mercados para {len(event_ids)} eventos.")
        return all_markets

    def _normalize(self, s):
        return normalize_text(s)

    def _extract_team_name(self, market_name):
        m = re.match(r'^([^:]+):', market_name)
        if m:
            return m.group(1).strip()
        return ""

    def _detectar_mercado(self, market_name, market_type_id):
        n = self._normalize(market_name)
        mtid = market_type_id.upper() if market_type_id else ""

        if mtid in MARKET_TYPE_CONFIG:
            cfg = MARKET_TYPE_CONFIG[mtid]
            base = cfg["mercado"]
            if cfg.get("team_specific"):
                team = self._extract_team_name(market_name)
                if team:
                    return f"{base} ({team})"
            return base

        res = detectar(market_name, casa="Apuesta Total")
        if res: return res[0]
        return None

    def _process_market(self, market, ev_info, base, processed):
        """Process a single market and return list of odds dicts (no sending)."""
        mtype = market.get("MarketType", {})
        mt_id = mtype.get("_id", "") if isinstance(mtype, dict) else ""
        mkt_name = market.get("Name", "")

        mercado = self._detectar_mercado(mkt_name, mt_id)
        if not mercado:
            return []

        selections = market.get("Selections", [])

        if mt_id in ("MW3W",):
            odds_list = []
            key_1x2 = f"{ev_info['equipo1']}_{ev_info['equipo2']}_1X2"
            if key_1x2 in processed:
                return []
            processed.add(key_1x2)

            for sel in selections:
                if sel.get("IsDisabled", False):
                    continue
                try:
                    odds = float(sel.get("TrueOdds", 0))
                except (ValueError, TypeError):
                    continue
                if not (1.01 <= odds <= 50.0):
                    continue
                side = sel.get("Side")
                name = sel.get("Name", "")
                if side == 1:
                    seleccion = ev_info["equipo1"]
                elif side == 2:
                    seleccion = "Empate"
                elif side == 3:
                    seleccion = ev_info["equipo2"]
                else:
                    seleccion = name
                d = {**base,
                     "mercado": "1X2", "tipo_mercado": "1X2",
                     "cuota": odds,
                     "seleccion": seleccion}
                odds_list.append(d)
            return odds_list
        pairs = {}
        for sel in selections:
            line = sel.get("Points")
            if line is None:
                continue
            line = round(float(line), 2)
            side = sel.get("Side")
            if side == 1:
                is_over = True
            elif side == 3:
                is_over = False
            else:
                continue
            if sel.get("IsDisabled", False):
                continue
            try:
                odds = float(sel.get("TrueOdds", 0))
            except (ValueError, TypeError):
                continue
            if not (1.01 <= odds <= 50.0):
                continue
            if line <= 0:
                continue
            if line not in pairs:
                pairs[line] = {}
            if is_over:
                pairs[line]['over'] = odds
            else:
                pairs[line]['under'] = odds

        odds_list = []
        is_asian = (mt_id == "OU0")
        supp_mercado = "Goles - Mas/Menos"
        for line_val in sorted(pairs.keys()):
            p = pairs[line_val]
            if 'over' not in p or 'under' not in p:
                continue
            over_odds, under_odds = p['over'], p['under']
            key = f"{ev_info['equipo1']}_{ev_info['equipo2']}_{mercado}_{line_val}"
            if key in processed:
                continue
            processed.add(key)
            unidad = get_unidad(mercado) or get_unidad(mercado.split(" (")[0]) or ""
            team_suffix = f" ({mercado.split('(')[1]}" if "(" in mercado else ""
            for odds, sel_label in [(over_odds, f"Más de"), (under_odds, f"Menos de")]:
                sel_text = f"{sel_label} {line_val} {unidad}".strip()
                if team_suffix and team_suffix not in sel_text:
                    sel_text = f"{sel_text} {team_suffix.strip()}".strip()
                d = {**base,
                     "mercado": mercado, "tipo_mercado": mercado,
                     "cuota": odds,
                     "seleccion": sel_text}
                odds_list.append(d)

            if is_asian and line_val in (0.5, 1.5) and not team_suffix:
                skey = f"{ev_info['equipo1']}_{ev_info['equipo2']}_{supp_mercado}_{line_val}"
                if skey not in processed:
                    processed.add(skey)
                    sunidad = get_unidad(supp_mercado) or ""
                    for odds, sel_label in [(over_odds, "Más de"), (under_odds, "Menos de")]:
                        d = {**base,
                             "mercado": supp_mercado, "tipo_mercado": supp_mercado,
                             "cuota": odds,
                             "seleccion": f"{sel_label} {line_val} {sunidad}".strip()}
                        odds_list.append(d)
        return odds_list

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        url = URLS.get("ApuestaTotal", {}).get("Futbol Proximos",
            "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/1/daily")
        print(f"\nApuesta Total Scraper (Playwright fetch)")
        print(f"URL: {url}")

        # 1. Browser session for cookies + snapshot + market fetch
        print("  Estableciendo sesion...")
        result = self._init_browser_and_get_cookies()
        snapshot, page, ctx, browser = result

        try:
            if not snapshot:
                print("  No se pudo obtener snapshot")
                return 0

            print(f"  Cookies capturadas: {len(self._cookies)}")
            print(f"  Snapshot events: {len(snapshot)}")

            # 2. Build events map from snapshot
            from datetime import timezone
            now_ts = datetime.now(timezone.utc).timestamp() * 1000
            seven_days = 7 * 24 * 3600 * 1000
            one_hour = 3600 * 1000
            events_map = {}
            footbal_ids = []

            for ev in snapshot:
                sport_id = ev.get("SportId")
                if str(sport_id) != "1":
                    continue
                start = ev.get("StartEventDate")
                if start is not None:
                    try:
                        start_ms = int(start)
                        if start_ms < now_ts - one_hour or start_ms > now_ts + seven_days:
                            continue
                    except (ValueError, TypeError):
                        pass
                eid = ev.get("_id")
                if not eid:
                    continue
                participants = ev.get("Participants", [])
                home = participants[0].get("Name", "") if len(participants) > 0 and isinstance(participants[0], dict) else ""
                away = participants[1].get("Name", "") if len(participants) > 1 and isinstance(participants[1], dict) else ""
                if not home or not away:
                    evname = ev.get("EventName", "")
                    parts = evname.split(" vs ")
                    if len(parts) == 2:
                        home, away = parts[0].strip(), parts[1].strip()
                if not home or not away:
                    continue
                eid_str = str(eid)
                start_ms_val = int(start) if start is not None else 0
                events_map[eid_str] = {
                    "nombre": f"{home} vs {away}",
                    "equipo1": home,
                    "equipo2": away,
                    "liga": ev.get("LeagueName", ""),
                    "live": start_ms_val < now_ts,
                }
                footbal_ids.append(eid_str)

            print(f"  Eventos de futbol: {len(footbal_ids)}")

            # 3. Fetch markets via browser context (bypasses Cloudflare)
            print("  Obteniendo mercados via Playwright fetch...")
            market_data = self._fetch_markets_via_browser(page, footbal_ids)
            print(f"  Mercados obtenidos: {len(market_data)}")

            # 4. Process markets and collect all odds
            all_odds = []
            processed_keys = set()
            base = {
                "deporte": "Futbol", "casa": "Apuesta Total",
                "fecha_hora": "", "es_pre_live": True,
                "url_completa": url,
                "timestamp": datetime.now().isoformat(),
            }

            for mkt in market_data:
                eid = str(mkt.get("EventId", ""))
                ev_info = events_map.get(eid)
                if not ev_info:
                    continue
                ev_base = {**base,
                           "evento": ev_info["nombre"],
                           "liga": ev_info.get("liga", ""),
                           "es_pre_live": not ev_info.get("live", False),
                           "participantes": [ev_info["equipo1"], ev_info["equipo2"]]}
                odds_batch = self._process_market(mkt, ev_info, ev_base, processed_keys)
                all_odds.extend(odds_batch)

            print(f"  Cuotas procesadas: {len(all_odds)}")

            # 5. Send all odds in batch
            enviar_oportunidades_batch(all_odds, batch_size=200)

            print(f"Cuotas enviadas: {len(all_odds)}")
            return all_odds
        finally:
            page.close()
            browser.close()

    def scrape(self):
        """Interfaz BaseScraper: retorna la lista de odds recopilada."""
        return self.ejecutar_scraping()

    def ejecutar_scraping_optimizado(self):
        return self.execute()


if __name__ == "__main__":
    s = ApuestaTotalPlaywrightScraper()
    odds = s.scrape()
    print(f"Total: {len(odds)}")
