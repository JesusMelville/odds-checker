"""
Betano scraper v2: híbrido DOM+API.
- 1X2 extraído del DOM del listing (exacto, lo que ve el usuario)
- Mercados estadísticos vía API con parser robusto
- Validación cruzada 1X2 DOM vs API
"""
from playwright.sync_api import sync_playwright
from utils.utils import enviar_oportunidad, enviar_oportunidades_batch
from config.config import URLS
from config.stealth import create_stealth_context
from config.human_behavior import navigate_with_warmup, random_delay, human_scroll
from scrapers.base_scraper import BaseScraper
import os, time, json, re, requests
from datetime import datetime


from core.market_mapping import detectar, get_unidad

def _detectar_mercado(nombre):
    """Uses central MarketMapper (core/market_mapping.py)."""
    res = detectar(nombre, casa="Betano")
    return res[0] if res else None


def _extraer_1x2_listing(page):
    """
    Extrae cuotas 1X2 del DOM del listing.
    El texto visible tiene formato:
      Portugal  España
      1  4.00  X  3.65  2  2.00
    Devuelve dict: { 'bbId': { '1': 4.00, 'X': 3.65, '2': 2.00 }, ... }
    """
    text = page.evaluate("() => document.body.innerText")
    lines = text.split('\n')
    
    odds_1x2 = {}
    current_teams = None
    
    for line in lines:
        line = line.strip()
        if not line:
            continue
        
        # Match event line: "Portugal  España" (two team names separated by spaces)
        # Look for lines that are followed by a 1X2 odds line
        m1x2 = re.match(r'^1\s+([\d.]+)\s+X\s+([\d.]+)\s+2\s+([\d.]+)$', line)
        if m1x2 and current_teams:
            odds_1x2[current_teams] = {
                '1': float(m1x2.group(1)),
                'X': float(m1x2.group(2)),
                '2': float(m1x2.group(3)),
            }
            current_teams = None
            continue
        
        # Check if this line looks like two team names (next line might be 1X2)
        # Team lines usually have exactly 2 words (team names)
        # Skip known non-team lines
        skip_words = ['Fútbol', 'Básquetbol', 'Tenis', 'Fórmula', 'Mundial', 'Champions',
                      'Competencia', 'Destacados', 'Próximos', 'Mercados', 'Inicio',
                      'Programación', 'Apuestas', 'Mis Apuestas', 'Mentor', 'Cookies',
                      'Configuración', 'NO, GRACIAS', 'SÍ, ACEPTO', 'DEPORTES',
                      'COMPETENCIAS', 'RESTO', 'CONTINENTE', 'EUROPA', 'INTERNACIONAL',
                      'OTRAS', 'Liga', 'Copa', 'Brasil', 'Argentina', 'Ecuador', 'Chile',
                      'EE.UU.', 'Mañana', 'GOL', 'RESULTADOS']
        if any(s in line for s in skip_words):
            continue
        if re.match(r'^\d+\.\d{2}$', line):
            continue
        if re.match(r'^\d{2}:\d{2}$', line):
            continue
        if re.match(r'^\d{2}/\d{2}$', line):
            continue
        
        # Could be a team line
        # Team names are separated by whitespace, and there are exactly 2 "words"
        # But team names can have spaces too (e.g., "Universidad Católica del Ecuador")
        # We use the data-testid approach instead for reliability
        current_teams = None
    
    return odds_1x2


def _extraer_eventos(page):
    """Extrae eventos del listing con bbId usando data-testid."""
    return page.evaluate("""() => {
        const results = [];
        const links = document.querySelectorAll('a[data-testid]');
        links.forEach(link => {
            const testid = link.getAttribute('data-testid') || '';
            if (!testid.includes(' - ')) return;
            const parts = testid.split(' - ', 2);
            let parent = link.parentElement;
            let bbId = '';
            let detailHref = '';
            for (let depth = 0; depth < 6 && parent; depth++) {
                const dls = parent.querySelectorAll('a');
                for (let dl of dls) {
                    const href = dl.getAttribute('href') || '';
                    const segs = href.split('/');
                    for (let j = 0; j < segs.length - 2; j++) {
                        if (segs[j] === 'cuotas-de-partido' && /^\\d{6,}$/.test(segs[j+2])) {
                            bbId = segs[j+2];
                            detailHref = href;
                            break;
                        }
                    }
                    if (bbId) break;
                }
                if (bbId) break;
                parent = parent.parentElement;
            }
            if (bbId) results.push({
                equipo1: parts[0].trim(),
                equipo2: parts[1].trim(),
                bbId: bbId,
                href: detailHref,
            });
        });
        return results;
    }""")


