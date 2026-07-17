import unicodedata, re, requests, time, os
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

from utils.utils import enviar_oportunidad
from utils.session_manager import save_cookies, load_cookies, has_saved_cookies, get_cookie_age
from config.config import URLS
from core.market_mapping import detectar, get_unidad
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import random_delay, navigate_with_warmup, human_type, human_click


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


class ApuestaTotalPlaywrightScraper:
    KAMBI_BASE = "https://prod20392.kmianko.com"
    KAMBI_PAGE = KAMBI_BASE + "/es-pe/spbkv3/sports/1/daily?operatorToken=logout"
    KAMBI_PAGE_AUTH = KAMBI_BASE + "/es-pe/spbkv3/sports/1/daily"
    OU_MARKET_TYPES = list(MARKET_TYPE_CONFIG.keys())
    BATCH_SIZE = 80
    COOKIE_MAX_AGE_HOURS = 12

    def __init__(self):
        self._cookies = {}
        self._logged_in = False

    def _try_login(self, page, ctx):
        """Intenta login con credenciales guardadas en variables de entorno."""
        user = os.environ.get("APUESTATOTAL_USER", "")
        pw = os.environ.get("APUESTATOTAL_PASS", "")
        if not user or not pw:
            print("  [AT Login] No hay credenciales (APUESTATOTAL_USER/APUESTATOTAL_PASS)")
            return False

        print(f"  [AT Login] Iniciando sesion con: {user[:4]}...")

        # Navegar a pagina principal
        try:
            page.goto("https://www.apuestatotal.com", wait_until="domcontentloaded", timeout=20000)
        except Exception:
            pass
        random_delay(2.0, 4.0)

        # Buscar "Inicia sesion" en el header para abrir modal
        login_selectors = [
            'text=Inicia sesión',
            'text=Inicia sesion',
            'text=Iniciar sesión',
            'text=Iniciar sesion',
            'text=Inicia',
            'a:has-text("Inicia")',
            'button:has-text("Inicia")',
            '[class*="login"]',
            '[class*="sesion"]',
        ]
        clicked = False
        for sel in login_selectors:
            try:
                loc = page.locator(sel).first
                if loc.is_visible(timeout=3000):
                    human_click(page, selector=sel)
                    clicked = True
                    print(f"  [AT Login] Boton login encontrado: {sel}")
                    break
            except Exception:
                continue

        if not clicked:
            print("  [AT Login] No se encontro boton de login")
            return False

        random_delay(2.0, 3.0)

        # Buscar campo de email - probamos varios selectores
        email_selectors = [
            'input[placeholder*="Correo"]',
            'input[placeholder*="correo"]',
            'input[placeholder*="email"]',
            'input[placeholder*="mail"]',
            'input[placeholder*="usuario"]',
            'input[type="email"]',
            'input[name="email"]',
            'input[name="username"]',
            'input[name="login"]',
        ]
        email_filled = False
        for sel in email_selectors:
            try:
                loc = page.locator(sel).first
                if loc.is_visible(timeout=3000):
                    loc.click()
                    random_delay(0.2, 0.5)
                    page.keyboard.type(user, delay=random.randint(30, 100))
                    email_filled = True
                    print(f"  [AT Login] Email ingresado en: {sel}")
                    break
            except Exception:
                continue

        if not email_filled:
            print("  [AT Login] No se encontro campo de email")
            return False

        random_delay(0.5, 1.0)

        # Buscar campo de password
        pw_selectors = [
            'input[placeholder*="Contraseña"]',
            'input[placeholder*="contraseña"]',
            'input[placeholder*="password"]',
            'input[placeholder*="Password"]',
            'input[type="password"]',
            'input[name="password"]',
        ]
        pw_filled = False
        for sel in pw_selectors:
            try:
                loc = page.locator(sel).first
                if loc.is_visible(timeout=3000):
                    loc.click()
                    random_delay(0.2, 0.5)
                    page.keyboard.type(pw, delay=random.randint(30, 100))
                    pw_filled = True
                    print(f"  [AT Login] Password ingresado")
                    break
            except Exception:
                continue

        if not pw_filled:
            print("  [AT Login] No se encontro campo de password")
            return False

        random_delay(0.5, 1.5)

        # Click boton INGRESAR
        submit_selectors = [
            'text=INGRESAR',
            'button:has-text("INGRESAR")',
            'button:has-text("Ingresar")',
            'a:has-text("INGRESAR")',
            'button[type="submit"]',
            'button:has-text("Iniciar")',
        ]
        for sel in submit_selectors:
            try:
                loc = page.locator(sel).first
                if loc.is_visible(timeout=3000):
                    human_click(page, selector=sel)
                    print(f"  [AT Login] Submit clicked: {sel}")
                    break
            except Exception:
                continue

        # Esperar redireccion
        random_delay(3.0, 5.0)
        try:
            page.wait_for_load_state('networkidle', timeout=10000)
        except Exception:
            pass

        # Verificar si login fue exitoso - buscar indicador de sesion activa
        try:
            page_content = page.content().lower()
            # Si aparece "Cerrar sesion" o "Mi cuenta" es que estamos logueados
            if 'cerrar sesion' in page_content or 'mi cuenta' in page_content or 'logout' in page_content:
                print(f"  [AT Login] Login exitoso - sesion detectada")
                self._logged_in = True
                save_cookies(ctx, "Apuesta Total")
                return True
            # Si sigue el modal de login, fallo
            if 'iniciar sesion' in page_content and 'correo' in page_content:
                print(f"  [AT Login] Login pudo fallar - modal todavia visible")
                return False
            # Por default asumir exito si no hay error claro
            print(f"  [AT Login] Login completado (sin confirmacion clara)")
            self._logged_in = True
            save_cookies(ctx, "Apuesta Total")
            return True
        except Exception as e:
            print(f"  [AT Login] Error verificando sesion: {e}")
            return False

    def _init_browser_and_get_cookies(self):
        """Brief Playwright session to bypass WAF and capture cookies + snapshot."""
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
            if age >= 0 and age < self.COOKIE_MAX_AGE_HOURS:
                cookies_loaded = load_cookies(ctx, "Apuesta Total")
                if cookies_loaded:
                    print(f"  [AT Session] Cookies cargadas del disco (edad: {age:.1f}h)")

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

        # Si no hay cookies o expiraron, intentar login
        if not cookies_loaded:
            print("  [AT Session] No hay cookies validas, intentando login...")
            self._try_login(page, ctx)
        else:
            # Verificar si seguimos logueados revisando la pagina
            try:
                page_content = page.content().lower()
                if "iniciar sesion" in page_content or "login" in page_content[:500]:
                    print("  [AT Session] Cookies expiradas, re-login...")
                    self._try_login(page, ctx)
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

        page.close()
        browser.close()
        return snapshot_data

    def _fetch_markets_direct(self, event_ids):
        """Fetch market data via direct Python requests using captured cookies."""
        all_markets = []
        market_types_str = "|".join(self.OU_MARKET_TYPES)

        session = requests.Session()
        for name, value in self._cookies.items():
            session.cookies.set(name, value)
        session.headers.update({
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json, text/plain, */*",
            "Referer": self.KAMBI_PAGE,
            "Origin": self.KAMBI_BASE,
        })

        for i in range(0, len(event_ids), self.BATCH_SIZE):
            batch = event_ids[i:i + self.BATCH_SIZE]
            ids_str = "|".join(batch)
            url = f"{self.KAMBI_BASE}/api/eventlist/eu/markets/all?markets={ids_str}:{market_types_str}"
            try:
                resp = session.get(url, timeout=20)
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, list):
                        all_markets.extend(data)
            except Exception as e:
                print(f"  Error batch {i//self.BATCH_SIZE}: {e}")

            if (i // self.BATCH_SIZE) % 5 == 0:
                print(f"  Procesados {min(i + self.BATCH_SIZE, len(event_ids))}/{len(event_ids)} eventos")

        return all_markets

    def _normalize(self, s):
        n = unicodedata.normalize("NFD", s.lower())
        return n.encode("ascii", "ignore").decode("ascii")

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
        import os as _os
        mtype = market.get("MarketType", {})
        mt_id = mtype.get("_id", "") if isinstance(mtype, dict) else ""
        mkt_name = market.get("Name", "")

        mercado = self._detectar_mercado(mkt_name, mt_id)
        if not mercado:
            return 0

        selections = market.get("Selections", [])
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

        count = 0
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
            for odds, sel_label in [(over_odds, f"M\u00e1s de"), (under_odds, f"Menos de")]:
                d = {**base,
                     "mercado": mercado, "tipo_mercado": mercado,
                     "cuota": odds,
                     "seleccion": f"{sel_label} {line_val} {unidad}".strip()}
                print(f"  {ev_info['nombre'][:38]:38s} {mercado:28s} {d['seleccion'][:22]:22s} {odds:.2f}")
                enviar_oportunidad(d)
                count += 1

            if is_asian and line_val in (0.5, 1.5):
                skey = f"{ev_info['equipo1']}_{ev_info['equipo2']}_{supp_mercado}_{line_val}"
                if skey not in processed:
                    processed.add(skey)
                    sunidad = get_unidad(supp_mercado) or ""
                    for odds, sel_label in [(over_odds, "M\u00e1s de"), (under_odds, "Menos de")]:
                        d = {**base,
                             "mercado": supp_mercado, "tipo_mercado": supp_mercado,
                             "cuota": odds,
                             "seleccion": f"{sel_label} {line_val} {sunidad}".strip()}
                        print(f"  {ev_info['nombre'][:38]:38s} {supp_mercado:28s} {d['seleccion'][:22]:22s} {odds:.2f} *")
                        enviar_oportunidad(d)
                        count += 1
        return count

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        url = URLS.get("ApuestaTotal", {}).get("Futbol Proximos",
            "https://www.apuestatotal.com/apuestas-deportivas/?fpath=/es-pe/spbkv3/sports/1/daily")
        print(f"\nApuesta Total Scraper (API directa con cookies)")
        print(f"URL: {url}")

        # 1. Brief browser session for cookies + snapshot
        print("  Estableciendo sesion...")
        snapshot = self._init_browser_and_get_cookies()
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

        # 3. Fetch markets via direct Python requests
        print("  Obteniendo mercados via API directa...")
        market_data = self._fetch_markets_direct(footbal_ids)
        print(f"  Mercados obtenidos: {len(market_data)}")

        # 4. Process markets
        total = 0
        processed_keys = set()
        base = {
            "deporte": "Futbol", "casa": "Apuesta Total",
            "fecha_hora": "", "es_pre_live": True,
            "url_completa": url,
            "timestamp": datetime.now().isoformat(),
        }

        def _is_live(ev_info):
            return ev_info.get("live", False)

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
            total += self._process_market(mkt, ev_info, ev_base, processed_keys)

        print(f"Cuotas enviadas: {total}")
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = ApuestaTotalPlaywrightScraper()
    s.ejecutar_scraping()
