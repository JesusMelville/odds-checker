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

URL = "https://tinbet.pe/sportsbook"

# Market type code prefix -> canonical market name
PREFIX_MAP = {
    "OU": "Goles - Mas/Menos",
    "QA": "Ambos Equipos Anotan",
    "HC": "Handicap Asiatico",
    "DC": "Doble Oportunidad",
    "CS": "Resultado Exacto",
}

# Mapping of specific type_codes to override PREFIX_MAP
SPECIFIC_MAP = {
    "OU201": "Goles 1er Tiempo - Mas/Menos",
    "ML1": None,
}

IX2_PREFIXES = ("ML",)

FOOTBALL_SPORT_ID = "1"

HALF_MARKERS = ["1er tiempo", "1.", "1ra mitad", "1er t", "primer tiempo", "first half", "2do tiempo", "2.", "2da mitad", "2do t", "segundo tiempo", "second half"]


def _detectar_mercado(type_code, market_name):
    if type_code in SPECIFIC_MAP:
        return SPECIFIC_MAP[type_code]
    type_prefix = type_code[:2] if len(type_code) >= 2 else ""
    if type_prefix in IX2_PREFIXES:
        return None
    if type_prefix in PREFIX_MAP:
        return PREFIX_MAP[type_prefix]
    res = detectar(market_name, casa="Tinbet")
    if res:
        return res[0]
    return None


def _get_sel_name(sel, event_name):
    name_dict = sel[1] if len(sel) > 1 else {}
    if isinstance(name_dict, dict):
        name = name_dict.get("ES", "")
        if name:
            return name
    return "Opcion"


def _is_suspended_or_unavailable(sel):
    if len(sel) <= 4:
        return True
    price = sel[4]
    if not isinstance(price, (int, float)):
        return True
    if price == 0:
        return True
    return False


