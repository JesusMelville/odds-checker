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

URL = "https://sports.caliente.pe/es"

MARKET_KEYWORDS = {
    "goles - mas/menos": "Goles - Mas/Menos",
    "over/under": "Goles - Mas/Menos",
    "ambos equipos anotan": "Ambos Equipos Anotan",
    "btts": "Ambos Equipos Anotan",
    "doble oportunidad": "Doble Oportunidad",
    "handicap": "Handicap Asiatico",
    "total asiatico": "Handicap Asiatico",
    "esquinas": "Tiros de Esquina - Mas/Menos",
    "corners": "Tiros de Esquina - Mas/Menos",
    "tarjetas": "Tarjetas - Mas/Menos",
    "cards": "Tarjetas - Mas/Menos",
    "1ra mitad": "1a Mitad - Multigoles",
    "1er tiempo": "Goles 1er Tiempo - Mas/Menos",
    "2da mitad": "2a Mitad - Multigoles",
    "2do tiempo": "Goles 2do Tiempo - Mas/Menos",
    "intervalo": "Intervalo de Goles",
    "multigoles": "Multigoles",
    "anotadores": "Anotadores",
    "resultado": "1X2",
}

IX2_KEYWORDS = ["resultado final", "1x2", "tres vias", "tres vías", "partido", "quien ganara"]


from core.normalization import normalize_text


def _detectar_mercado_from_ctx(ctx):
    ctx_norm = normalize_text(ctx)
    for keyword, canonical in MARKET_KEYWORDS.items():
        if normalize_text(keyword) in ctx_norm:
            return canonical
    res = detectar(ctx, casa="Caliente")
    if res:
        return res[0]
    return None


def _get_event_name(container_text):
    """Extract event name from button container text."""
    m = re.search(r'(?:★\s*)?(.+?)\s+vs\.?\s+(.+?)(?:\s+★|\s+[-–]|\s+\d)', container_text, re.IGNORECASE)
    if m:
        return f"{m.group(1).strip()} vs {m.group(2).strip()}"
    return None


