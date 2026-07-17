import unicodedata, re, json, time, os
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

from utils.utils import enviar_oportunidad
from core.market_mapping import detectar, get_unidad
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import random_delay

URL = "https://meridianbet.pe/es/apuestas/futbol"

MARKET_MAP = {
    "1X2": "1X2",
    "1x2": "1X2",
    "Resultado Final": "1X2",
    "Resultado final": "1X2",
    "Resultado": "1X2",
    "Ganador": "1X2",
    "Over/Under": "Goles - Mas/Menos",
    "Mas/Menos": "Goles - Mas/Menos",
    "Ambos anotan": "Ambos Equipos Anotan",
    "BTTS": "Ambos Equipos Anotan",
    "Doble oportunidad": "Doble Oportunidad",
    "Double Chance": "Doble Oportunidad",
    "Handicap": "Handicap Asiatico",
    "Asian Handicap": "Handicap Asiatico",
    "Corner": "Tiros de Esquina - Mas/Menos",
    "Esquinas": "Tiros de Esquina - Mas/Menos",
    "Tarjeta": "Tarjetas - Mas/Menos",
    "Tarjetas": "Tarjetas - Mas/Menos",
}

API_KEYWORDS = ['featured-matches', 'bet-boost', 'event', 'match', 'market', 'sport', 'football', 'futbol', 'live', 'upcoming', 'coupon', 'standard/top', 'live/top', 'position-header']


def _normalize(s):
    n = unicodedata.normalize("NFD", s.lower())
    return n.encode("ascii", "ignore").decode("ascii")


def _detectar_mercado(name):
    res = detectar(name, casa="Meridianbet")
    if res:
        return res[0]
    norm = _normalize(name)
    for key, canonical in MARKET_MAP.items():
        if _normalize(key) in norm:
            return canonical
    return None


