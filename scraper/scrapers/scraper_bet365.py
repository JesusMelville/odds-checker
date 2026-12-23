import re, json, time, os
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

try:
    from playwright_stealth import stealth_sync
except ImportError:
    stealth_sync = None

from utils.utils import enviar_oportunidad, dom_fallback_habilitado
from core.market_mapping import detectar, get_unidad
from config.proxy import get_proxy
from config.human_behavior import random_delay
from scrapers.base_scraper import BaseScraper

URL = "https://www.bet365.pe/"
URL_MOBILE = "https://mobile.bet365.pe/"

MARKET_MAP = {
    "Full Time Result": "1X2",
    "Result": "1X2",
    "Match Result": "1X2",
    "Over/Under 2.5 Goals": "Goles - Mas/Menos",
    "Over/Under 1.5 Goals": "Goles - Mas/Menos",
    "Over/Under 3.5 Goals": "Goles - Mas/Menos",
    "Both Teams to Score": "Ambos Equipos Anotan",
    "Double Chance": "Doble Oportunidad",
    "Handicap": "Handicap Asiatico",
    "Asian Handicap": "Handicap Asiatico",
    "Correct Score": "Marcador Exacto",
    "Half Time Result": "Resultado 1er Tiempo",
    "Over/Under Corners": "Tiros de Esquina - Mas/Menos",
    "Over/Under Cards": "Tarjetas - Mas/Menos",
}

SIDE_OVER = re.compile(r'\b(over|m[aá]s)', re.IGNORECASE)
SIDE_UNDER = re.compile(r'\b(under|menos)', re.IGNORECASE)


from core.normalization import normalize_text


def _detectar_mercado(name):
    res = detectar(name, casa="Bet365")
    if res:
        return res[0]
    norm = normalize_text(name)
    for key, canonical in MARKET_MAP.items():
        if normalize_text(key) in norm:
            return canonical
    return None