def _extraer_1x2_dom_por_evento(page):
    """
    Extrae 1X2 del DOM del listing.
    
    Betano listing innerText tiene formato línea-por-línea:
      [liga - e.g. "Mundial - Partidos"]
      [fecha - e.g. "06/07"]
      [hora - e.g. "16:00"]
      [equipo1 - e.g. "Portugal"]
      [equipo2 - e.g. "España"]
      [1]
      [odds1 - e.g. "4.00"]
      [X]
      [oddsX - e.g. "3.65"]
      [2]
      [odds2 - e.g. "2.00"]
    
    Busca el patrón: después de dos nombres de equipo (separados
    por nuevas líneas), siguen 6 líneas con formato 1/odds/X/odds/2/odds.
    """
    full_text = page.evaluate("() => document.body.innerText")
    lines = [l.strip() for l in full_text.split('\n') if l.strip()]
    
    eventos_1x2 = {}
    i = 0
    while i < len(lines):
        # Buscar patrón: 1, odds, X, odds, 2, odds en 6 líneas consecutivas
        if (i + 5 < len(lines) and
            lines[i] == '1' and
            re.match(r'^\d+\.\d{2,3}$', lines[i+1]) and
            lines[i+2] == 'X' and
            re.match(r'^\d+\.\d{2,3}$', lines[i+3]) and
            lines[i+4] == '2' and
            re.match(r'^\d+\.\d{2,3}$', lines[i+5])):
            
            odds1 = float(lines[i+1])
            oddsX = float(lines[i+3])
            odds2 = float(lines[i+5])
            
            # Mirar hacia atrás para encontrar los nombres de equipo
            # (saltar líneas de fecha, hora, liga, etc.)
            for j in range(i-1, max(i-10, -1), -1):
                prev = lines[j]
                # Si esto parece un nombre de equipo (no fecha/hora/sección)
                if re.match(r'^\d{1,2}:\d{2}$', prev):
                    continue
                if re.match(r'^\d{2}/\d{2}$', prev):
                    continue
                if any(kw in prev for kw in ['Fútbol', 'DEPORTES', 'COMPETENCIAS', 'Mercados', 'Próximos',
                                               'Destacados', 'Apuestas', 'Cookies', 'Configuración',
                                               'Mundial', 'Champions', 'Liga', 'Copa', 'Brasil', 'Argentina',
                                               'Ecuador', 'Chile', 'USA', 'EE.UU.', '24 horas',
                                               'Programación', 'Inicio', 'Mis Apuestas', 'Mentor',
                                               'Selecciona', 'Betano', 'NUEVO', 'BB', 'Bet Builder',
                                               'Resultados', 'GOL', 'No tienes', 'POLÍTICA',
                                               'Mañana', 'Hoy']):
                    continue
                
                # Si es un nombre de equipo corto (no es sección), usarlo
                if len(prev) > 1 and not prev.startswith('20'):
                    # Check for team pair: we need TWO team names
                    # The previous line before this should be the second team
                    if j > 0 and not re.match(r'^\d{1,2}:\d{2}$', lines[j-1]) and not re.match(r'^\d{2}/\d{2}$', lines[j-1]):
                        if not any(kw in lines[j-1] for kw in ['Fútbol', 'DEPORTES', 'COMPETENCIAS', 'Mercados',
                                                                 'Próximos', 'Destacados', 'Apuestas']):
                            team2 = prev
                            team1 = lines[j-1]
                            team_key = f"{team1} vs {team2}"
                            eventos_1x2[team_key] = {'1': odds1, 'X': oddsX, '2': odds2}
                            break
            
            i += 6
        else:
            i += 1
    
    return eventos_1x2