def _scrape_match_page(page, url_base):
    """Navigate to a match page and extract non-1X2 odds from buttons."""
    total = 0
    try:
        page.goto(url_base, wait_until="domcontentloaded", timeout=30000)
        time.sleep(4)
        try:
            page.wait_for_load_state('networkidle', timeout=15000)
        except Exception:
            pass

        js = """
        () => {
            const groups = [];
            const buttons = document.querySelectorAll('button.price');
            const marketContainers = new Map();

            buttons.forEach(btn => {
                const mktMatch = btn.className.match(/mkt-(\\d+)/);
                if (!mktMatch) return;
                const mktId = mktMatch[1];

                // Get the container with market name (go up max 12 levels)
                let container = btn.parentElement;
                let containerText = '';
                for (let i = 0; i < 12; i++) {
                    if (!container) break;
                    let cls = container.className || '';
                    containerText = container.textContent.replace(/\\s+/g, ' ').trim();
                    if (cls.includes('efav-section')) {
                        break;
                    }
                    if (!cls.includes('mkt_content') && !cls.includes('mkt-sort') &&
                        (cls.includes('offer') || cls.includes('subcategory') || cls.includes('mkt-group'))) {
                        break;
                    }
                    container = container.parentElement;
                }

                // Get decimal odds from button text
                const btnText = btn.textContent.replace(/\\s+/g, ' ').trim();
                const decimalMatch = btnText.match(/(\\d+\\.\\d+)/);
                const decimal = decimalMatch ? parseFloat(decimalMatch[1]) : 0;

                if (!marketContainers.has(mktId)) {
                    marketContainers.set(mktId, { mktId, containerText: containerText.substring(0, 500), selections: [] });
                }
                marketContainers.get(mktId).selections.push({ text: btnText.substring(0, 150), decimal });
            });

            return Array.from(marketContainers.values());
        }
        """
        groups = page.evaluate(js)
        print(f"  [Match] {len(groups)} market groups encontrados")

        event_name = None
        body_text = page.evaluate("document.body.innerText")
        m = re.search(r'(.+?)\s+vs\.?\s+(.+?)(?:\s+[-–]\s+|\s+\d|\s+-\s+\w)', body_text, re.IGNORECASE)
        if m:
            p1 = m.group(1).strip()
            p2 = m.group(2).strip()
            if len(p1) >= 2 and len(p2) >= 2 and len(p1) + len(p2) < 80:
                event_name = f"{p1} vs {p2}"

        if not event_name:
            # Extract from URL
            decoded = re.sub(r'%[0-9A-F]{2}', lambda x: chr(int(x.group(0)[1:], 16)), url_base)
            m2 = re.search(r'/e/\d+/(.+?)-vs-([^/?#]+)', decoded, re.IGNORECASE)
            if m2:
                p1 = m2.group(1).replace('-', ' ').replace('_', ' ')
                p2 = m2.group(2).replace('-', ' ').replace('_', ' ')
                if len(p1) >= 2 and len(p2) >= 2:
                    event_name = f"{p1} vs {p2}"

        if not event_name:
            print("  No se pudo extraer nombre del evento")
            return 0

        seen_keys = set()
        batch = []
        for g in groups:
            container = g.get('containerText', '')
            selections = g.get('selections', [])

            if not container or not selections:
                continue

            mercado = _detectar_mercado_from_ctx(container)

            if mercado == "1X2" and len(selections) >= 3:
                odds_list = []
                for sel in selections:
                    odds_val = sel.get('decimal', 0)
                    if odds_val < 1.01 or odds_val > 50:
                        continue
                    sel_text = sel.get('text', '').strip()
                    odds_list.append({"text": sel_text, "odds": odds_val})
                if len(odds_list) >= 3:
                    parts = event_name.split(" vs ")
                    p1 = parts[0].strip() if len(parts) > 0 else ""
                    p2 = parts[1].strip() if len(parts) > 1 else ""
                    sel_map = {}
                    for item in odds_list:
                        t = item["text"].lower()
                        if "empate" in t or "draw" in t:
                            sel_map["EMPATE"] = {"cuota": item["odds"], "seleccion": "Empate"}
                        elif p1 and normalize_text(p1) in normalize_text(t):
                            sel_map["LOCAL"] = {"cuota": item["odds"], "seleccion": p1}
                        elif p2 and normalize_text(p2) in normalize_text(t):
                            sel_map["VISITANTE"] = {"cuota": item["odds"], "seleccion": p2}
                    if len(sel_map) < 3:
                        sorted_odds = sorted(odds_list, key=lambda x: x["odds"], reverse=True)
                        if "LOCAL" not in sel_map:
                            sel_map["LOCAL"] = {"cuota": sorted_odds[0]["odds"], "seleccion": p1 or "Local"}
                        if "EMPATE" not in sel_map:
                            sel_map["EMPATE"] = {"cuota": sorted_odds[1]["odds"], "seleccion": "Empate"}
                        if "VISITANTE" not in sel_map:
                            sel_map["VISITANTE"] = {"cuota": sorted_odds[2]["odds"], "seleccion": p2 or "Visitante"}
                    for key, info in sel_map.items():
                        d = {
                            "deporte": "Futbol", "casa": "Caliente", "liga": "",
                            "fecha_hora": "", "mercado": "1X2", "tipo_mercado": "1X2",
                            "cuota": info["cuota"], "seleccion": info["seleccion"],
                            "evento": event_name,
                            "participantes": [p1, p2],
                            "es_pre_live": True, "url_completa": url_base,
                            "timestamp": datetime.now().isoformat(),
                        }
                        batch.append(d)
                        total += 1
                        print(f"  {event_name[:40]:40s} {'1X2':30s} {info['seleccion'][:20]:20s} {info['cuota']:.2f}")
                continue

            if not mercado:
                continue

            if any(kw in normalize_text(container) for kw in IX2_KEYWORDS):
                continue

            # Dedup by event+mercado+first_odds_value to allow different lines (e.g., O/U 1.5, 2.5)
            first_odds = selections[0].get('decimal', 0)
            key = f"{event_name}|{mercado}|{first_odds}"
            if key in seen_keys:
                continue
            seen_keys.add(key)

            for sel in selections:
                odds_val = sel.get('decimal', 0)
                if odds_val < 1.01 or odds_val > 50:
                    continue

                sel_text = sel.get('text', '')
                sel_name = "Opcion"
                if "Over" in sel_text or "over" in sel_text or "Mas" in sel_text:
                    sel_name = "Mas"
                elif "Under" in sel_text or "under" in sel_text or "Menos" in sel_text:
                    sel_name = "Menos"
                elif "Si" in sel_text or "Sí" in sel_text:
                    sel_name = "Si"
                elif "No" in sel_text:
                    sel_name = "No"
                elif "España" in sel_text or "Bélgica" in sel_text or "/" in sel_text:
                    sel_name = sel_text.split("/50")[0].split(" ")[-2].strip() if " " in sel_text else sel_text.split("(")[0].strip()
                else:
                    sel_name = sel_text.split("/50")[0].strip()[:30]

                d = {
                    "deporte": "Futbol", "casa": "Caliente", "liga": "",
                    "fecha_hora": "", "es_pre_live": True,
                    "url_completa": page.url, "timestamp": datetime.now().isoformat(),
                    "evento": event_name, "mercado": mercado,
                    "tipo_mercado": mercado, "cuota": odds_val,
                    "seleccion": sel_name,
                }
                batch.append(d)
                total += 1

        if batch:
            enviar_oportunidades_batch(batch)

        print(f"  [Match] {total} odds no-1X2")
    except Exception as e:
        print(f"  Error match: {e}")

    return total