class TinbetScraper:
    def __init__(self):
        self._captured = {}
        self._api_patterns = [
            "api/eventlist/eu/sports/v2/",
            "api/eventlist/eu/events/v2/upcoming/initial",
            "api/sportscenter/carousels/featured-matches/markets",
            "api/sportscenter/carousels/featured-matches/events",
        ]

    def _on_response(self, response):
        url = response.url
        if response.status != 200:
            return
        if not hasattr(self, '_total_responses'):
            self._total_responses = 0
            self._fssb_responses = 0
        self._total_responses += 1
        if 'fssb.io' in url:
            self._fssb_responses += 1
        if not any(k in url for k in self._api_patterns):
            if 'fssb.io' in url and not hasattr(self, '_unmatched_fssb'):
                self._unmatched_fssb = []
            if 'fssb.io' in url and len(self._unmatched_fssb) < 20:
                path = url.split("fssb.io")[-1].split("?")[0][:120]
                self._unmatched_fssb.append(path)
            return
        try:
            ct = response.headers.get('content-type', '')
            if 'json' not in ct:
                if not hasattr(self, '_non_json'):
                    self._non_json = 0
                self._non_json += 1
                return
            data = response.json()
            size = len(str(data))
            if size > 1000:
                key = url.split("fssb.io")[-1].split("?")[0][:80]
                if key not in self._captured or size > self._captured[key]["size"]:
                    self._captured[key] = {"data": data, "size": size, "url": url}
                    print(f"  API: {key} ({size}b)")
        except Exception as e:
            if not hasattr(self, '_json_errors'):
                self._json_errors = []
            if len(self._json_errors) < 5:
                self._json_errors.append(f"{url[:80]}: {e}")

    def _get_teams(self, ev):
        name = ev[10] if len(ev) > 10 and isinstance(ev[10], str) else ""
        if not name:
            return "", ""
        parts = re.split(r'\s+vs\.?\s+', name, maxsplit=1, flags=re.IGNORECASE)
        if len(parts) == 2:
            return parts[0].strip(), parts[1].strip()
        return "", ""

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        print(f"\nTinbet Scraper")
        print(f"  sync_playwright OK, starting browser...")

        try:
            p = sync_playwright().__enter__()
        except Exception as e:
            print(f"  Error playwright: {e}")
            return 0

        proxy_cfg = get_proxy()
        try:
            browser = p.chromium.launch(
                headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
                args=["--disable-blink-features=AutomationControlled", "--no-sandbox",
                      "--disable-dev-shm-usage", "--disable-gpu"],
                proxy=proxy_cfg,
            )
            print("  Browser launched OK")
        except Exception as e:
            print(f"  Error launching browser: {e}")
            return 0

        ctx = create_stealth_context(browser)
        page = ctx.new_page()
        page.set_default_timeout(90000)
        page.on("response", self._on_response)

        print("  Navegando al sportsbook...")
        try:
            page.goto(URL, wait_until="domcontentloaded", timeout=60000)
        except Exception as e:
            print(f"  Error navegando: {e}")

        time.sleep(8)
        for _ in range(8):
            try:
                page.evaluate("window.scrollBy(0, 500)")
                time.sleep(1.0)
            except Exception:
                pass

        try:
            page.wait_for_load_state('networkidle', timeout=25000)
        except Exception:
            pass

        time.sleep(4)

        print(f"  APIs capturadas: {len(self._captured)}")
        if hasattr(self, '_total_responses'):
            print(f"  Total respuestas: {self._total_responses}, fssb.io: {self._fssb_responses}")
            if hasattr(self, '_non_json'):
                print(f"  Non-JSON responses: {self._non_json}")
            if hasattr(self, '_json_errors'):
                print(f"  JSON errors: {len(self._json_errors)}")
                for e in self._json_errors[:5]:
                    print(f"    {e}")
        if hasattr(self, '_unmatched_fssb'):
            print(f"  URLs fssb.io sin match ({len(self._unmatched_fssb)}):")
            for u in self._unmatched_fssb[:10]:
                print(f"    {u}")

        total = 0
        for key, api_data in self._captured.items():
            data = api_data["data"]
            url = api_data["url"]
            if "eventUpdates" in url or "events/v2" in url:
                total += self._process_event_updates(data)
            elif "markets" in url:
                total += self._process_markets_api(data)
            elif "events" in url:
                total += self._process_featured_events(data)

        if total == 0 and dom_fallback_habilitado():
            print("  Sin datos via API, intentando DOM...")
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

    def _process_events(self, data):
        total = 0
        if not isinstance(data, dict):
            return 0

        events = data.get("data", [])
        if not isinstance(events, list):
            return 0

        print(f"  Eventos recibidos: {len(events)}")
        _rejected_count = [0]

        seen_keys = set()
        batch = []

        for ev in events:
            if not isinstance(ev, list) or len(ev) < 20:
                continue

            sport_id = ev[3] if len(ev) > 3 and isinstance(ev[3], str) else ""
            if sport_id != FOOTBALL_SPORT_ID:
                continue

            league = str(ev[2] if len(ev) > 2 and ev[2] else "")
            event_name = ev[10] if len(ev) > 10 and isinstance(ev[10], str) else ""
            is_live = bool(ev[13]) if len(ev) > 13 else False

            if not event_name:
                continue
            home, away = self._get_teams(ev)
            if not home or not away:
                continue

            markets = ev[19] if len(ev) > 19 and isinstance(ev[19], list) else []
            if not markets:
                continue

            for mkt in markets:
                if not isinstance(mkt, list) or len(mkt) < 8:
                    continue

                mkt_name = str(mkt[1] if len(mkt) > 1 else "")
                type_info = mkt[3] if len(mkt) > 3 else []
                type_code = str(type_info[0]) if isinstance(type_info, list) and len(type_info) > 0 else ""

                mercado = _detectar_mercado(type_code, mkt_name)
                if not mercado:
                    _rejected_count[0] += 1
                    if _rejected_count[0] <= 10:
                        print(f"  [debug] rejected: type_code={type_code} name={mkt_name[:40]}")
                    continue

                selections = mkt[7] if len(mkt) > 7 and isinstance(mkt[7], list) else []
                if len(selections) < 2:
                    continue

                odds_list = []
                for sel in selections:
                    if not isinstance(sel, list) or len(sel) < 5:
                        continue

                    if _is_suspended_or_unavailable(sel):
                        continue

                    price = sel[4]
                    if not 1.01 <= price <= 50:
                        continue

                    sel_name = _get_sel_name(sel, event_name)
                    odds_list.append({"name": sel_name, "odds": float(price)})

                if len(odds_list) < 2:
                    continue

                key = f"{event_name}|{mercado}|{odds_list[0]['odds']}"
                if key in seen_keys:
                    continue
                seen_keys.add(key)

                for sel in odds_list:
                    d = {
                        "deporte": "Futbol",
                        "casa": "Tinbet",
                        "liga": league,
                        "fecha_hora": "",
                        "es_pre_live": not is_live,
                        "url_completa": URL,
                        "timestamp": datetime.now().isoformat(),
                        "evento": event_name,
                        "mercado": mercado,
                        "tipo_mercado": mercado,
                        "cuota": sel["odds"],
                        "seleccion": sel["name"],
                    }
                    batch.append(d)
                    total += 1

        if batch:
            from utils.utils import enviar_oportunidades_batch
            enviar_oportunidades_batch(batch)
            print(f"  Enviados {total} odds no-1X2")

        print(f"  Mercados rechazados: {_rejected_count[0]}")
        return total

    def _process_event_updates(self, data):
        total = 0
        events = data.get("data", []) if isinstance(data, dict) else data if isinstance(data, list) else []
        if not events:
            return 0

        print(f"  EventUpdates: {len(events)} eventos")
        batch = []
        seen = set()

        for ev in events:
            if not isinstance(ev, list) or len(ev) < 20:
                continue

            sport_id = str(ev[3]) if len(ev) > 3 else ""
            if sport_id != FOOTBALL_SPORT_ID:
                continue

            league = str(ev[2]) if len(ev) > 2 else ""
            event_name = ev[10] if len(ev) > 10 and isinstance(ev[10], str) else ""
            is_live = bool(ev[13]) if len(ev) > 13 else False

            teams_raw = ev[8] if len(ev) > 8 and isinstance(ev[8], list) else []
            if len(teams_raw) < 2:
                continue
            home = str(teams_raw[0][1].get("ES", "")) if isinstance(teams_raw[0], list) and len(teams_raw[0]) > 1 and isinstance(teams_raw[0][1], dict) else ""
            away = str(teams_raw[1][1].get("ES", "")) if isinstance(teams_raw[1], list) and len(teams_raw[1]) > 1 and isinstance(teams_raw[1][1], dict) else ""
            if not home or not away:
                continue

            full_name = f"{home} vs {away}"

            markets = ev[19] if len(ev) > 19 and isinstance(ev[19], list) else []
            for mkt in markets:
                if not isinstance(mkt, list) or len(mkt) < 8:
                    continue

                mkt_name = str(mkt[1]) if len(mkt) > 1 else ""
                type_info = mkt[3] if len(mkt) > 3 else []
                type_code = str(type_info[0]) if isinstance(type_info, list) and len(type_info) > 0 else ""

                mercado = _detectar_mercado(type_code, mkt_name)
                if not mercado:
                    continue

                selections = mkt[7] if len(mkt) > 7 and isinstance(mkt[7], list) else []
                if len(selections) < 2:
                    continue

                odds_list = []
                for sel in selections:
                    if not isinstance(sel, list) or len(sel) < 5:
                        continue
                    if _is_suspended_or_unavailable(sel):
                        continue
                    price = sel[4]
                    if not 1.01 <= price <= 50:
                        continue
                    sel_name = _get_sel_name(sel, full_name)
                    odds_list.append({"name": sel_name, "odds": float(price)})

                if len(odds_list) < 2:
                    continue

                key = f"{full_name}|{mercado}|{odds_list[0]['odds']}"
                if key in seen:
                    continue
                seen.add(key)

                for sel in odds_list:
                    d = {
                        "deporte": "Futbol", "casa": "Tinbet", "liga": league,
                        "fecha_hora": "", "es_pre_live": not is_live,
                        "url_completa": URL, "timestamp": datetime.now().isoformat(),
                        "evento": full_name, "mercado": mercado,
                        "tipo_mercado": mercado, "cuota": sel["odds"],
                        "seleccion": sel["name"],
                    }
                    batch.append(d)
                    total += 1

        if batch:
            from utils.utils import enviar_oportunidades_batch
            enviar_oportunidades_batch(batch)
            print(f"  EventUpdates: {total} odds enviadas")
        return total

    def _process_markets_api(self, data):
        total = 0
        if not isinstance(data, list):
            return 0

        print(f"  MarketsAPI: {len(data)} eventos")
        batch = []
        seen = set()

        for item in data:
            if not isinstance(item, dict):
                continue

            event_id = str(item.get("id", ""))
            event_info = item.get("event", {})
            if isinstance(event_info, dict):
                event_name = event_info.get("EventName", event_info.get("BetslipLine", ""))
                league = event_info.get("LeagueName", "")
                is_live = event_info.get("IsLive", False)
            else:
                event_name = ""
                league = ""
                is_live = False

            if not event_name:
                rivals = item.get("rivals", [])
                if isinstance(rivals, list) and len(rivals) >= 2:
                    event_name = f"{rivals[0]} vs {rivals[1]}"

            if not event_name:
                continue

            markets = item.get("markets", [])
            for mkt in markets:
                if not isinstance(mkt, dict):
                    continue

                mkt_name = mkt.get("MarketName", mkt.get("name", ""))
                type_code = mkt.get("typeCode", mkt.get("TypeCode", ""))

                mercado = _detectar_mercado(str(type_code), str(mkt_name))
                if not mercado:
                    mercado = detectar(str(mkt_name), casa="Tinbet")
                    if mercado:
                        mercado = mercado[0]
                    else:
                        continue

                selections = mkt.get("Selections", mkt.get("selections", []))
                if not isinstance(selections, list) or len(selections) < 2:
                    continue

                odds_list = []
                for sel in selections:
                    if not isinstance(sel, dict):
                        continue
                    price = sel.get("price", sel.get("startPrice", 0))
                    try:
                        price = float(price)
                    except (ValueError, TypeError):
                        continue
                    if not 1.01 <= price <= 50:
                        continue
                    name = sel.get("name", sel.get("participantName", "Opcion"))
                    odds_list.append({"name": str(name), "odds": price})

                if len(odds_list) < 2:
                    continue

                key = f"{event_name}|{mercado}|{odds_list[0]['odds']}"
                if key in seen:
                    continue
                seen.add(key)

                for sel in odds_list:
                    d = {
                        "deporte": "Futbol", "casa": "Tinbet", "liga": league,
                        "fecha_hora": "", "es_pre_live": not is_live,
                        "url_completa": URL, "timestamp": datetime.now().isoformat(),
                        "evento": event_name, "mercado": mercado,
                        "tipo_mercado": mercado, "cuota": sel["odds"],
                        "seleccion": sel["name"],
                    }
                    batch.append(d)
                    total += 1

        if batch:
            from utils.utils import enviar_oportunidades_batch
            enviar_oportunidades_batch(batch)
            print(f"  MarketsAPI: {total} odds enviadas")
        return total

    def _process_featured_events(self, data):
        total = 0
        if not isinstance(data, list):
            return 0

        print(f"  FeaturedEvents: {len(data)} items")
        batch = []
        seen = set()

        for item in data:
            if not isinstance(item, dict):
                continue
            event = item.get("event", {})
            if not isinstance(event, dict):
                continue

            event_name = event.get("EventName", event.get("BetslipLine", ""))
            if not event_name:
                continue

            league = event.get("LeagueName", "")
            is_live = event.get("IsLive", False)
            event_id = str(event.get("_id", ""))

            markets = item.get("markets", [])
            if not isinstance(markets, list):
                continue

            for mkt in markets:
                if not isinstance(mkt, dict):
                    continue

                mkt_name = mkt.get("MarketName", mkt.get("name", ""))
                type_code = mkt.get("typeCode", mkt.get("TypeCode", ""))

                mercado = _detectar_mercado(str(type_code), str(mkt_name))
                if not mercado:
                    continue

                selections = mkt.get("Selections", mkt.get("selections", []))
                if not isinstance(selections, list) or len(selections) < 2:
                    continue

                odds_list = []
                for sel in selections:
                    if not isinstance(sel, dict):
                        continue
                    price = sel.get("price", sel.get("startPrice", 0))
                    try:
                        price = float(price)
                    except (ValueError, TypeError):
                        continue
                    if not 1.01 <= price <= 50:
                        continue
                    name = sel.get("name", sel.get("participantName", "Opcion"))
                    odds_list.append({"name": str(name), "odds": price})

                if len(odds_list) < 2:
                    continue

                key = f"{event_name}|{mercado}|{odds_list[0]['odds']}"
                if key in seen:
                    continue
                seen.add(key)

                for sel in odds_list:
                    d = {
                        "deporte": "Futbol", "casa": "Tinbet", "liga": league,
                        "fecha_hora": "", "es_pre_live": not is_live,
                        "url_completa": URL, "timestamp": datetime.now().isoformat(),
                        "evento": event_name, "mercado": mercado,
                        "tipo_mercado": mercado, "cuota": sel["odds"],
                        "seleccion": sel["name"],
                    }
                    batch.append(d)
                    total += 1

        if batch:
            from utils.utils import enviar_oportunidades_batch
            enviar_oportunidades_batch(batch)
            print(f"  FeaturedEvents: {total} odds enviadas")
        return total

    def _extract_from_dom(self, page):
        total = 0
        try:
            js = """
            () => {
                const nums = [];
                const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT, null, false);
                let node;
                while (node = walker.nextNode()) {
                    const t = node.textContent.trim();
                    if (/^\\d+\\.\\d+$/.test(t)) {
                        const v = parseFloat(t);
                        if (v > 1.01 && v < 50) {
                            let ctx = '';
                            let el = node.parentElement;
                            for (let i = 0; i < 10; i++) {
                                if (!el) break;
                                ctx = el.textContent.trim().substring(0, 500) + ' ||| ' + ctx;
                                el = el.parentElement;
                            }
                            nums.push({val: t, ctx: ctx.substring(0, 800)});
                        }
                    }
                }
                return nums;
            }
            """
            raw = page.evaluate(js)
            print(f"  [DOM] {len(raw)} numeros encontrados")

            from core.market_mapping import detectar
            seen = set()
            for item in raw:
                odds_val = float(item["val"])
                ctx = re.sub(r'\s+', ' ', item.get("ctx", ""))

                m = re.search(r'(.+?)\s+vs\.?\s+(.+?)(?:\s+\d{1,2}:\d{2}|\s+\d+-\d+|\s+\d+\s)', ctx, re.IGNORECASE)
                if not m:
                    continue
                p1 = m.group(1).strip()
                p2 = m.group(2).strip()
                if not p1 or not p2 or len(p1) < 2 or len(p2) < 2:
                    continue

                mercado = None
                for type_name in ["Goles - Mas/Menos", "Ambos Equipos Anotan", "Handicap Asiatico",
                                   "Doble Oportunidad", "1X2"]:
                    norm_type = type_name.lower()
                    if norm_type in ctx.lower():
                        if type_name == "1X2":
                            mercado = None
                        else:
                            mercado = type_name
                        break

                if not mercado:
                    continue

                key = f"{p1}|{p2}|{mercado}|{odds_val}"
                if key in seen:
                    continue
                seen.add(key)

                d = {
                    "deporte": "Futbol", "casa": "Tinbet", "liga": "",
                    "fecha_hora": "", "es_pre_live": True,
                    "url_completa": URL, "timestamp": datetime.now().isoformat(),
                    "evento": f"{p1} vs {p2}", "mercado": mercado,
                    "tipo_mercado": mercado, "cuota": odds_val,
                    "seleccion": "Opcion",
                }
                enviar_oportunidad(d)
                total += 1

            print(f"  DOM odds: {total}")
        except Exception as e:
            print(f"  Error DOM: {e}")
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = TinbetScraper()
    s.ejecutar_scraping()
