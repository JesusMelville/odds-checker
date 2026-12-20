import re, json, time, os
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

from utils.utils import enviar_oportunidad, enviar_oportunidades_batch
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


from core.normalization import normalize_text


def _detectar_mercado(name):
    res = detectar(name, casa="Meridianbet")
    if res:
        return res[0]
    norm = normalize_text(name)
    for key, canonical in MARKET_MAP.items():
        if normalize_text(key) in norm:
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
        if not mercado or mercado == "Doble Oportunidad":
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
            if mercado == "1X2":
                odds_list.append({"name": str(sel_name), "odds": odds, "is_1x2": True})
            elif 1.01 <= odds <= 100.0:
                odds_list.append({"name": str(sel_name), "odds": odds})

        if mercado == "1X2" and len(odds_list) >= 3:
            total += self._send_odds_1x2(full_name, league_name, odds_list)
        elif len(odds_list) >= 2:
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
                if not mercado or mercado == "Doble Oportunidad":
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
                    if mercado == "1X2":
                        odds_list.append({"name": str(sel_name), "odds": odds, "is_1x2": True})
                    elif 1.01 <= odds <= 100.0:
                        odds_list.append({"name": str(sel_name), "odds": odds})

                if mercado == "1X2" and len(odds_list) >= 3:
                    total += self._send_odds_1x2(full_name, league_name, odds_list)
                elif len(odds_list) >= 2:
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
            if not mercado or mercado == "Doble Oportunidad":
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
                if mercado == "1X2":
                    odds_list.append({"name": str(sel_name), "odds": odds, "is_1x2": True})
                elif 1.01 <= odds <= 100.0:
                    if sel_name == "1":
                        sel_name = full_name.split(" vs ")[0]
                    elif sel_name == "2":
                        sel_name = full_name.split(" vs ")[1]
                    elif sel_name == "X":
                        sel_name = "Empate"
                    odds_list.append({"name": str(sel_name), "odds": odds})

            if mercado == "1X2" and len(odds_list) >= 3:
                total += self._send_odds_1x2(full_name, league_name, odds_list)
            elif len(odds_list) >= 2:
                total += self._send_odds(full_name, league_name, mercado, odds_list)

        return total

    def _send_odds(self, full_name, league_name, mercado, odds_list):
        total = 0
        batch = []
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
            batch.append(d)
            total += 1
        if batch: enviar_oportunidades_batch(batch)
        return total

    def _send_odds_1x2(self, full_name, league_name, odds_list):
        parts = full_name.split(" vs ")
        p1 = parts[0].strip() if len(parts) > 0 else ""
        p2 = parts[1].strip() if len(parts) > 1 else ""
        base = {
            "deporte": "Futbol",
            "casa": "Meridianbet",
            "liga": str(league_name),
            "fecha_hora": "",
            "es_pre_live": True,
            "url_completa": URL,
            "timestamp": datetime.now().isoformat(),
        }
        sel_map = {}
        for sel in odds_list:
            name = sel["name"]
            odds = sel["odds"]
            if odds < 1.01:
                continue
            nl = name.lower().strip()
            if nl in ("1", "home", "ganador local", "gana local") or (p1 and normalize_text(nl) == normalize_text(p1)):
                sel_map["LOCAL"] = {"cuota": odds, "seleccion": p1 or "Local"}
            elif nl in ("x", "draw", "empate"):
                sel_map["EMPATE"] = {"cuota": odds, "seleccion": "Empate"}
            elif nl in ("2", "away", "ganador visitante", "gana visitante") or (p2 and normalize_text(nl) == normalize_text(p2)):
                sel_map["VISITANTE"] = {"cuota": odds, "seleccion": p2 or "Visitante"}
        if len(sel_map) < 3 and len(odds_list) >= 3:
            sorted_sels = sorted(odds_list, key=lambda x: x["odds"], reverse=True)
            if "LOCAL" not in sel_map:
                sel_map["LOCAL"] = {"cuota": sorted_sels[0]["odds"], "seleccion": p1 or "Local"}
            if "EMPATE" not in sel_map:
                sel_map["EMPATE"] = {"cuota": sorted_sels[1]["odds"], "seleccion": "Empate"}
            if "VISITANTE" not in sel_map:
                sel_map["VISITANTE"] = {"cuota": sorted_sels[2]["odds"], "seleccion": p2 or "Visitante"}
        if len(sel_map) < 3:
            return 0
        total = 0
        batch = []
        for key, info in sel_map.items():
            d = {
                **base,
                "evento": full_name,
                "mercado": "1X2",
                "tipo_mercado": "1X2",
                "cuota": info["cuota"],
                "seleccion": info["seleccion"],
            }
            batch.append(d)
            total += 1
            print(f"  {full_name[:40]:40s} {'1X2':30s} {info['seleccion'][:20]:20s} {info['cuota']:.2f}")
        if batch: enviar_oportunidades_batch(batch)
        return total

    def _extract_from_dom(self, page):
        total = 0
        batch = []
        try:
            js = """
            () => {
                const events = [];
                document.querySelectorAll('.c-event, [class*="c-event--"]').forEach(el => {
                    const text = el.innerText || '';
                    const lines = text.split('\\n').map(l => l.trim()).filter(Boolean);
                    if (lines.length < 5) return;

                    const teamLines = [];
                    const oddsLines = [];
                    for (const line of lines) {
                        if (/^\\d{1,2}:\\d{2}$/.test(line) || /^(Hoy|Mañana|Ayer|\\d{2}\\/\\d{2})/i.test(line) || line.startsWith('+') || /^(1X2|Total|Goles|Ambos)/i.test(line)) {
                            continue;
                        }
                        const num = parseFloat(line.replace(',', '.'));
                        if (!isNaN(num) && /^\\d+(\\.\\d+)?$/.test(line.replace(',', '.'))) {
                            oddsLines.push(num);
                        } else if (line.length > 2 && !/^\\d+$/.test(line)) {
                            teamLines.push(line);
                        }
                    }

                    if (teamLines.length >= 2 && oddsLines.length >= 3) {
                        events.push({
                            home: teamLines[0],
                            away: teamLines[1],
                            odds: oddsLines
                        });
                    }
                });
                return events;
            }
            """
            raw = page.evaluate(js)
            print(f"  [DOM] {len(raw)} partidos encontrados en Meridianbet")

            base = {
                "deporte": "Futbol", "casa": "Meridianbet", "liga": "",
                "fecha_hora": "", "es_pre_live": True,
                "url_completa": URL, "timestamp": datetime.now().isoformat(),
            }

            for ev in raw:
                home = ev["home"]
                away = ev["away"]
                full_name = f"{home} vs {away}"
                odds = ev["odds"]

                # 1X2 (odds 0, 1, 2)
                if len(odds) >= 3 and odds[0] > 1.01 and odds[1] > 1.01 and odds[2] > 1.01:
                    batch.append({
                        **base,
                        "evento": full_name,
                        "mercado": "1X2",
                        "tipo_mercado": "1X2",
                        "cuota": odds[0],
                        "seleccion": home,
                    })
                    batch.append({
                        **base,
                        "evento": full_name,
                        "mercado": "1X2",
                        "tipo_mercado": "1X2",
                        "cuota": odds[1],
                        "seleccion": "Empate",
                    })
                    batch.append({
                        **base,
                        "evento": full_name,
                        "mercado": "1X2",
                        "tipo_mercado": "1X2",
                        "cuota": odds[2],
                        "seleccion": away,
                    })
                    total += 3

                # Goles Mas/Menos (en Meridianbet el orden es: Menos, Linea, Mas)
                if len(odds) >= 6:
                    under_odd = odds[3]
                    line = odds[4]
                    over_odd = odds[5]
                    if 0.5 <= line <= 6.5 and over_odd > 1.01 and under_odd > 1.01:
                        batch.append({
                            **base,
                            "evento": full_name,
                            "mercado": "Goles - Mas/Menos",
                            "tipo_mercado": "Goles - Mas/Menos",
                            "cuota": over_odd,
                            "seleccion": f"Mas de {line}",
                        })
                        batch.append({
                            **base,
                            "evento": full_name,
                            "mercado": "Goles - Mas/Menos",
                            "tipo_mercado": "Goles - Mas/Menos",
                            "cuota": under_odd,
                            "seleccion": f"Menos de {line}",
                        })
                        total += 2

        except Exception as e:
            print(f"  Error DOM Meridianbet: {e}")

        print(f"  DOM odds enviadas: {total}")
        if batch:
            enviar_oportunidades_batch(batch)
        return total

    def _extract_from_dom_fallback(self, odds):
        total = 0
        batch = []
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
                if normalize_text(k) in normalize_text(ctx):
                    if v != "Doble Oportunidad":
                        mercado = v
                        break
            if not mercado and len(odds_list) == 3:
                mercado = "1X2"

            if not mercado:
                continue

            if mercado == "1X2" and len(odds_list) >= 3 and " vs " in data["evento"]:
                p1, p2 = data["evento"].split(" vs ", 1)
                selections = [
                    {"name": p1.strip() or "Local", "odds": odds_list[0]},
                    {"name": "Empate", "odds": odds_list[1]},
                    {"name": p2.strip() or "Visitante", "odds": odds_list[2]},
                ]
            elif len(odds_list) >= 2:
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
                    batch.append(d)
                    total += 1

        print(f"  DOM fallback odds enviadas: {total}")
        if batch: enviar_oportunidades_batch(batch)
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = MeridianbetScraper()
    s.ejecutar_scraping()