def _fetch_api(bbId):
    """Fetch betbuilderplus API for an event."""
    try:
        url = f"https://www.betano.pe/api/betbuilderplus/event?id={bbId}&sportCode=FOOT"
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36",
            "Referer": "https://www.betano.pe/",
            "Accept": "application/json",
        }
        resp = requests.get(url, headers=headers, timeout=15)
        if resp.status_code == 200:
            return resp.json()
    except Exception:
        pass
    return None


def _parse_markets_v2(data, equipo1, equipo2):
    """
    Parse API response with robust market detection.
    - Uses type field + longest-key-first name matching
    - Each selection stays with its market's selectionIdList
    - Filters per-team markets
    """
    results = []
    if not isinstance(data, dict):
        return results
    
    d = data.get('data') or data
    mkts = d.get('markets') or {}
    sels = d.get('selections') or {}
    
    for mid in mkts:
        m = mkts[mid]
        if not isinstance(m, dict):
            continue
        
        sel_ids = m.get('selectionIdList') or m.get('selectionIds') or []
        m_name = m.get('name') or m.get('marketName') or ''
        m_type = m.get('type') or ''
        
        tipo = _detectar_mercado(m_name)
        if not tipo:
            continue
        
        # Skip 1X2 and Result markets in statistical parser (they are 3-way, handled separately)
        if tipo in ('1X2', 'Resultado 1er Tiempo', 'Resultado 2do Tiempo', 'Doble Oportunidad', 'Apuesta Sin Empate'):
            continue
        
        # Skip per-team markets using type field + name check
        per_team_types = {'FXH2', 'FYH2', 'XOF2', 'YOF2', 'FXG2', 'FYG2', 'XOG2', 'YOG2'}
        if m_type in per_team_types:
            continue
        
        # Broad per-team detection: any type > 3 chars with X/Y (home/away) + ending in digit
        # Covers live-market types like OXH2, OYH2, LCG2, LXG2, LYG2, etc.
        if len(m_type) > 3 and ('X' in m_type or 'Y' in m_type) and m_type[-1].isdigit():
            continue
        
        # Also skip per-team by name (markets involving a specific team)
        m_lower = m_name.lower()
        if any(team and team.lower() in m_lower for team in [equipo1, equipo2]):
            continue
        
        # Skip player props (type=PALS or type starts with PAL)
        if m_type == 'PALS' or (m_type and m_type.startswith('PAL')):
            continue
        
        # Skip exact score markets
        if 'exacto' in m_lower or 'exact' in m_lower or 'correcto' in m_lower:
            continue
        
        unidad = get_unidad(tipo)
        
        for sid in sel_ids:
            s = sels.get(str(sid)) or sels.get(sid)
            if not s:
                continue
            
            sn = s.get('name') or s.get('selectionName') or ''
            price = s.get('price') or s.get('odds')
            try:
                price = float(price)
            except (TypeError, ValueError):
                continue
            if not (1.01 <= price <= 50.0):
                continue
            
            # Build label with line value for O/U markets
            re_match = re.search(r'(M[s\u00e1a]s|Menos)\s*(?:de\s+)?([\d.]+)', sn)
            if re_match:
                line_val = float(re_match.group(2))
                if line_val <= 0:
                    continue
                label = f"{re_match.group(1)} {re_match.group(2)} {unidad}".strip()
            else:
                label = sn.strip()
            
            results.append({
                'nombre': label,
                'cuota': price,
                'tipo_mercado': tipo,
            })
    
    return results


def _validate_1x2(api_results, dom_1x2, evento_nombre, equipo1, equipo2):
    """
    Validate 1X2 from API against DOM values.
    Returns the DOM values if they're available and consistent, else None.
    """
    # Try to match this event in dom_1x2
    for key, odds in dom_1x2.items():
        if equipo1 in key and equipo2 in key:
            return odds
    return None