class MeridianbetScraper:
    def __init__(self):
        self._captured_apis = []

    def _on_response(self, response):
        url = response.url
        if response.status != 200:
            return
        url_lower = url.lower()
        if any(k in url_lower for k in API_KEYWORDS):
            try:
                ct = response.headers.get('content-type', '') or ''
                if 'json' not in ct and 'text' not in ct:
                    return
                data = response.json()
                if len(str(data)) > 200:
                    self._captured_apis.append({"url": url, "data": data})
                    print(f"  [captured] {url[:80]} ({len(str(data))}b)")
            except Exception:
                pass

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        print(f"\nMeridianbet Scraper")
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

        print("  Navegando a Meridianbet...")
        try:
            page.goto(URL, wait_until="domcontentloaded", timeout=45000)
        except Exception as e:
            print(f"  Error navegando: {e}")

        random_delay(5.0, 8.0)

        try:
            page.wait_for_load_state('networkidle', timeout=20000)
        except Exception:
            pass

        for _ in range(10):
            try:
                page.evaluate("window.scrollBy(0, 800)")
                random_delay(1.5, 2.5)
            except Exception:
                pass

        random_delay(2.0, 3.0)

        print(f"  APIs capturadas: {len(self._captured_apis)}")

        total = 0
        for api in self._captured_apis:
            url = api["url"]
            data = api["data"]
            before = total
            total += self._process_api(data, url)
            processed = total - before
            url_short = url.split("?")[0].split("/")[-2] if "/" in url else url[:30]
            print(f"    -> {url_short}: {processed} odds")

        print(f"  API odds no-1X2: {total}")

        dom_total = self._extract_from_dom(page)
        total += dom_total

        try:
            page.close()
            browser.close()
        except Exception:
            pass

        print(f"Cuotas enviadas: {total}")
        return total

    def _process_api(self, data, url):
        total = 0
        if not isinstance(data, dict):
            return 0

        url_lower = url.lower()

        payload = data.get("payload", data)
        if isinstance(payload, dict):
            events = payload.get("events", [])
        elif isinstance(payload, list):
            events = payload
        else:
            return 0

        for ev in events:
            if not isinstance(ev, dict):
                continue

            header = ev.get("header", ev)

            rivals = header.get("rivals", [])
            if isinstance(rivals, list) and len(rivals) >= 2:
                home = str(rivals[0]).strip()
                away = str(rivals[1]).strip()
            else:
                home = header.get("homeTeam", header.get("home", ""))
                away = header.get("awayTeam", header.get("away", ""))

            league = header.get("league", {})
            if isinstance(league, dict):
                league_name = league.get("leagueName", league.get("name", ""))
            else:
                league_name = str(league)

            if not home or not away:
                continue

            full_name = f"{home} vs {away}"

            if 'bet-boost' in url_lower:
                total += self._process_betboost_event(ev, full_name, league_name)
            elif 'standard/top' in url_lower or 'live/top' in url_lower:
                total += self._process_positions_event(ev, full_name, league_name)
            else:
                total += self._process_generic_event(ev, full_name, league_name)

        return total

    def _process_betboost_event(self, ev, full_name, league_name):
        total = 0
        mkt = ev.get("market", {})
        if not isinstance(mkt, dict):
            return 0

        selections = mkt.get("selections", [])
        if not isinstance(selections, list) or len(selections) < 2:
            return 0

        mkt_name = ""
        for sel in selections:
            if isinstance(sel, dict) and sel.get("marketName"):
                mkt_name = sel["marketName"]
                break
        if not mkt_name:
            mkt_name = mkt.get("name", "")

        mercado = _detectar_mercado(str(mkt_name))
        if not mercado or mercado in ("1X2", "Doble Oportunidad"):
            return 0

        odds_list = []
        for sel in selections:
            if not isinstance(sel, dict):
                continue
            sel_name = sel.get("name", sel.get("selectionName", ""))
            odds = mkt.get("boostPrice", mkt.get("startPrice", 0))
            try:
                odds = float(odds)
            except (ValueError, TypeError):
                odds = 0
            if odds < 1.01:
                odds = sel.get("price", sel.get("boostPrice", sel.get("startPrice", 0)))
                try:
                    odds = float(odds)
                except (ValueError, TypeError):
                    continue
            if 1.01 <= odds <= 100.0:
                odds_list.append({"name": str(sel_name), "odds": odds})

        if len(odds_list) >= 2:
            total += self._send_odds(full_name, league_name, mercado, odds_list)
        return total

    def _process_positions_event(self, ev, full_name, league_name):
        total = 0
        positions = ev.get("positions", [])
        if not isinstance(positions, list):
            return 0

        for pos in positions:
            if not isinstance(pos, dict):
                continue
            groups = pos.get("groups", [])
            if not isinstance(groups, list):
                continue

            for grp in groups:
                if not isinstance(grp, dict):
                    continue

                mkt_name = grp.get("name", "")
                mercado = _detectar_mercado(str(mkt_name))
                if not mercado or mercado in ("1X2", "Doble Oportunidad"):
                    continue

                line = grp.get("overUnder", grp.get("handicap", None))
                selections = grp.get("selections", [])
                if not isinstance(selections, list) or len(selections) < 2:
                    continue

                odds_list = []
                for sel in selections:
                    if not isinstance(sel, dict):
                        continue
                    sel_name = sel.get("name", "")
                    odds = sel.get("price", 0)
                    try:
                        odds = float(odds)
                    except (ValueError, TypeError):
                        continue
                    if line and mercado in ("Goles - Mas/Menos", "Tiros de Esquina - Mas/Menos"):
                        sel_name = f"{'Mas' if 'over' in sel_name.lower() or sel_name == '1' else 'Menos'} de {line}"
                    if 1.01 <= odds <= 100.0:
                        odds_list.append({"name": str(sel_name), "odds": odds})

                if len(odds_list) >= 2:
                    total += self._send_odds(full_name, league_name, mercado, odds_list)

        return total

    def _process_generic_event(self, ev, full_name, league_name):
        total = 0

        # Handle positions structure (standard/top, live/top)
        if "positions" in ev:
            return self._process_positions_event(ev, full_name, league_name)

        market_data = ev.get("market", ev.get("markets", []))
        if isinstance(market_data, dict):
            market_data = [market_data]
        elif not isinstance(market_data, list):
            market_data = []

        for mkt in market_data:
            if not isinstance(mkt, dict):
                continue

            mkt_name = mkt.get("name", mkt.get("marketName", ""))
            if not mkt_name:
                sel = mkt.get("selections", [])
                if isinstance(sel, list) and len(sel) > 0:
                    mkt_name = sel[0].get("marketName", "")

            mercado = _detectar_mercado(str(mkt_name))
            if not mercado or mercado in ("1X2", "Doble Oportunidad"):
                continue

            selections = mkt.get("selections", [])
            if not isinstance(selections, list):
                continue

            odds_list = []
            for sel in selections:
                if not isinstance(sel, dict):
                    continue
                sel_name = sel.get("name", sel.get("selectionName", sel.get("participant", "")))
                odds = sel.get("price", sel.get("boostPrice", sel.get("startPrice", sel.get("odds", 0))))
                try:
                    odds = float(odds)
                except (ValueError, TypeError):
                    continue
                if 1.01 <= odds <= 100.0:
                    if sel_name == "1":
                        sel_name = full_name.split(" vs ")[0]
                    elif sel_name == "2":
                        sel_name = full_name.split(" vs ")[1]
                    elif sel_name == "X":
                        sel_name = "Empate"
                    odds_list.append({"name": str(sel_name), "odds": odds})

            if len(odds_list) >= 2:
                total += self._send_odds(full_name, league_name, mercado, odds_list)

        return total

    def _send_odds(self, full_name, league_name, mercado, odds_list):
        total = 0
        base = {
            "deporte": "Futbol",
            "casa": "Meridianbet",
            "liga": str(league_name),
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
                const events = [];
                const gameEls = document.querySelectorAll('c-item-game, [class*=item-game]');
                gameEls.forEach(gameEl => {
                    const text = gameEl.textContent || '';
                    if (text.length < 10) return;

                    const odds = [];
                    gameEl.querySelectorAll('.c-selection__value, [class*=selection__value]').forEach(el => {
                        const val = parseFloat(el.textContent.trim());
                        if (!isNaN(val) && val > 1.0 && val < 100) odds.push(val);
                    });

                    let teams = '';
                    const teamEls = gameEl.querySelectorAll('[class*=team-name], [class*=participant]');
                    if (teamEls.length >= 2) {
                        teams = teamEls[0].textContent.trim() + ' vs ' + teamEls[1].textContent.trim();
                    }

                    if (odds.length >= 2) {
                        events.push({
                            teams: teams,
                            odds: odds,
                            text: text.trim().substring(0, 300)
                        });
                    }
                });

                if (events.length === 0) {
                    const odds = [];
                    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
                    let node;
                    while (node = walker.nextNode()) {
                        const t = node.textContent.trim();
                        if (/^\\d+\\.\\d+$/.test(t)) {
                            const v = parseFloat(t);
                            if (v > 1.0 && v < 50) {
                                let ctx = '';
                                let el = node.parentElement;
                                for (let i = 0; i < 5; i++) {
                                    if (!el) break;
                                    ctx = el.tagName + '.' + (el.className || '').substring(0,60) + ' > ' + ctx;
                                    el = el.parentElement;
                                }
                                odds.push({val: v, ctx: ctx.substring(0, 500)});
                            }
                        }
                    }
                    return {_fallback: true, odds: odds};
                }

                return events;
            }
            """
            raw = page.evaluate(js)

            if isinstance(raw, dict) and raw.get("_fallback"):
                return self._extract_from_dom_fallback(raw.get("odds", []))

            print(f"  [DOM] {len(raw)} game elements encontrados")
            if not raw:
                return 0

            base = {
                "deporte": "Futbol", "casa": "Meridianbet", "liga": "",
                "fecha_hora": "", "es_pre_live": True,
                "url_completa": URL, "timestamp": datetime.now().isoformat(),
            }

            for game in raw:
                odds_list = game.get("odds", [])
                teams = game.get("teams", "")
                game_text = game.get("text", "")

                if len(odds_list) < 2:
                    continue

                mercado = None
                if len(odds_list) == 3:
                    middle_val = odds_list[1]
                    if 0.25 <= middle_val <= 9.5 and middle_val in [x * 0.25 for x in range(1, 40)]:
                        mercado = "Goles - Mas/Menos"

                if not mercado:
                    for k, v in MARKET_MAP.items():
                        if _normalize(k) in _normalize(game_text):
                            if v not in ("1X2", "Doble Oportunidad"):
                                mercado = v
                                break

                if not mercado:
                    continue

                if len(odds_list) == 3 and mercado == "Goles - Mas/Menos":
                    line = odds_list[1]
                    selections = [
                        {"name": f"Mas de {line} goles", "odds": odds_list[0]},
                        {"name": f"Menos de {line} goles", "odds": odds_list[2]},
                    ]
                elif len(odds_list) >= 2:
                    selections = [{"name": f"Opcion {i+1}", "odds": v} for i, v in enumerate(odds_list[:4])]
                else:
                    continue

                event_name = teams if teams and " vs " in teams else "Evento"

                for sel in selections:
                    d = {
                        **base,
                        "evento": event_name,
                        "mercado": mercado,
                        "tipo_mercado": mercado,
                        "cuota": sel["odds"],
                        "seleccion": sel["name"],
                    }
                    enviar_oportunidad(d)
                    total += 1

        except Exception as e:
            print(f"  Error DOM: {e}")

        print(f"  DOM odds enviadas: {total}")
        return total

    def _extract_from_dom_fallback(self, odds):
        total = 0
        grouped = {}
        for item in odds:
            ctx = re.sub(r'\s+', ' ', item.get("ctx", ""))
            odds_val = item["val"]

            m = re.search(r'(\d+[KkMm]?\s+apuestas)([\w\s]+?)(?:Supercuota|Esta|Empieza|Ma[ñn]ana|Hoy|\d{2}:\d{2})', ctx, re.IGNORECASE)
            if m:
                event_text = m.group(2).strip()
                words = event_text.split()
                if len(words) >= 2:
                    mid = len(words) // 2
                    p1 = " ".join(words[:mid])
                    p2 = " ".join(words[mid:])
                    event_key = f"{p1.lower()}|{p2.lower()}"
                    if event_key not in grouped:
                        grouped[event_key] = {"evento": f"{p1} vs {p2}", "liga": "", "_odds": [], "_ctx": ctx}
                    grouped[event_key]["_odds"].append(odds_val)

        base = {
            "deporte": "Futbol", "casa": "Meridianbet", "liga": "",
            "fecha_hora": "", "es_pre_live": True,
            "url_completa": URL, "timestamp": datetime.now().isoformat(),
        }

        for key, data in grouped.items():
            odds_list = sorted(data["_odds"])
            ctx = data["_ctx"]

            mercado = None
            for k, v in MARKET_MAP.items():
                if _normalize(k) in _normalize(ctx):
                    if v not in ("1X2", "Doble Oportunidad"):
                        mercado = v
                        break
            if not mercado:
                continue

            if len(odds_list) >= 2:
                selections = [{"name": f"Opcion {i+1}", "odds": v} for i, v in enumerate(odds_list[:4])]
                for sel in selections:
                    d = {
                        **base,
                        "evento": data["evento"],
                        "mercado": mercado,
                        "tipo_mercado": mercado,
                        "cuota": sel["odds"],
                        "seleccion": sel.get("name", ""),
                    }
                    enviar_oportunidad(d)
                    total += 1

        print(f"  DOM fallback odds enviadas: {total}")
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = MeridianbetScraper()
    s.ejecutar_scraping()
