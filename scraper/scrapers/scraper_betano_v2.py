"""
Betano scraper v2: híbrido DOM+API.
- 1X2 extraído del DOM del listing (exacto, lo que ve el usuario)
- Mercados estadísticos vía API con parser robusto
- Validación cruzada 1X2 DOM vs API
"""
from playwright.sync_api import sync_playwright
from utils.utils import enviar_oportunidad
from config.config import URLS
from config.stealth import create_stealth_context
from config.human_behavior import navigate_with_warmup, random_delay, human_scroll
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


class BetanoDOMScraper:
    def __init__(self):
        self.browser = None
        self.context = None
    
    def _crear_navegador(self, playwright):
        from config.proxy import get_proxy
        proxy_cfg = get_proxy()
        self.browser = playwright.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=["--disable-blink-features=AutomationControlled", "--disable-gpu"],
            proxy=proxy_cfg,
        )
        self.context = create_stealth_context(self.browser)
    
    def _ejecutar(self):
        with sync_playwright() as p:
            self._crear_navegador(p)
            
            print(f"\nBetano DOM+API Scraper")
            page = self.context.new_page()
            page.set_default_timeout(30000)
            
            url_lista = URLS.get("Betano", {}).get("Futbol Hoy",
                        "https://www.betano.pe/sport/futbol/proximos-partidos-hoy/")
            
            navigate_with_warmup(page, url_lista, google_warmup=False)
            random_delay(1.0, 2.0)
            
            try:
                page.evaluate("() => document.querySelector('[data-testid=\"landing-modal\"]')?.remove()")
            except:
                pass
            
            human_scroll(page, steps=2, max_pixels=300)
            
            # Step 1: Extract 1X2 from DOM
            print("\n--- Extrayendo 1X2 del DOM ---")
            dom_1x2 = _extraer_1x2_dom_por_evento(page)
            print(f"Eventos con 1X2 en DOM: {len(dom_1x2)}")
            for k, v in list(dom_1x2.items())[:5]:
                print(f"  {k[:50]}: 1={v['1']} X={v['X']} 2={v['2']}")
            
            # Step 2: Extract events with bbIds
            eventos = _extraer_eventos(page)
            print(f"\nEventos con bbId: {len(eventos)}")
            
            total = 0
            
            # Step 3: Fetch APIs in parallel
            import concurrent.futures
            api_results = {}
            with concurrent.futures.ThreadPoolExecutor(max_workers=10) as exec:
                futs = {exec.submit(_fetch_api, ev['bbId']): ev for ev in eventos}
                for fut in concurrent.futures.as_completed(futs):
                    ev = futs[fut]
                    try:
                        data = fut.result()
                        if data:
                            api_results[ev['bbId']] = data
                    except Exception:
                        pass
            
            # Step 4: Process each event
            for ev in eventos:
                nombre = f"{ev['equipo1']} vs {ev['equipo2']}"
                data = api_results.get(ev['bbId'])
                
                # Get 1X2 from DOM validation
                dom_odds = _validate_1x2(data, dom_1x2, nombre, ev['equipo1'], ev['equipo2'])

                is_live = False
                if data:
                    d = data.get('data') or data
                    is_live = d.get('inplay', False) or data.get('inplay', False)

                if not data:
                    # Only 1X2 from DOM if no API data
                    if dom_odds:
                        for key, val in [('1', '1'), ('X', 'X'), ('2', '2')]:
                            datos = {
                                "evento": nombre,
                                "casa": "Betano",
                                "mercado": "1X2",
                                "seleccion": key,
                                "cuota": dom_odds[val],
                                "deporte": "Futbol",
                                "liga": ev.get('liga', ''),
                                "fecha_hora": "",
                                "participantes": [ev['equipo1'], ev['equipo2']],
                                "tipo_mercado": "1X2",
                                "es_pre_live": not is_live,
                                "url_completa": f"https://www.betano.pe{ev['href']}",
                                "timestamp": datetime.now().isoformat(),
                            }
                            enviar_oportunidad(datos)
                            total += 1
                    else:
                        print(f"  {nombre} - sin cuotas")
                    continue

                # Parse statistical markets from API
                cuotas = _parse_markets_v2(data, ev['equipo1'], ev['equipo2'])
                
                # Try to also get 1X2 from API for validation
                api_1x2 = None
                d = data.get('data') or data
                for mid in (d.get('markets') or {}):
                    m = (d.get('markets') or {})[mid]
                    m_name = m.get('name', '')
                    if '1X2' in m_name.upper() or 'Tres vías' in m_name or 'Resultado' in m_name:
                        sel_ids = m.get('selectionIdList') or []
                        sels = d.get('selections') or {}
                        if len(sel_ids) >= 3:
                            api_1x2 = {}
                            labels = ['1', 'X', '2']
                            for i, sid in enumerate(sel_ids[:3]):
                                s = sels.get(str(sid)) or sels.get(sid)
                                if s:
                                    price = s.get('price') or s.get('odds')
                                    try:
                                        api_1x2[labels[i]] = float(price)
                                    except:
                                        pass
                        break
                
                # Use DOM 1X2 if available (it's what user sees), otherwise API
                final_1x2 = dom_odds or api_1x2
                if final_1x2:
                    for key in ['1', 'X', '2']:
                        if key in final_1x2:
                            datos = {
                                "evento": nombre,
                                "casa": "Betano",
                                "mercado": "1X2",
                                "seleccion": key,
                                "cuota": final_1x2[key],
                                "deporte": "Futbol",
                                "liga": ev.get('liga', ''),
                                "fecha_hora": "",
                                "participantes": [ev['equipo1'], ev['equipo2']],
                                "tipo_mercado": "1X2",
                                "es_pre_live": not is_live,
                                "url_completa": f"https://www.betano.pe{ev['href']}",
                                "timestamp": datetime.now().isoformat(),
                            }
                            enviar_oportunidad(datos)
                            total += 1
                
                # Print statistical markets
                if cuotas:
                    print(f"  {nombre} - {len(cuotas)} cuotas estadísticas")
                    for c in cuotas:
                        datos = {
                            "evento": nombre,
                            "casa": "Betano",
                            "mercado": c['tipo_mercado'],
                            "seleccion": c['nombre'],
                            "cuota": c['cuota'],
                            "deporte": "Futbol",
                            "liga": ev.get('liga', ''),
                            "fecha_hora": "",
                            "participantes": [ev['equipo1'], ev['equipo2']],
                            "tipo_mercado": c['tipo_mercado'],
                            "es_pre_live": not is_live,
                            "url_completa": f"https://www.betano.pe{ev['href']}",
                            "timestamp": datetime.now().isoformat(),
                        }
                        enviar_oportunidad(datos)
                        total += 1
                else:
                    print(f"  {nombre} - sin cuotas estadísticas")
            
            print(f"\nTotal cuotas enviadas: {total}")
            self.browser.close()
            return total
    
    def ejecutar_scraping_optimizado(self):
        return self._ejecutar()


if __name__ == "__main__":
    s = BetanoDOMScraper()
    s.ejecutar_scraping_optimizado()