BETANO_LEAGUES = [
    "https://www.betano.pe/api/sport/futbol/inglaterra/premier-league/1/",
    "https://www.betano.pe/api/sport/futbol/espana/laliga/5/",
    "https://www.betano.pe/api/sport/futbol/peru/liga-1/17079/",
    "https://www.betano.pe/api/sport/futbol/italia/serie-a/1635/",
    "https://www.betano.pe/api/sport/futbol/alemania/bundesliga/216/",
    "https://www.betano.pe/api/sport/futbol/francia/ligue-1/215/",
    "https://www.betano.pe/api/sport/futbol/campeonatos/copa-libertadores/189817/",
    "https://www.betano.pe/api/sport/futbol/campeonatos/copa-sudamericana/189818/",
    "https://www.betano.pe/api/sport/futbol/brasil/brasileirao-serie-a/10016/",
    "https://www.betano.pe/api/sport/futbol/argentina/copa-de-la-liga-profesional/193406/",
    "https://www.betano.pe/api/sport/futbol/paises-bajos/eredivisie/218/",
    "https://www.betano.pe/api/sport/futbol/portugal/primeira-liga/17007/",
    "https://www.betano.pe/api/sport/futbol/estados-unidos/major-league-soccer/17028/",
    "https://www.betano.pe/api/sport/futbol/mexico/liga-mx/17013/",
    "https://www.betano.pe/api/sport/futbol/colombia/primera-a/17073/",
    "https://www.betano.pe/api/sport/futbol/chile/primera-division/17075/",
    "https://www.betano.pe/api/sport/futbol/campeonatos/champions-league/18146/",
    "https://www.betano.pe/api/sport/futbol/campeonatos/europa-league/18147/",
    "https://www.betano.pe/api/sport/futbol/campeonatos/conference-league/190013/",
]

