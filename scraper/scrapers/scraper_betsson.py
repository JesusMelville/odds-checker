import re, requests, time, os, json
from datetime import datetime

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    sync_playwright = None

from utils.utils import enviar_oportunidad, enviar_oportunidades_batch
from core.market_mapping import detectar, get_unidad
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import random_delay, navigate_with_warmup


BETSSON_URL = "https://www.betsson.pe/es/apuestas-deportivas/futbol"

BETSSON_MARKET_MAP = {
    "Over/Under": "Goles - Mas/Menos",
    "Goals Over/Under": "Goles - Mas/Menos",
    "Total Goals": "Goles - Mas/Menos",
    "1st Half Over/Under": "Goles 1er Tiempo - Mas/Menos",
    "Half Time Over/Under": "Goles 1er Tiempo - Mas/Menos",
    "2nd Half Over/Under": "Goles 2do Tiempo - Mas/Menos",
    "Corners Over/Under": "Tiros de Esquina - Mas/Menos",
    "Asian Corners": "Tiros de Esquina Asiatico - Mas/Menos",
    "1st Half Corners Over/Under": "Tiros de Esquina 1er Tiempo - Mas/Menos",
    "2nd Half Corners Over/Under": "Tiros de Esquina 2do Tiempo - Mas/Menos",
    "Cards Over/Under": "Tarjetas - Mas/Menos",
    "1st Half Cards Over/Under": "Tarjetas 1er Tiempo - Mas/Menos",
    "2nd Half Cards Over/Under": "Tarjetas 2do Tiempo - Mas/Menos",
    "Red Cards Over/Under": "Tarjetas Rojas - Mas/Menos",
    "Shots on Target Over/Under": "Tiros al Arco - Mas/Menos",
    "Fouls Over/Under": "Faltas - Mas/Menos",
    "Asian Handicap": "Handicap Asiatico",
    "1X2": "1X2",
    "Both Teams To Score": "Ambos Equipos Anotan",
    "BTTS": "Ambos Equipos Anotan",
    "Draw No Bet": "Apuesta Sin Empate",
    "Double Chance": "Doble Oportunidad",
}

SIDE_PATTERNS_OVER = re.compile(r'\b(over|m[áa]s|m[aá]s de|over\s)', re.IGNORECASE)
SIDE_PATTERNS_UNDER = re.compile(r'\b(under|menos|menos de|under\s)', re.IGNORECASE)


from core.normalization import normalize_text


def _detectar_mercado(raw_name):
    res = detectar(raw_name, casa="Betsson")
    if res:
        return res[0]
    norm = normalize_text(raw_name)
    for betsson_key, canonical in BETSSON_MARKET_MAP.items():
        if normalize_text(betsson_key) in norm:
            return canonical
    return None


def _is_over(sel_name):
    return bool(SIDE_PATTERNS_OVER.search(sel_name))


def _is_under(sel_name):
    return bool(SIDE_PATTERNS_UNDER.search(sel_name))


def _extract_line(sel_name):
    m = re.search(r'(\d+\.?\d*)', sel_name)
    return round(float(m.group(1)), 2) if m else None


EXTRACT_ODDS_JS = """
() => {
    const results = [];
    const seenNumbers = new Set();
    
    function getAllText(root) {
        let texts = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
        let node;
        while (node = walker.nextNode()) {
            const text = node.textContent.trim();
            if (text.length > 0) texts.push(text);
        }
        root.querySelectorAll('*').forEach(el => {
            if (el.shadowRoot) {
                texts = texts.concat(getAllText(el.shadowRoot));
            }
        });
        return texts;
    }

    function findOddsInElements(root, depth) {
        if (depth > 6) return [];
        let odds = [];
        const tags = ['button', 'a', 'span', 'div', 'label'];
        for (const tag of tags) {
            root.querySelectorAll(tag).forEach(el => {
                const t = el.textContent.trim();
                if (/^\\d+\\.\\d+$/.test(t)) {
                    const val = parseFloat(t);
                    if (val > 1.0 && val < 50 && !seenNumbers.has(val + t)) {
                        seenNumbers.add(val + t);
                        let ctx = '';
                        let p = el.parentElement;
                        for (let i = 0; i < 8; i++) {
                            if (!p) break;
                            ctx = p.textContent.trim().substring(0, 250) + ' ||| ' + ctx;
                            p = p.parentElement;
                        }
                        odds.push({text: t, context: ctx.substring(0, 500)});
                    }
                }
            });
        }
        root.querySelectorAll('*').forEach(el => {
            if (el.shadowRoot) {
                odds = odds.concat(findOddsInElements(el.shadowRoot, depth + 1));
            }
        });
        return odds;
    }
    
    // 1) Try to extract data from window global
    const globalData = {};
    if (window.__INITIAL_STATE__) globalData.__INITIAL_STATE__ = JSON.stringify(window.__INITIAL_STATE__).substring(0, 5000);
    if (window.__DATA__) globalData.__DATA__ = JSON.stringify(window.__DATA__).substring(0, 5000);
    if (window.__NUXT__) globalData.__NUXT__ = JSON.stringify(window.__NUXT__).substring(0, 5000);
    results.push({header: 'global_state', oddsCount: Object.keys(globalData).length, oddsData: globalData});

    // 2) Shadow hosts info
    const shadowHosts = [];
    document.querySelectorAll('*').forEach(el => {
        if (el.shadowRoot) {
            shadowHosts.push({
                tag: el.tagName,
                class: el.className || '',
                childCount: el.shadowRoot.childElementCount,
                innerTextSample: el.shadowRoot.textContent.substring(0, 200)
            });
        }
    });
    results.push({header: 'shadow_hosts', oddsCount: shadowHosts.length, oddsData: shadowHosts});

    // 3) Find odds in all elements
    const elementOdds = findOddsInElements(document, 0);
    results.push({header: 'text_numbers', oddsCount: elementOdds.length, oddsData: elementOdds.slice(0, 120)});

    // 4) vs pairs from text
    const allTexts = getAllText(document);
    const textBlob = allTexts.join(' ');
    const vsMatches = textBlob.match(/[^\\n]{3,50}\\s+vs\\.?\\s+[^\\n]{3,50}/gi) || [];
    const vsPairs = vsMatches.map(m => m.substring(0, 120));
    results.push({header: 'vs_pairs', oddsCount: vsPairs.length, oddsData: vsPairs.slice(0, 30)});
    
    return results;
}
"""