def _find_events(page):
    """Find football event URLs on current page."""
    try:
        js = """
        () => {
            const links = document.querySelectorAll('a[href*="/e/"]');
            const events = [];
            const seen = new Set();
            links.forEach(a => {
                const href = a.href;
                if (!href.includes('/es/e/') || seen.has(href)) return;
                const text = a.textContent.replace(/\\s+/g, ' ').trim();
                // Check if it's a football event (not basketball, baseball, etc.)
                const parentText = (a.closest('[class*="sport"]') || {}).className || '';
                const isNonFootball = /BASK|BASE|TENN|BASKET|BASEBALL|TENNIS|BASKETBALL|VOLLEY|HOCKEY|FOOTBALL/i.test(parentText);
                if (isNonFootball && !parentText.includes('FOOT')) return;
                // Also filter by href - skip known non-football sports
                if (/basket|baseball|tennis|volley|hockey|nba|mlb|nhl/i.test(href)) return;
                seen.add(href);
                // Extract team names from href if text is just a time
                let eventText = text;
                if (!text.includes('vs') && !text.includes('@') && !text.includes(' V ')) {
                    const decoded = decodeURIComponent(href);
                    const parts = decoded.split('/e/');
                    if (parts.length > 1) {
                        const slug = parts[1].split('/')[0];
                        const cleaned = slug.replace(/[-_]/g, ' ').replace(/\\(/g, '(').replace(/\\)/g, ')');
                        if (cleaned.includes('vs') || cleaned.includes('@')) {
                            eventText = cleaned.substring(0, 100);
                        }
                    }
                }
                if (eventText.length > 5) {
                    events.push({ href, text: eventText.substring(0, 100) });
                }
            });
            return events.slice(0, 15);
        }
        """
        return page.evaluate(js)
    except Exception as e:
        print(f"  Error find events: {e}")
        return []


class CalienteScraper:
    def ejecutar_scraping(self):
        if sync_playwright is None:
            return 0

        print(f"\nCaliente.pe Scraper")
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

        total = 0

        print("  Navegando...")
        try:
            page.goto(URL, wait_until="domcontentloaded", timeout=45000)
            time.sleep(3)
            try:
                page.wait_for_load_state('domcontentloaded', timeout=20000)
            except Exception:
                pass
        except Exception as e:
            print(f"  Error: {e}")

        # Wait for sidebar event links to appear
        for _ in range(8):
            try:
                page.evaluate("window.scrollBy(0, 400)")
                time.sleep(0.8)
            except Exception:
                pass
        time.sleep(3)

        # Find event links from quick links / sidebar
        events = _find_events(page)
        print(f"  Eventos encontrados: {len(events)}")
        for ev in events[:5]:
            print(f"    {ev['text'][:60]}")

        for ev in events[:5]:
            print(f"\n  -> {ev['text'][:60]}")
            match_total = _scrape_match_page(page, ev['href'])
            total += match_total

        if total == 0:
            print("  Sin cuotas, intentando DOM general...")
            total = self._extract_standalone(page)

        try:
            page.close()
            browser.close()
        except Exception:
            pass

        print(f"Cuotas enviadas: {total}")
        return total

    def _extract_standalone(self, page):
        """Fallback: extract standalone decimal odds (non-football sports)."""
        total = 0
        batch = []
        try:
            js = """
            () => {
                let results = [];
                const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT, null, false);
                let node;
                while (node = walker.nextNode()) {
                    const t = node.textContent.trim();
                    if (/^[0-9]+\\.[0-9]+$/.test(t)) {
                        const v = parseFloat(t);
                        if (v > 1.01 && v < 50) {
                            let el = node.parentElement;
                            let ctx = '';
                            for (let i = 0; i < 8; i++) {
                                if (!el) break;
                                ctx = el.textContent.trim() + ' ||| ' + ctx;
                                el = el.parentElement;
                            }
                            results.push({val: t, ctx: ctx.substring(0, 400)});
                        }
                    }
                }
                return results;
            }
            """
            raw = page.evaluate(js)
            seen = set()
            for item in raw:
                odds_val = float(item["val"])
                ctx = item.get("ctx", "")
                ctx_clean = re.sub(r'\s+', ' ', ctx)

                mercado = _detectar_mercado_from_ctx(ctx_clean)
                if not mercado or mercado == "1X2":
                    continue

                p1, p2 = "", ""
                m = re.search(r'(.+?)\s+(?:vs?\.?|@)\s+(.+?)(?:\s+\d{1,2}:\d{2}|\s+★|\s+[0-9]+º|\s+\d+\s+\d)', ctx_clean, re.IGNORECASE)
                if m:
                    p1 = m.group(1).strip()
                    p2 = m.group(2).strip()
                if not p1 or not p2 or len(p1) < 2 or len(p2) < 2:
                    continue

                key = f"{p1}|{p2}|{mercado}"
                if key in seen:
                    continue
                seen.add(key)

                d = {
                    "deporte": "Futbol", "casa": "Caliente", "liga": "",
                    "fecha_hora": "", "es_pre_live": True,
                    "url_completa": URL, "timestamp": datetime.now().isoformat(),
                    "evento": f"{p1} vs {p2}", "mercado": mercado,
                    "tipo_mercado": mercado, "cuota": odds_val,
                    "seleccion": "Opcion",
                }
                batch.append(d)
                total += 1

            print(f"  Standalone odds: {total}")
        except Exception as e:
            print(f"  Error standalone: {e}")
        if batch: enviar_oportunidades_batch(batch)
        return total

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = CalienteScraper()
    s.ejecutar_scraping()