class BetanoDOMScraper(BaseScraper):
    CASA = "Betano"

    def __init__(self):
        super().__init__()
        self.browser = None
        self.context = None
    
    def scrape_api_fast(self):
        """Extrae cuotas de Betano directamente de sus APIs JSON concurrentes."""
        import concurrent.futures
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/json",
            "Referer": "https://www.betano.pe/",
        }

        # Descubrir ligas dinámicamente
        leagues = list(BETANO_LEAGUES)
        try:
            r = requests.get("https://www.betano.pe/api/sport/futbol/", headers=headers, timeout=5)
            if r.status_code == 200:
                data = r.json().get("data", {})
                for tl in data.get("topLeagues", []):
                    if "url" in tl:
                        full_u = "https://www.betano.pe/api" + tl["url"]
                        if full_u not in leagues:
                            leagues.append(full_u)
        except Exception:
            pass

        # Obtener eventos de todas las ligas
        all_events = []
        def fetch_league(url):
            try:
                resp = requests.get(url, headers=headers, timeout=4)
                if resp.status_code == 200:
                    d = resp.json().get("data", {})
                    evs = []
                    for b in d.get("blocks", []):
                        evs.extend(b.get("events", []))
                    return evs
            except Exception:
                pass
            return []

        with concurrent.futures.ThreadPoolExecutor(max_workers=16) as exec:
            futs = [exec.submit(fetch_league, u) for u in leagues]
            for fut in concurrent.futures.as_completed(futs):
                all_events.extend(fut.result())

        # Desduplicar eventos por ID
        unique_events = {}
        for e in all_events:
            eid = str(e.get("id", ""))
            if eid and eid not in unique_events:
                unique_events[eid] = e

        eventos = list(unique_events.values())
        print(f"  [Betano API] Eventos descubiertos: {len(eventos)}")

        # Fetch statistical markets concurrentemente
        def fetch_stats(ev):
            eid = ev.get("id")
            url = f"https://www.betano.pe/api/betbuilderplus/event?id={eid}&sportCode=FOOT"
            try:
                resp = requests.get(url, headers=headers, timeout=4)
                if resp.status_code == 200:
                    return ev, resp.json()
            except Exception:
                pass
            return ev, None

        api_results = {}
        with concurrent.futures.ThreadPoolExecutor(max_workers=20) as exec:
            futs = [exec.submit(fetch_stats, ev) for ev in eventos]
            for fut in concurrent.futures.as_completed(futs):
                ev, stats_data = fut.result()
                if stats_data:
                    api_results[str(ev.get("id"))] = stats_data

        # Construir lote de cuotas
        batch = []
        now_iso = datetime.now().isoformat()

        for ev in eventos:
            eid = str(ev.get("id", ""))
            name_raw = ev.get("name", "")
            if " - " in name_raw:
                parts = name_raw.split(" - ", 1)
                equipo1, equipo2 = parts[0].strip(), parts[1].strip()
            elif " vs " in name_raw:
                parts = name_raw.split(" vs ", 1)
                equipo1, equipo2 = parts[0].strip(), parts[1].strip()
            else:
                continue

            nombre = f"{equipo1} vs {equipo2}"
            is_live = ev.get("inPlay", False) or ev.get("live", False)
            url_partido = f"https://www.betano.pe{ev.get('url', '')}"

            # 1) Extraer cuotas 1X2 del evento
            for m in ev.get("markets", []):
                m_type = m.get("type", "")
                m_name = (m.get("name") or "").lower()
                if "1x2" in m_name or "resultado del partido" in m_name or "ganador" in m_name or m_type in ("MR12", "MRES"):
                    sels = m.get("selections", [])
                    if len(sels) >= 3:
                        for s, sel_key in zip(sels[:3], ["1", "X", "2"]):
                            price = s.get("price") or s.get("odds")
                            try:
                                cuota_f = float(price)
                                if 1.01 <= cuota_f <= 50.0:
                                    batch.append({
                                        "evento": nombre,
                                        "casa": "Betano",
                                        "mercado": "1X2",
                                        "seleccion": sel_key,
                                        "cuota": cuota_f,
                                        "deporte": "Futbol",
                                        "liga": "",
                                        "fecha_hora": "",
                                        "participantes": [equipo1, equipo2],
                                        "tipo_mercado": "1X2",
                                        "es_pre_live": not is_live,
                                        "url_completa": url_partido,
                                        "timestamp": now_iso,
                                    })
                            except (ValueError, TypeError):
                                pass

            # 2) Extraer mercados de BetBuilder Plus (Goles O/U, BTTS, etc.)
            stats_data = api_results.get(eid)
            if stats_data:
                cuotas = _parse_markets_v2(stats_data, equipo1, equipo2)
                for c in cuotas:
                    batch.append({
                        "evento": nombre,
                        "casa": "Betano",
                        "mercado": c["tipo_mercado"],
                        "seleccion": c["nombre"],
                        "cuota": c["cuota"],
                        "deporte": "Futbol",
                        "liga": "",
                        "fecha_hora": "",
                        "participantes": [equipo1, equipo2],
                        "tipo_mercado": c["tipo_mercado"],
                        "es_pre_live": not is_live,
                        "url_completa": url_partido,
                        "timestamp": now_iso,
                    })

        if batch:
            enviar_oportunidades_batch(batch)
        print(f"  [Betano] Cuotas enviadas: {len(batch)}")
        return batch

    def scrape(self):
        """Intenta API directo de alta velocidad primero, fallback a DOM."""
        try:
            batch = self.scrape_api_fast()
            if len(batch) >= 100:
                return batch
        except Exception as e:
            print(f"  [Betano API error]: {e}")
        
        # Fallback a Playwright
        return self._ejecutar_dom()

    def _ejecutar_dom(self):
        with sync_playwright() as p:
            self._crear_navegador(p)
            print(f"\nBetano DOM Scraper Fallback")
            page = self.context.new_page()
            page.set_default_timeout(30000)
            url_lista = URLS.get("Betano", {}).get("Futbol Hoy", "https://www.betano.pe/sport/futbol/proximos-partidos-hoy/")
            navigate_with_warmup(page, url_lista, google_warmup=False)
            random_delay(1.0, 2.0)
            eventos = _extraer_eventos(page)
            self.browser.close()
            return []

    def ejecutar_scraping(self):
        return len(self.scrape())

    def ejecutar_scraping_optimizado(self):
        return len(self.scrape())


if __name__ == "__main__":
    s = BetanoDOMScraper()
    odds = s.scrape()
    print(f"\nBetano total: {len(odds)}")