class BetssonScraper:
    def __init__(self):
        self._captured_responses = []
        self._debug_count = 0

    def _on_response(self, response):
        url = response.url.lower()
        if response.status != 200:
            return
        if any(k in url for k in ['/api/sb/', 'offering', 'routedata', 'events', 'markets',
                                   'eventlist', 'sportsbook', 'sb/v1', 'sb/ui-api']):
            try:
                data = response.json()
                size = len(str(data))
                if size > 500:
                    self._captured_responses.append(data)
                    if self._debug_count < 5:
                        print(f"  [INTERCEPT] {response.url[:150]}... ({size} bytes)")
                        print(f"    keys={list(data.keys())[:8]}")
                        if self._debug_count == 0:
                            # Print structure sample
                            sample = str(data)[:600]
                            print(f"    sample: {sample}")
                        self._debug_count += 1
            except Exception:
                pass

    def _scrape_via_intercept(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return []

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
        page = ctx.new_page()
        page.set_default_timeout(60000)
        page.on("response", self._on_response)

        print("  Navegando a Betsson...")
        try:
            page.goto(BETSSON_URL, wait_until="domcontentloaded", timeout=45000)
        except Exception as e:
            print(f"  Error navegando: {e}")

        random_delay(3.0, 5.0)

        try:
            accept_btn = page.locator('button:has-text("Aceptar todas las cookies")')
            if accept_btn.count() > 0:
                accept_btn.first.click()
                print("  Cookies aceptadas")
                random_delay(2.0, 3.0)
        except Exception as e:
            print(f"  No se pudo aceptar cookies: {e}")

        random_delay(3.0, 5.0)

        try:
            page.wait_for_load_state('networkidle', timeout=30000)
        except Exception:
            pass

        # Scroll para cargar mas partidos
        for i in range(8):
            try:
                page.evaluate("window.scrollBy(0, 600)")
                random_delay(1.0, 1.5)
            except Exception:
                pass

        try:
            page.evaluate("window.scrollTo(0, 0)")
            random_delay(1.0, 1.5)
        except Exception:
            pass

        random_delay(2.0, 3.0)

        print(f"  Responses capturadas: {len(self._captured_responses)}")

        # 1) Try API-based extraction first
        events = self._parse_api_responses()
        if not events:
            print("  API parsing no dio resultados, usando DOM...")
            events = self._extract_from_dom_and_api(page)

        try:
            page.close()
            browser.close()
        except Exception:
            pass

        return events

    def _extract_events_recursive(self, data_nodes, event_map):
        """Recursively extract events from nested structures like items.categories[].children[].events[]"""
        if isinstance(data_nodes, dict):
            data_nodes = [data_nodes]
        if not isinstance(data_nodes, list):
            return
        for node in data_nodes:
            if not isinstance(node, dict):
                continue
            # Check if this node is an event
            global_id = node.get("globalId") or node.get("id") or ""
            participants = node.get("participants") or node.get("competitors") or []
            if global_id:
                names = [p.get("name","") or p.get("title","") for p in (participants or []) if isinstance(p, dict)]
                name = " vs ".join(names) or node.get("name") or ""
                if name.strip() == "vs" or name.strip() == "":
                    name = ""
                if not name:
                    slug = node.get("slug","")
                    if slug and ("-" in slug or "_" in slug or "/" in slug):
                        name = slug.replace("-"," ").replace("_"," ").replace("/"," ").title()
                    elif slug:
                        name = slug
                if not name:
                    name = str(global_id)
                if name:
                    eid = str(global_id)
                    if eid in event_map and event_map[eid]["name"].startswith("f-"):
                        event_map[eid]["name"] = name
                        event_map[eid]["evento"] = name
                    elif eid not in event_map:
                        event_map[eid] = {"name": name, "evento": name, "id": eid, "markets": [], "_markets": {}}
                    return  # No need to recurse into event children
            # Recurse into children/events/data collections
            for key in ("children", "events", "categories", "regions", "items", "data"):
                child = node.get(key)
                if child is not None:
                    self._extract_events_recursive(child, event_map)

    def _parse_api_responses(self):
        events = []
        event_map = {}
        selection_lists = []

        for resp in self._captured_responses:
            if not isinstance(resp, dict):
                continue
            data = resp.get("data", resp)
            if isinstance(data, dict) and "data" in data:
                data = data["data"]
            if isinstance(data, dict) and "referenceId" in data:
                data = data.get("data", data)
            if not isinstance(data, dict):
                continue

            # Collect selections from both formats
            sl_arr = data.get("selections") if isinstance(data.get("selections"), list) else None
            mk_sel_arr = data.get("marketSelections") if isinstance(data.get("marketSelections"), list) else None
            if sl_arr:
                selection_lists.extend(sl_arr)
            if mk_sel_arr:
                selection_lists.extend(mk_sel_arr)
                pass  # marketSelections collected

            # Collect events (process BEFORE markets so names are set first)
            ev_arr = data.get("events") if isinstance(data.get("events"), list) else None
            if ev_arr:
                for e in ev_arr:
                    if not isinstance(e, dict):
                        continue
                    raw_eid = str(e.get("globalId") or e.get("id") or e.get("eventId") or e.get("nodeIdentifier") or "")
                    if not raw_eid:
                        continue
                    # Normalize ID: extract short f-ID from full ID like "event.1.37.30899.f-XYZ"
                    eid = raw_eid
                    if ".f-" in raw_eid:
                        fidx = raw_eid.rindex(".f-")
                        short_eid = raw_eid[fidx+1:]  # "f-XYZ"
                    else:
                        short_eid = raw_eid
                    participants = e.get("participants") or e.get("competitors") or []
                    names = [p.get("name","") or p.get("title","") for p in (participants or []) if isinstance(p, dict)]
                    name = " vs ".join(names) or e.get("name") or ""
                    if name.strip() == "vs" or name.strip() == "":
                        name = ""
                    if not name:
                        slug = e.get("slug","")
                        if slug and ("-" in slug or "_" in slug or "/" in slug):
                            name = slug.replace("-"," ").replace("_"," ").replace("/"," ").title()
                        elif slug:
                            name = slug
                    if not name:
                        name = short_eid
                    # Store under both short ID and raw ID
                    for store_id in (short_eid, raw_eid):
                        if store_id in event_map and event_map[store_id]["name"].startswith("f-"):
                            event_map[store_id]["name"] = name
                            event_map[store_id]["evento"] = name
                        elif store_id not in event_map:
                            event_map[store_id] = {"name": name, "evento": name, "id": store_id, "markets": [], "_markets": {}}

            # Also extract events from nested structures (categories/v2 etc.)
            self._extract_events_recursive(data, event_map)

            # Collect markets
            mk_arr = data.get("markets") if isinstance(data.get("markets"), list) else None
            if mk_arr:
                for m in mk_arr:
                    if not isinstance(m, dict):
                        continue
                    mid = str(m.get("id") or m.get("marketId") or "")
                    eid = str(m.get("eventId") or "")
                    tid = str(m.get("marketTemplateId") or "")
                    bdesc = m.get("betGroupDescription") or ""
                    lv = m.get("lineValue") or m.get("lineValueRaw") or ""
                    mname = bdesc or tid or m.get("helpText") or m.get("name") or m.get("marketName") or ""
                    if lv and mname:
                        mname = f"{mname} {lv}"
                    if eid and mname and mid:
                        mk_eid = eid
                        if ".f-" in eid:
                            mk_eid = "f-" + eid.split(".f-")[-1]
                        event_map.setdefault(eid, {"name": eid, "evento": eid, "id": eid, "markets": []})
                        event_map[eid].setdefault("_markets", {})[mid] = mname
                        if mk_eid != eid:
                            event_map.setdefault(mk_eid, {"name": mk_eid, "evento": mk_eid, "id": mk_eid, "markets": []})
                            event_map[mk_eid].setdefault("_markets", {})[mid] = mname

            # Also check widgets
            widgets = data.get("widgets")
            if isinstance(widgets, list):
                for w in widgets:
                    if not isinstance(w, dict):
                        continue
                    wd = w.get("data")
                    if not isinstance(wd, dict):
                        continue
                    wev = wd.get("events") if isinstance(wd.get("events"), list) else None
                    wmk = wd.get("markets") if isinstance(wd.get("markets"), list) else None
                    wsl = wd.get("selections") if isinstance(wd.get("selections"), list) else None
                    if wev:
                        for e in wev:
                            if not isinstance(e, dict):
                                continue
                            raw_eid = str(e.get("globalId") or e.get("id") or "")
                            if not raw_eid:
                                continue
                            eid = raw_eid
                            if ".f-" in raw_eid:
                                fidx = raw_eid.rindex(".f-")
                                short_eid = raw_eid[fidx+1:]
                            else:
                                short_eid = raw_eid
                            participants = e.get("participants") or e.get("competitors") or []
                            names = [p.get("name","") or p.get("title","") for p in (participants or []) if isinstance(p, dict)]
                            name = " vs ".join(names) or e.get("name") or ""
                            if name.strip() == "vs" or name.strip() == "":
                                name = ""
                            if not name:
                                slug = e.get("slug","")
                                if slug and ("-" in slug or "_" in slug or "/" in slug):
                                    name = slug.replace("-"," ").replace("_"," ").replace("/"," ").title()
                                elif slug:
                                    name = slug
                            if not name:
                                name = short_eid
                            for store_id in (short_eid, raw_eid):
                                if store_id in event_map and event_map[store_id]["name"].startswith("f-"):
                                    event_map[store_id]["name"] = name
                                    event_map[store_id]["evento"] = name
                                elif store_id not in event_map:
                                    event_map[store_id] = {"name": name, "evento": name, "id": store_id, "markets": [], "_markets": {}}
                    if wmk:
                        for m in wmk:
                            if not isinstance(m, dict):
                                continue
                            mid = str(m.get("id") or m.get("marketId") or "")
                            eid = str(m.get("eventId") or "")
                            tid = str(m.get("marketTemplateId") or "")
                            bdesc = m.get("betGroupDescription") or ""
                            lv = m.get("lineValue") or m.get("lineValueRaw") or ""
                            mname = bdesc or tid or m.get("helpText") or m.get("name") or m.get("marketName") or ""
                            if lv and mname:
                                mname = f"{mname} {lv}"
                            if eid and mname and mid:
                                # Normalize eventId (market might use short f-ID, event uses full ID)
                                mk_eid = eid
                                if ".f-" in eid:
                                    mk_eid = "f-" + eid.split(".f-")[-1]
                                if mk_eid != eid:
                                    event_map.setdefault(mk_eid, {"name": mk_eid, "evento": mk_eid, "id": mk_eid, "markets": []})
                                event_map.setdefault(eid, {"name": eid, "evento": eid, "id": eid, "markets": []})
                                event_map[eid].setdefault("_markets", {})[mid] = mname
                                if mk_eid != eid:
                                    event_map[mk_eid].setdefault("_markets", {})[mid] = mname
                    if wsl:
                        selection_lists.extend(wsl)

        # Process selections: attach directly to events using marketId or composite ID
        for sel in selection_lists:
            if not isinstance(sel, dict):
                continue
            mid = str(sel.get("marketId") or sel.get("market_id") or sel.get("_id") or "")
            sname = (sel.get("label") or sel.get("participantLabel") or sel.get("alternateLabel") or
                     sel.get("name") or sel.get("selectionName") or sel.get("description") or
                     sel.get("title") or "")
            price = sel.get("odds") or sel.get("price") or sel.get("decimal") or sel.get("decimalOdds") or 0
            if isinstance(price, dict):
                price = price.get("decimal") or price.get("value") or price.get("american") or 0
            try:
                fv = float(price)
            except (ValueError, TypeError):
                continue
            if not (1.01 <= fv <= 50.0):
                continue

            # Extract eventId from mid
            parts = mid.split("-")
            ev_from_mid = ""
            if len(parts) >= 3 and parts[1] == "f":
                # Format: m-f-{eventId}-{template}-{line}
                ev_from_mid = f"f-{parts[2]}"
            elif len(parts) >= 2 and parts[0] == "m":
                # Hash format, look up in market_map
                pass

            if not sname:
                continue

            # Try to find which event this selection belongs to
            target_event = None
            target_market_name = ""

            # Method 1: look up marketId in event market maps
            for evid, ev in event_map.items():
                ev_markets = ev.get("_markets", {})
                if mid in ev_markets:
                    target_event = ev
                    target_market_name = ev_markets[mid]
                    break

            # Method 2: use extracted event ID from composite mid
            if not target_event and ev_from_mid:
                if ev_from_mid not in event_map:
                    event_map[ev_from_mid] = {"name": ev_from_mid, "evento": ev_from_mid, "id": ev_from_mid, "markets": []}
                target_event = event_map[ev_from_mid]
                # Try to derive market name from the rest of mid
                if len(parts) >= 5:
                    template_part = "-".join(parts[3:-1])
                    line_part = parts[-1]
                    target_market_name = f"{template_part} {line_part}" if line_part else template_part
                elif len(parts) >= 4:
                    target_market_name = parts[3]
                else:
                    target_market_name = f"Market {parts[-1]}" if len(parts) > 2 else "Market"

            # Method 3: derive market from selection name
            if not target_market_name:
                if any(w in sname.upper() for w in ["OVER", "UNDER", "MAS", "MENOS"]):
                    target_market_name = "Goles - Mas/Menos"
                elif any(w in sname.upper() for w in ["HOME", "AWAY", "LOCAL", "VISITANTE"]):
                    target_market_name = "1X2"
                elif any(w in sname.upper() for w in ["SI", "NO", "YES", "AMBOS"]):
                    target_market_name = "Ambos Equipos Anotan"
                else:
                    target_market_name = f"Market {sname[:15]}"

            if target_event:
                existing = [m for m in target_event["markets"] if m["name"] == target_market_name]
                if existing:
                    existing[0]["selections"].append({"name": sname, "odds": fv})
                else:
                    target_event["markets"].append({"name": target_market_name, "selections": [{"name": sname, "odds": fv}]})

        # Nested format fallback: search dicts with both participants AND markets/betOffers
        if not event_map:
            for resp in self._captured_responses:
                if not isinstance(resp, dict):
                    continue
                data = resp.get("data", resp)
                if isinstance(data, dict) and "data" in data:
                    data = data["data"]
                if not isinstance(data, dict):
                    continue

                def _deep_search(obj, depth=0):
                    if depth > 5 or not isinstance(obj, dict):
                        return
                    # Check if this dict has participants AND embedded markets
                    participants = obj.get("participants") or obj.get("competitors") or []
                    if isinstance(participants, list) and len(participants) >= 2:
                        names = [p.get("name","") or p.get("title","") for p in participants if isinstance(p, dict)]
                        name = " vs ".join(names)
                        if name:
                            for mk in ("markets", "betOffers", "outcomes"):
                                m = obj.get(mk)
                                if isinstance(m, list) and len(m) > 0:
                                    self._parse_single_event(obj, event_map, "")
                                    return
                    # Also check for events key at this level (for live events inside categories)
                    sub_events = obj.get("events") if isinstance(obj.get("events"), list) else None
                    if sub_events:
                        for se in sub_events:
                            if isinstance(se, dict):
                                p = se.get("participants") or se.get("competitors") or []
                                if isinstance(p, list) and len(p) >= 2:
                                    for mk in ("markets", "betOffers", "outcomes"):
                                        m = se.get(mk)
                                        if isinstance(m, list) and len(m) > 0:
                                            self._parse_single_event(se, event_map, "")
                                            break
                    for v in obj.values():
                        if isinstance(v, dict):
                            _deep_search(v, depth + 1)
                        elif isinstance(v, list):
                            for item in v:
                                if isinstance(item, dict):
                                    _deep_search(item, depth + 1)

                _deep_search(data)

        # Debug: dump first response that has events/markets/selections in some form
        if not event_map:
            print(f"  [API DEBUG] {len(self._captured_responses)} responses, scanning for structure...")
            for idx, resp in enumerate(self._captured_responses):
                if not isinstance(resp, dict):
                    continue
                data = resp.get("data", resp)
                if isinstance(data, dict) and "data" in data:
                    data = data["data"]
                if not isinstance(data, dict):
                    continue
                ev_arr = data.get("events") if isinstance(data.get("events"), list) else None
                mk_arr = data.get("markets") if isinstance(data.get("markets"), list) else None
                if ev_arr and len(ev_arr) > 0:
                    sz = len(json.dumps(resp, default=str))
                    print(f"  [API DEBUG] #{idx} {sz}b events[{len(ev_arr)}] markets[{len(mk_arr) if mk_arr else 0}]")
                    e0 = ev_arr[0]
                    print(f"    event[0] keys={list(e0.keys())[:15]}")
                    p = e0.get("participants") or e0.get("competitors") or []
                    if isinstance(p, list):
                        print(f"    participants[{len(p)}]")
                        if p and isinstance(p[0], dict):
                            print(f"    participant[0] keys={list(p[0].keys())[:8]}")
                            print(f"    participant[0] name={p[0].get('name') or p[0].get('title') or '?'}")
                    if mk_arr and len(mk_arr) > 0:
                        m0 = mk_arr[0]
                        print(f"    market[0] keys={list(m0.keys())[:12]}")
                        print(f"    market[0] name={m0.get('name') or m0.get('marketName') or '?'}")
                        print(f"    market[0] eventId={m0.get('eventId') or m0.get('event_id') or m0.get('gameId') or '?'}")
                    sel_arr = data.get("selections") or data.get("marketSelections") or []
                    if isinstance(sel_arr, list) and len(sel_arr) > 0:
                        s0 = sel_arr[0]
                        print(f"    selection[0] keys={list(s0.keys())[:12]}")
                        print(f"    selection[0] name={s0.get('name') or s0.get('selectionName') or '?'}")
                        odds_val = s0.get("odds") or s0.get("price") or s0.get("decimal") or {}
                        if isinstance(odds_val, dict):
                            print(f"    selection[0].odds keys={list(odds_val.keys())[:6]} val={odds_val.get('decimal') or odds_val.get('value') or '?'}")
                        else:
                            print(f"    selection[0].odds={odds_val}")
                    break

        # Build final event list
        for ev in event_map.values():
            if ev["markets"]:
                events.append(ev)

        print(f"  API parsing: {len(events)} eventos con mercados de {len(event_map)} eventos totales")
        for ev in events[:3]:
            print(f"    {ev['evento'][:35]:35s} -> {len(ev['markets'])} mercados ({sum(len(s) for s in [m['selections'] for m in ev['markets']])} odds)")
        return events

    def _deep_extract_events(self, obj, seen_events, depth=0):
        """Recursively search for event-like dicts in nested structures."""
        if depth > 5 or not isinstance(obj, dict):
            return
        name = obj.get("name") or obj.get("eventName") or obj.get("title") or ""
        # Check if this dict looks like an event (has teams and markets)
        if name and ("vs" in name.lower() or " - " in name):
            parts = re.split(r'\s+[-–vsVS]+\s+', name)
            if len(parts) >= 2 and len(parts[0].strip()) > 1 and len(parts[-1].strip()) > 1:
                # Has potential markets?
                for mk in ("markets", "betOffers", "outcomes"):
                    m = obj.get(mk)
                    if isinstance(m, list) and len(m) > 0:
                        self._parse_single_event(obj, seen_events, "")
                        return
        # Recurse into lists and dicts
        for v in obj.values():
            if isinstance(v, dict):
                self._deep_extract_events(v, seen_events, depth + 1)
            elif isinstance(v, list):
                for item in v:
                    if isinstance(item, dict):
                        self._deep_extract_events(item, seen_events, depth + 1)

    def _parse_single_event(self, evt, seen_events, league):
        if not isinstance(evt, dict):
            return
        name = evt.get("name") or evt.get("eventName") or evt.get("title") or evt.get("description") or ""
        parts = re.split(r'\s+[-–vsVS]+\s+', name)
        if len(parts) < 2:
            return
        p1, p2 = parts[0].strip(), parts[-1].strip()
        if len(p1) < 2 or len(p2) < 2:
            return
        event_key = f"{p1.lower()}|{p2.lower()}"

        if event_key not in seen_events:
            seen_events[event_key] = {
                "evento": f"{p1} vs {p2}",
                "equipo1": p1,
                "equipo2": p2,
                "liga": league or evt.get("league") or evt.get("championship") or "",
                "markets": [],
            }

        markets_raw = evt.get("markets") or evt.get("betOffers") or evt.get("outcomeGroups") or []
        if not isinstance(markets_raw, list):
            m = evt.get("market") or evt.get("betOffer")
            if isinstance(m, dict):
                markets_raw = [m]

        for mkt in markets_raw:
            if not isinstance(mkt, dict):
                continue
            mkt_name = mkt.get("name") or mkt.get("marketName") or mkt.get("description") or mkt.get("title") or ""
            if not mkt_name:
                continue

            selections_raw = mkt.get("selections") or mkt.get("outcomes") or mkt.get("participants") or []
            if not isinstance(selections_raw, list):
                s = mkt.get("selection") or mkt.get("outcome")
                if isinstance(s, dict):
                    selections_raw = [s]

            odds_list = []
            for sel in selections_raw:
                if not isinstance(sel, dict):
                    continue
                sel_name = sel.get("name") or sel.get("selectionName") or sel.get("description") or sel.get("title") or ""
                price = sel.get("odds") or sel.get("price") or sel.get("decimal") or sel.get("decimalOdds") or 0
                if isinstance(price, dict):
                    price = price.get("decimal") or price.get("value") or price.get("american") or 0
                try:
                    fv = float(price)
                except (ValueError, TypeError):
                    continue
                if 1.01 <= fv <= 50.0:
                    odds_list.append({"name": sel_name, "odds": fv})

            if len(odds_list) >= 2:
                seen_events[event_key]["markets"].append({
                    "name": mkt_name,
                    "selections": odds_list,
                })

    def _extract_from_dom_and_api(self, page):
        """Enhanced DOM extraction."""
        events = []

        try:
            print("  Escaneando DOM completo...")
            raw = page.evaluate(EXTRACT_ODDS_JS)
            print(f"  DOM scan: {len(raw)} items")

            for item in raw:
                header = item.get("header", "")
                odds_count = item.get("oddsCount", 0)
                odds_data = item.get("oddsData", [])

                if header == "shadow_hosts":
                    if odds_count > 0:
                        print(f"  [SHADOW] {odds_count} hosts")
                    continue
                if header == "text_numbers":
                    if odds_count > 0:
                        print(f"  [TEXT_NUMS] {odds_count} numeros")
                        events.extend(self._parse_text_numbers(odds_data))
                    continue
                if header == "vs_pairs":
                    continue

            if not events:
                html = page.content()
                events = self._extract_from_html(html)

        except Exception as e:
            print(f"  Error DOM: {e}")

        print(f"  Total eventos: {len(events)}")
        return events

    def _parse_odds_buttons(self, odds_data):
        events = []
        for btn in odds_data:
            grandparent = btn.get("grandparent", "")
            parent = btn.get("parent", "")
            context = grandparent + " " + parent

            pairs = re.findall(r'([^<]{2,50})\s+vs\.?\s+([^<]{2,50})', context, re.IGNORECASE)
            if not pairs:
                continue

            for p1, p2 in pairs:
                p1, p2 = p1.strip(), p2.strip()
                if len(p1) < 2 or len(p2) < 2:
                    continue

                full_name = f"{p1} vs {p2}"
                existing = next((e for e in events if e["evento"] == full_name), None)
                if not existing:
                    existing = {
                        "evento": full_name,
                        "equipo1": p1,
                        "equipo2": p2,
                        "liga": "",
                        "markets": [],
                    }
                    events.append(existing)

                market_info = self._extract_market_from_context(context)
                if market_info:
                    existing["markets"].append(market_info)

        return events

    def _parse_text_numbers(self, text_numbers):
        events = []
        grouped = {}

        for item in text_numbers:
            context = item.get("context", "")
            context_clean = re.sub(r'\s+', ' ', context)

            event_key = None
            p1, p2 = "", ""

            m = re.search(r'apuestas(.+?)(?:Supercuota|Esta|Empieza|Mañana|Hoy)', context_clean, re.IGNORECASE)
            if m:
                event_block = m.group(1).strip()
                m2 = re.search(r'^([A-ZÁÉÍÓÚÑ][\w\s]+?)([A-ZÁÉÍÓÚÑ][\w\s]+?)(?:\s+Supercuota|\s+Esta|\s+Empieza|\s+Mañana|\s+Hoy)', event_block)
                if m2:
                    p1 = m2.group(1).strip()
                    p2 = m2.group(2).strip()

            if not p1 or not p2:
                m = re.search(r'(\d+[KkMm]?\s+apuestas)([\w\s]+?)(?:Supercuota|Esta|Empieza|Mañana|Hoy)', context_clean, re.IGNORECASE)
                if m:
                    event_text = m.group(2).strip()
                    words = event_text.split()
                    if len(words) >= 2:
                        mid = len(words) // 2
                        p1 = " ".join(words[:mid])
                        p2 = " ".join(words[mid:])

            if not p1 or not p2:
                continue

            event_key = f"{p1.lower()}|{p2.lower()}"
            if event_key not in grouped:
                grouped[event_key] = {
                    "evento": f"{p1} vs {p2}",
                    "equipo1": p1,
                    "equipo2": p2,
                    "liga": "",
                    "markets": [],
                    "_odds": [],
                    "_context": context_clean,
                }
            grouped[event_key]["_odds"].append(float(item["text"]))

        for event_key, data in grouped.items():
            odds_list = sorted(data["_odds"])
            context = data["_context"]

            m = re.search(r'^(.+?)\s+\d', context)
            if m:
                data["liga"] = m.group(1).strip()

            market_name = None
            for betsson_key, canonical in BETSSON_MARKET_MAP.items():
                if normalize_text(betsson_key) in normalize_text(context):
                    market_name = canonical
                    break
            if not market_name:
                res = detectar(context, casa="Betsson")
                if res:
                    market_name = res[0]
            if not market_name:
                if len(odds_list) == 3:
                    market_name = "1X2"
                elif len(odds_list) >= 2:
                    market_name = "Goles - Mas/Menos"
                else:
                    market_name = "1X2"

            if len(odds_list) >= 2:
                if len(odds_list) == 3 and market_name == "1X2":
                    data["markets"].append({
                        "name": market_name,
                        "selections": [
                            {"name": data["equipo1"], "odds": odds_list[0]},
                            {"name": "Empate", "odds": odds_list[1]},
                            {"name": data["equipo2"], "odds": odds_list[2]},
                        ],
                    })
                else:
                    data["markets"].append({
                        "name": market_name,
                        "selections": [{"odds": v} for v in odds_list[:4]],
                    })

            del data["_odds"]
            del data["_context"]
            events.append(data)

        return events

    def _extract_market_from_context(self, context):
        market_name = None
        for betsson_key, canonical in BETSSON_MARKET_MAP.items():
            if normalize_text(betsson_key) in normalize_text(context):
                market_name = canonical
                break

        if not market_name:
            res = detectar(context, casa="Betsson")
            if res:
                market_name = res[0]

        if not market_name:
            return None

        odds_vals = re.findall(r'(\d+\.\d+)', context)
        valid_odds = []
        for v in odds_vals:
            fv = float(v)
            if 1.01 <= fv <= 50.0:
                valid_odds.append(fv)

        if len(valid_odds) < 2:
            return None

        return {"name": market_name, "selections": [{"odds": v} for v in valid_odds[:4]]}

    def _parse_header_with_odds(self, header, odds_texts):
        pairs = re.findall(r'([^<]{2,60})\s+vs\.?\s+([^<]{2,60})', header, re.IGNORECASE)
        if not pairs:
            return None

        p1, p2 = pairs[0][0].strip(), pairs[0][1].strip()
        if len(p1) < 2 or len(p2) < 2:
            return None

        full_name = f"{p1} vs {p2}"

        market_name = None
        for betsson_key, canonical in BETSSON_MARKET_MAP.items():
            if normalize_text(betsson_key) in normalize_text(header):
                market_name = canonical
                break
        if not market_name:
            res = detectar(header, casa="Betsson")
            if res:
                market_name = res[0]

        valid_odds = []
        for t in odds_texts:
            try:
                fv = float(t)
                if 1.01 <= fv <= 50.0:
                    valid_odds.append(fv)
            except ValueError:
                continue

        markets = []
        if market_name and len(valid_odds) >= 2:
            markets.append({"name": market_name, "selections": [{"odds": v} for v in valid_odds]})

        return {
            "evento": full_name,
            "equipo1": p1,
            "equipo2": p2,
            "liga": "",
            "markets": markets,
        }

    def _extract_from_html(self, html):
        events = []
        pairs = re.findall(r'([^<]{3,60})\s+vs\.?\s+([^<]{3,60})', html, re.IGNORECASE)
        seen = set()
        for p1, p2 in pairs:
            p1, p2 = p1.strip(), p2.strip()
            key = f"{p1.lower()}|{p2.lower()}"
            if key in seen or len(p1) < 2 or len(p2) < 2:
                continue
            seen.add(key)
            events.append({
                "evento": f"{p1} vs {p2}",
                "equipo1": p1,
                "equipo2": p2,
                "liga": "",
                "markets": [],
            })

        print(f"  HTML: {len(events)} eventos encontrados via regex")
        return events

    def _process_event_markets(self, event):
        total = 0
        batch = []
        evento = event.get("evento", "")
        liga = event.get("liga", "")
        markets = event.get("markets", [])

        base = {
            "deporte": "Futbol",
            "casa": "Betsson",
            "liga": liga,
            "fecha_hora": "",
            "es_pre_live": True,
            "url_completa": BETSSON_URL,
            "timestamp": datetime.now().isoformat(),
        }

        for mkt in markets:
            mkt_name = mkt.get("name", "") if isinstance(mkt, dict) else ""
            selections = mkt.get("selections", []) if isinstance(mkt, dict) else []

            if not mkt_name and isinstance(mkt, dict):
                mkt_name = mkt.get("marketName") or mkt.get("type") or ""

            mercado = _detectar_mercado(mkt_name)
            if not mercado:
                continue

            pairs = {}
            for sel in selections:
                if not isinstance(sel, dict):
                    continue
                sel_name = sel.get("name", "") or sel.get("label", "") or sel.get("participant", "")
                try:
                    odds = float(sel.get("odds") or sel.get("trueOdds") or sel.get("decimalOdds") or 0)
                except (ValueError, TypeError):
                    continue

                if not (1.01 <= odds <= 50.0):
                    continue

                line = _extract_line(sel_name)
                if line is None or line <= 0:
                    line = _extract_line(mkt_name)

                if line is None or line <= 0:
                    for i, sel_item in enumerate(selections):
                        if not isinstance(sel_item, dict):
                            continue
                        sn = sel_item.get("name", "") or sel_item.get("label", "") or sel_item.get("participant", "")
                        try:
                            so = float(sel_item.get("odds") or sel_item.get("trueOdds") or sel_item.get("decimalOdds") or 0)
                        except (ValueError, TypeError):
                            continue
                        if not (1.01 <= so <= 50.0):
                            continue
                        d = {
                            **base,
                            "evento": evento,
                            "mercado": mercado,
                            "tipo_mercado": mercado,
                            "cuota": so,
                            "seleccion": sn or f"Opcion {i+1}",
                        }
                        batch.append(d)
                        total += 1
                    continue

                if line not in pairs:
                    pairs[line] = {}

                if _is_over(sel_name):
                    pairs[line]["over"] = odds
                elif _is_under(sel_name):
                    pairs[line]["under"] = odds
                else:
                    if "over" not in pairs[line]:
                        pairs[line]["over"] = odds
                    elif "under" not in pairs[line]:
                        pairs[line]["under"] = odds

            unidad = get_unidad(mercado) or get_unidad(mercado.split(" (")[0]) or ""
            for line_val in sorted(pairs.keys()):
                p = pairs[line_val]
                if "over" not in p or "under" not in p:
                    if "over" in p:
                        d = {**base, "evento": evento, "mercado": mercado, "tipo_mercado": mercado,
                             "cuota": p["over"], "seleccion": f"Mas de {line_val} {unidad}".strip()}
                        batch.append(d); total += 1
                    elif "under" in p:
                        d = {**base, "evento": evento, "mercado": mercado, "tipo_mercado": mercado,
                             "cuota": p["under"], "seleccion": f"Menos de {line_val} {unidad}".strip()}
                        batch.append(d); total += 1
                    continue
                for odds_val, sel_label in [(p["over"], "Mas de"), (p["under"], "Menos de")]:
                    d = {
                        **base,
                        "evento": evento,
                        "mercado": mercado,
                        "tipo_mercado": mercado,
                        "cuota": odds_val,
                        "seleccion": f"{sel_label} {line_val} {unidad}".strip(),
                    }
                    print(f"  {evento[:38]:38s} {mercado:28s} {d['seleccion'][:22]:22s} {odds_val:.2f}")
                    batch.append(d)
                    total += 1

        if batch: enviar_oportunidades_batch(batch)
        return total

    def ejecutar_scraping(self):
        if sync_playwright is None:
            print("  playwright no disponible")
            return 0

        print(f"\nBetsson Scraper (Playwright intercept)")
        print(f"URL: {BETSSON_URL}")

        events = self._scrape_via_intercept()
        print(f"  Eventos encontrados: {len(events)}")

        if not events:
            print("  No se encontraron eventos")
            return 0

        total = 0
        for ev in events:
            total += self._process_event_markets(ev)

        print(f"Cuotas enviadas: {total}")
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = BetssonScraper()
    s.ejecutar_scraping()