class Bet365Scraper(BaseScraper):
    CASA = "Bet365"

    def __init__(self):
        super().__init__()
        self._captured = []
        self._odds = []

    def _on_response(self, response):
        url = response.url.lower()
        if response.status != 200:
            return
        if any(k in url for k in ['inplay', 'prematch', 'event', 'market', 'odds', 'fixture', 'sl/odds', 'sports']):
            try:
                data = response.json()
                if len(str(data)) > 500:
                    self._captured.append(data)
            except Exception:
                pass

    def _try_mobile(self, p):
        print("  Intentando version movil...")
        proxy_cfg = get_proxy()
        browser = p.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=[
                "--disable-blink-features=AutomationControlled",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--disable-web-security",
                "--disable-features=IsolateOrigins,site-per-process",
            ],
            proxy=proxy_cfg,
        )

        ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
            locale="es-PE",
            timezone_id="America/Lima",
            is_mobile=True,
            has_touch=True,
        )

        if stealth_sync:
            stealth_sync(ctx)

        page = ctx.new_page()
        page.set_default_timeout(60000)
        page.on("response", self._on_response)

        print("  Navegando a Bet365 movil...")
        try:
            page.goto(URL_MOBILE, wait_until="domcontentloaded", timeout=45000)
        except Exception as e:
            print(f"  Error movil: {e}")

        random_delay(3.0, 5.0)

        for btn_text in ["Aceptar", "Accept", "Aceptar todas", "Accept All", "OK", "Entendido"]:
            try:
                btn = page.locator(f'button:has-text("{btn_text}")')
                if btn.count() > 0:
                    btn.first.click()
                    print(f"  Cookie aceptada: {btn_text}")
                    random_delay(1.0, 2.0)
                    break
            except Exception:
                pass

        random_delay(3.0, 5.0)

        try:
            page.wait_for_load_state('networkidle', timeout=20000)
        except Exception:
            pass

        for _ in range(3):
            try:
                page.evaluate("window.scrollBy(0, 600)")
                random_delay(1.0, 2.0)
            except Exception:
                pass

        random_delay(2.0, 3.0)

        total = 0
        for data in self._captured:
            total += self._process_response(data)

        if total == 0 and dom_fallback_habilitado():
            total = self._extract_from_dom(page)
        elif total == 0:
            print("  Sin datos por API; fallback DOM desactivado (ALLOW_DOM_FALLBACK=1 para activarlo)")

        try:
            page.close()
            browser.close()
        except Exception:
            pass

        return total

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        print(f"\nBet365 Scraper")

        p = sync_playwright().__enter__()
        self._captured = []
        self._odds = []

        proxy_cfg = get_proxy()
        browser = p.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=[
                "--disable-blink-features=AutomationControlled",
                "--no-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--disable-web-security",
                "--disable-features=IsolateOrigins,site-per-process",
                "--window-size=1920,1080",
            ],
            proxy=proxy_cfg,
        )

        ctx = browser.new_context(
            viewport={"width": 1920, "height": 1080},
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36",
            locale="es-PE",
            timezone_id="America/Lima",
            extra_http_headers={
                "Accept-Language": "es-PE,es;q=0.9,en;q=0.8",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
                "Sec-Fetch-Dest": "document",
                "Sec-Fetch-Mode": "navigate",
                "Sec-Fetch-Site": "none",
                "Sec-Fetch-User": "?1",
                "Upgrade-Insecure-Requests": "1",
            },
        )

        if stealth_sync:
            stealth_sync(ctx)

        page = ctx.new_page()
        page.set_default_timeout(60000)
        page.on("response", self._on_response)

        print("  Navegando a Bet365...")
        try:
            page.goto(URL, wait_until="domcontentloaded", timeout=45000)
        except Exception as e:
            print(f"  Error navegando: {e}")

        random_delay(3.0, 5.0)

        for btn_text in ["Aceptar", "Accept", "Aceptar todas", "Accept All", "OK", "Entendido"]:
            try:
                btn = page.locator(f'button:has-text("{btn_text}")')
                if btn.count() > 0:
                    btn.first.click()
                    print(f"  Cookie aceptada: {btn_text}")
                    random_delay(1.0, 2.0)
                    break
            except Exception:
                pass

        random_delay(3.0, 5.0)

        try:
            page.wait_for_load_state('networkidle', timeout=25000)
        except Exception:
            pass

        for _ in range(3):
            try:
                page.evaluate("window.scrollBy(0, 600)")
                random_delay(1.0, 2.0)
            except Exception:
                pass

        random_delay(2.0, 3.0)

        print(f"  Responses capturadas: {len(self._captured)}")

        total = 0
        for data in self._captured:
            total += self._process_response(data)

        if total == 0 and dom_fallback_habilitado():
            total = self._extract_from_dom(page)
        elif total == 0:
            print("  Sin datos por API; fallback DOM desactivado (ALLOW_DOM_FALLBACK=1 para activarlo)")

        if total == 0:
            print("  Desktop fallo, intentando movil...")
            try:
                page.close()
                browser.close()
            except Exception:
                pass
            total = self._try_mobile(p)

        try:
            page.close()
            browser.close()
        except Exception:
            pass

        print(f"Cuotas enviadas: {total}")
        return self._odds

    def scrape(self):
        """Interfaz BaseScraper: retorna la lista de odds recopilada."""
        return self.ejecutar_scraping()

    def ejecutar_scraping_optimizado(self):
        return self.execute()

    def _process_response(self, data):
        total = 0
        if not isinstance(data, dict):
            return 0

        events = data.get("EV") or data.get("events") or data.get("AC") or []
        if not isinstance(events, list):
            return 0

        for ev in events:
            if not isinstance(ev, dict):
                continue
            name = ev.get("EV") or ev.get("name") or ev.get("T") or ""
            if not name:
                continue

            parts = re.split(r'\s+v[s\.]\s+', name, maxsplit=1, flags=re.IGNORECASE)
            if len(parts) != 2:
                continue

            home, away = parts[0].strip(), parts[1].strip()
            full_name = f"{home} vs {away}"

            markets = ev.get("MA") or ev.get("markets") or []
            for mkt in markets:
                if not isinstance(mkt, dict):
                    continue
                mkt_name = mkt.get("NA") or mkt.get("name") or ""
                mercado = _detectar_mercado(mkt_name)
                if not mercado:
                    continue

                participants = mkt.get("PA") or mkt.get("participants") or []
                selections = []
                for sel in participants:
                    if not isinstance(sel, dict):
                        continue
                    sel_name = sel.get("NA") or sel.get("name") or ""
                    try:
                        odds = float(sel.get("OD") or sel.get("decimalOdds") or 0)
                    except (ValueError, TypeError):
                        continue
                    if 1.01 <= odds <= 50.0:
                        selections.append({"name": sel_name, "odds": odds})

                if len(selections) >= 2:
                    base = {
                        "deporte": "Futbol",
                        "casa": "Bet365",
                        "liga": "",
                        "fecha_hora": "",
                        "es_pre_live": True,
                        "url_completa": URL,
                        "timestamp": datetime.now().isoformat(),
                    }
                    for sel in selections:
                        d = {
                            **base,
                            "evento": full_name,
                            "mercado": mercado,
                            "tipo_mercado": mercado,
                            "cuota": sel["odds"],
                            "seleccion": sel["name"],
                        }
                        self._odds.append(d)
                        enviar_oportunidad(d)
                        total += 1

        return total

    def _extract_from_dom(self, page):
        total = 0
        try:
            js = """
            () => {
                function getDecimals(root) {
                    let nums = [];
                    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
                    let node;
                    while (node = walker.nextNode()) {
                        const t = node.textContent.trim();
                        if (/^\\d+\\.\\d+$/.test(t)) {
                            const v = parseFloat(t);
                            if (v > 1.0 && v < 50) {
                                let ctx = '';
                                let el = node.parentElement;
                                for (let i = 0; i < 10; i++) {
                                    if (!el) break;
                                    ctx = el.textContent.trim().substring(0, 500) + ' ||| ' + ctx;
                                    el = el.parentElement;
                                }
                                nums.push({text: t, context: ctx.substring(0, 800)});
                            }
                        }
                    }
                    root.querySelectorAll('*').forEach(el => {
                        if (el.shadowRoot) nums = nums.concat(getDecimals(el.shadowRoot));
                    });
                    return nums;
                }
                return getDecimals(document);
            }
            """
            raw = page.evaluate(js)
            print(f"  [DOM] {len(raw)} odds encontrados")

            grouped = {}
            for item in raw:
                ctx = re.sub(r'\s+', ' ', item.get("context", ""))
                m = re.search(r'(.{3,40})\s+vs\.?\s+(.{3,40})', ctx, re.IGNORECASE)
                if not m:
                    continue
                p1, p2 = m.group(1).strip(), m.group(2).strip()
                key = f"{p1.lower()}|{p2.lower()}"
                if key not in grouped:
                    grouped[key] = {
                        "evento": f"{p1} vs {p2}",
                        "_odds": [], "_ctx": ctx,
                    }
                grouped[key]["_odds"].append(float(item["text"]))

            base = {
                "deporte": "Futbol", "casa": "Bet365", "liga": "",
                "fecha_hora": "", "es_pre_live": True,
                "url_completa": URL, "timestamp": datetime.now().isoformat(),
            }

            for key, data in grouped.items():
                odds_list = sorted(data["_odds"])
                ctx = data["_ctx"]
                mercado = "1X2"
                for k, v in MARKET_MAP.items():
                    if normalize_text(k) in normalize_text(ctx):
                        mercado = v
                        break

                if len(odds_list) >= 2:
                    for odds_val in odds_list[:3]:
                        d = {
                            **base,
                            "evento": data["evento"],
                            "mercado": mercado,
                            "tipo_mercado": mercado,
                            "cuota": odds_val,
                            "seleccion": f"Opcion {odds_list.index(odds_val)+1}",
                        }
                        self._odds.append(d)
                        enviar_oportunidad(d)
                        total += 1

        except Exception as e:
            print(f"  Error DOM: {e}")

        return total


if __name__ == "__main__":
    s = Bet365Scraper()
    odds = s.scrape()
    print(f"Total: {len(odds)}")
