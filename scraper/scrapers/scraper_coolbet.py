import re, json, time, os
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

from utils.utils import enviar_oportunidad, dom_fallback_habilitado
from core.market_mapping import detectar, get_unidad
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import random_delay

URL = "https://www.coolbet.com/es/sports/football"

MARKET_MAP = {
    "1X2": "1X2",
    "Resultado": "1X2",
    "Ganador": "1X2",
    "Over/Under": "Goles - Mas/Menos",
    "Mas/Menos": "Goles - Mas/Menos",
    "Ambos anotan": "Ambos Equipos Anotan",
    "BTTS": "Ambos Equipos Anotan",
    "Doble oportunidad": "Doble Oportunidad",
    "Handicap": "Handicap Asiatico",
    "Asian Handicap": "Handicap Asiatico",
    "Corner": "Tiros de Esquina - Mas/Menos",
    "Tarjeta": "Tarjetas - Mas/Menos",
}


from core.normalization import normalize_text


def _detectar_mercado(name):
    res = detectar(name, casa="Coolbet")
    if res:
        return res[0]
    norm = normalize_text(name)
    for key, canonical in MARKET_MAP.items():
        if normalize_text(key) in norm:
            return canonical
    return None


class CoolbetScraper:
    def __init__(self):
        self._captured = []

    def _on_response(self, response):
        url = response.url.lower()
        if response.status != 200:
            return
        if any(k in url for k in ['api', 'event', 'market', 'odds', 'sport', 'fixture', 'match', 'betting', 'line', 'prematch']):
            try:
                data = response.json()
                if len(str(data)) > 500:
                    self._captured.append(data)
            except Exception:
                pass

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        print(f"\nCoolbet Scraper")
        print(f"URL: {URL}")

        p = sync_playwright().__enter__()
        proxy_cfg = get_proxy()
        browser = p.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=["--disable-blink-features=AutomationControlled", "--no-sandbox",
                  "--disable-dev-shm-usage", "--disable-gpu"],
            proxy=proxy_cfg,
        )
        ctx = create_stealth_context(browser)
        page = ctx.new_page()
        page.set_default_timeout(60000)
        page.on("response", self._on_response)

        print("  Navegando a Coolbet...")
        try:
            page.goto(URL, wait_until="domcontentloaded", timeout=45000)
        except Exception as e:
            print(f"  Error navegando: {e}")

        random_delay(3.0, 5.0)

        for btn_text in ["Aceptar", "Accept", "Aceptar todas", "Accept All", "OK", "Entendido", "Got it"]:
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

        print(f"  Responses capturadas: {len(self._captured)}")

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

        print(f"Cuotas enviadas: {total}")
        return total

    def _process_response(self, data):
        total = 0
        if not isinstance(data, dict):
            return 0

        events = data.get("events") or data.get("data") or data.get("matches") or []
        if isinstance(events, dict):
            events = events.get("events") or events.get("data") or []
        if not isinstance(events, list):
            return 0

        for ev in events:
            if not isinstance(ev, dict):
                continue
            name = ev.get("name") or ev.get("eventName") or ev.get("title") or ""
            if not name:
                continue

            parts = re.split(r'\s+v[s\.]\s+', name, maxsplit=1, flags=re.IGNORECASE)
            if len(parts) != 2:
                continue

            home, away = parts[0].strip(), parts[1].strip()
            full_name = f"{home} vs {away}"

            markets = ev.get("markets") or ev.get("betOffers") or []
            for mkt in markets:
                if not isinstance(mkt, dict):
                    continue
                mkt_name = mkt.get("name") or mkt.get("marketName") or ""
                mercado = _detectar_mercado(mkt_name)
                if not mercado:
                    continue

                selections = mkt.get("selections") or mkt.get("outcomes") or []
                odds_list = []
                for sel in selections:
                    if not isinstance(sel, dict):
                        continue
                    sel_name = sel.get("name") or sel.get("label") or ""
                    try:
                        odds = float(sel.get("odds") or sel.get("trueOdds") or 0)
                    except (ValueError, TypeError):
                        continue
                    if 1.01 <= odds <= 50.0:
                        odds_list.append({"name": sel_name, "odds": odds})

                if len(odds_list) >= 2:
                    base = {
                        "deporte": "Futbol",
                        "casa": "Coolbet",
                        "liga": "",
                        "fecha_hora": "",
                        "es_pre_live": True,
                        "url_completa": URL,
                        "timestamp": datetime.now().isoformat(),
                    }
                    for sel in odds_list:
                        d = {
                            **base,
                            "evento": full_name,
                            "mercado": mercado,
                            "tipo_mercado": mercado,
                            "cuota": sel["odds"],
                            "seleccion": sel["name"],
                        }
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
                "deporte": "Futbol", "casa": "Coolbet", "liga": "",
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
                        enviar_oportunidad(d)
                        total += 1

        except Exception as e:
            print(f"  Error DOM: {e}")

        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = CoolbetScraper()
    s.ejecutar_scraping()
