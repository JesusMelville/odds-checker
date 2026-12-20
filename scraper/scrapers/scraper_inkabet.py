from playwright.sync_api import sync_playwright
from utils.utils import enviar_oportunidad, enviar_oportunidades_batch
from config.config import URLS
from core.market_mapping import detectar, get_unidad
from core.normalization import normalize_text
from config.proxy import get_proxy
from config.stealth import create_stealth_context
from config.human_behavior import random_delay, navigate_with_warmup
import os, json, re, unicodedata, time, uuid
import urllib.request
import urllib.error
from collections import Counter
from datetime import datetime


GROUPABLE_MERCADO_MAP = {
    'MTC': 'Tiros de Esquina - Mas/Menos',
    'COU': 'Tarjetas - Mas/Menos',
}

GROUPABLE_UNIDADES = {
    'Tiros de Esquina - Mas/Menos': 'córners',
    'Tiros de Esquina - Hándicap': 'córners',
    'Tiros de Esquina - Más (3)': 'córners',
    'Tiros de Esquina - Más': 'córners',
    'Tiros de Esquina - Rango': 'córners',
    'Tiros de Esquina - Par/Impar': 'córners',
    'Tiros de Esquina - Número Exacto': 'córners',
    'Carrera 2 Tiros de Esquina': 'córners',
    'Carrera 3 Tiros de Esquina': 'córners',
    '1er Tiempo - Ambos Tiro de Esquina': 'córners',
    'Tarjetas - Mas/Menos': 'tarjetas',
}

CORNER_CATEGORY_MAP = {
    "Total de tiros de esquina": "Tiros de Esquina - Mas/Menos",
    "Hándicap de tiros de esquina": "Tiros de Esquina - Hándicap",
    "Más tiros de esquina (3 opciones)": "Tiros de Esquina - Más (3)",
    "Más tiros de esquina": "Tiros de Esquina - Más",
    "Rango de tiros de esquina": "Tiros de Esquina - Rango",
    "Carrera hacia los 2 tiros de esquina": "Carrera 2 Tiros de Esquina",
    "Carrera hacia los 3 tiros de esquina": "Carrera 3 Tiros de Esquina",
    "Equipo que cobra el 1er tiro de esquina": "Equipo 1er Tiro de Esquina",
    "Tiempo del 1er tiro de esquina": "Tiempo 1er Tiro de Esquina",
    "Total de tiros de esquina (par/impar)": "Tiros de Esquina - Par/Impar",
    "1er tiempo - Ambos equipos cobran tiro de esquina": "1er Tiempo - Ambos Tiro de Esquina",
    "Número exacto de tiros de esquina": "Tiros de Esquina - Número Exacto",
    "Tiros de esquina (par/impar)": "Tiros de Esquina - Par/Impar",
    "Tiros de esquina": "Tiros de Esquina - Mas/Menos",
}


_norm = normalize_text


def _is_event_live(event):
    if not event or not isinstance(event, dict):
        return False
    if event.get('isLive') is True or event.get('inPlay') is True or event.get('isInPlay') is True:
        return True
    phase = str(event.get('phase', '')).upper()
    if phase in ('LIVE', 'IN_PLAY', 'INPLAY', 'STARTED', '1H', '2H', 'HT', 'FIRST_HALF', 'SECOND_HALF'):
        return True
    state = str(event.get('state', '')).upper()
    if state in ('LIVE', 'IN_PLAY', 'STARTED'):
        return True
    live_status = str(event.get('liveStatus', '')).upper()
    if live_status in ('LIVE', 'IN_PLAY'):
        return True
    return False

def _normalizar_acc_key(acc_key, participantes, fallback):
    """Map Inkabet accordion key to canonical market name.
    Handles team-prefixed keys like 'Argentina - Tiros de esquina'."""
    nk = _norm(acc_key)
    # Check for team prefix FIRST: "{team} - {category}"
    for team in participantes:
        if not team or len(team) < 2:
            continue
        nt = _norm(team)
        if nt in nk and nk.startswith(nt):
            rest = nk.replace(nt, '', 1).strip('- ')
            if rest:
                for pattern, canon in CORNER_CATEGORY_MAP.items():
                    if _norm(pattern) in rest:
                        return f"{canon} ({team})"
                return f"{fallback} ({team})"
    # Direct match (after team check so team-prefixed keys don't match simpler patterns)
    for pattern in sorted(CORNER_CATEGORY_MAP, key=len, reverse=True):
        if _norm(pattern) in nk:
            return CORNER_CATEGORY_MAP[pattern]
    return fallback

def _detectar_mercado(mtid, betgroup):
    if mtid:
        res = detectar(mtid, casa="Inkabet")
        if res: return res[0]
    if betgroup:
        res = detectar(betgroup, casa="Inkabet")
        if res: return res[0]
    if mtid:
        print(f"  [WARN] Inkabet mercado no detectado: mtid={mtid} bgd={betgroup}")
    return None


class InkabetScraper:
    def __init__(self):
        self.browser = None
        self.ctx = None
        self.page = None
        self.api_base = "https://d-cf.inkabetplayground.net/api/sb/v1"

    def _init_browser(self):
        p = sync_playwright().__enter__()
        self.playwright = p
        proxy_cfg = get_proxy()
        launch_args = [
            "--disable-blink-features=AutomationControlled",
            "--no-sandbox", "--disable-dev-shm-usage",
            "--disable-gpu", "--disable-software-rasterizer",
        ]
        browser = p.chromium.launch(
            headless=os.environ.get('PLAYWRIGHT_HEADLESS', 'true').lower() == 'true',
            args=launch_args,
            proxy=proxy_cfg,
        )
        self.browser = browser
        self.ctx = create_stealth_context(browser)
        self.page = self.ctx.new_page()
        self.page.set_default_timeout(90000)

    def _run(self):
        url = URLS.get("Inkabet", {}).get("Futbol", "https://inkabet.pe/pe/apuestas-deportivas/futbol")
        print(f"\nInkabet Scraper (API Direct)")
        print(f"URL: {url}")

        page = self.page
        auth_headers = {}

        def capture_auth_headers(req):
            if 'inkabetplayground.net' in req.url and not auth_headers:
                h = req.headers
                if 'sessiontoken' not in h:
                    return
                for k, v in h.items():
                    if k not in ('host', 'content-length') and v:
                        auth_headers[k] = v

        page.on('request', capture_auth_headers)
        navigate_with_warmup(page, url, google_warmup=False)
        random_delay(1.0, 2.0)

        try:
            btn = page.wait_for_selector("button:has-text('Aceptar')", timeout=5000)
            if btn and btn.is_visible():
                btn.click()
                random_delay(0.5, 1.0)
                print("Cookies aceptadas")
        except Exception:
            pass

        try:
            page.wait_for_load_state('networkidle', timeout=15000)
        except Exception:
            pass

        if not auth_headers:
            # Fallback: navigate to an event page to trigger accordion headers
            print("No headers from listing, navigating to event page...")
            page.goto("https://inkabet.pe/pe/apuestas-deportivas/futbol/peru/peru-liga-1", wait_until='domcontentloaded')
            random_delay(3, 5)
            try:
                page.wait_for_load_state('networkidle', timeout=15000)
            except:
                pass
            time.sleep(3)

        if not auth_headers:
            print("No auth headers captured!")
            return 0

        print(f"Headers captured: {len(auth_headers)} headers")
        print(f"sessiontoken: {auth_headers.get('sessiontoken','?')[:40]}...")

        # Fill defaults for headers that may be missing
        defaults = {
            'accept': 'application/json, text/plain, */*',
            'accept-language': 'es-ES',
            'content-type': 'application/json',
            'marketcode': 'pe',
            'x-obg-channel': 'Web',
            'x-obg-device': 'Desktop',
            'x-sb-country-code': 'PE',
            'x-sb-currency-code': 'PEN',
            'x-sb-device-type': 'Desktop',
            'x-sb-jurisdiction': 'Mincetur',
            'x-sb-language-code': 'pe',
            'x-sb-type': 'b2b',
        }
        for k, v in defaults.items():
            auth_headers.setdefault(k, v)
        if 'user-agent' not in auth_headers:
            auth_headers['user-agent'] = 'Mozilla/5.0'

        def _api(path):
            req = urllib.request.Request(f"{self.api_base}{path}")
            for k, v in auth_headers.items():
                if k != 'host' and v:
                    req.add_header(k, v)
            req.add_header('correlationid', str(uuid.uuid4()))
            return urllib.request.urlopen(req, timeout=15)

        # Step 1: Get events from events-table/v2
        print("\n=== Fetching events ===")
        try:
            et_url = "/widgets/events-table/v2?categoryIds=1&priceFormats=1&maxMarketCount=20"
            with _api(et_url) as resp:
                data = json.loads(resp.read())
        except Exception as e:
            print(f"Error fetching events: {e}")
            return 0

        evs = data.get('data', {}).get('events', [])
        mkts_all = data.get('data', {}).get('markets', [])
        sels_all = data.get('data', {}).get('selections', [])

        if not evs:
            print("No events returned")
            return 0

        print(f"Events: {len(evs)}, Markets: {len(mkts_all)}")

        mt_counter = Counter(m.get('marketTemplateId', '') for m in mkts_all)
        print(f"Market types: {dict(mt_counter)}")

        event_map = {}
        for e in evs:
            eid = str(e.get('id', '')) or str(e.get('nodeIdentifier', '')).split(':')[-1]
            if eid and str(e.get('categoryId', '')) == '1':
                event_map[eid] = e

        sels_by_market = {}
        for sel in sels_all:
            mid = sel.get('marketId')
            if mid:
                sels_by_market.setdefault(mid, []).append(sel)

        total = 0
        batch = []

        # Step 2: Process basic markets from events-table
        for m in mkts_all:
            mtid = m.get('marketTemplateId', '')
            if mtid in ('MW3W', 'ESFMWINNER3W'):
                event_id = str(m.get('eventId', ''))
                event = event_map.get(event_id)
                if not event:
                    continue
                mid = m.get('id', '')
                sels = sels_by_market.get(mid, [])
                if len(sels) < 3:
                    continue
                parts = event.get('participants', [])
                if parts and isinstance(parts[0], dict):
                    p1 = parts[0].get('label', '') if len(parts) > 0 else ''
                    p2 = parts[1].get('label', '') if len(parts) > 1 else ''
                else:
                    p1 = str(parts[0]) if len(parts) > 0 else ''
                    p2 = str(parts[1]) if len(parts) > 1 else ''
                ev_name = f"{p1} vs {p2}" if p1 and p2 else str(event.get('name', ''))
                competition = event.get('competitionName', '')
                sel_map = {}
                for sel in sels:
                    alt_label = (sel.get('alternateLabel') or sel.get('label', '') or '').strip()
                    odds_val = None
                    for key in ('trueOdds', 'odds', 'displayOdds'):
                        ov = sel.get(key)
                        if ov is not None:
                            if isinstance(ov, dict):
                                ov = ov.get('decimalOdds') or ov.get('decimalOddsNoComma') or ov.get('american') or ov.get('fractional')
                            try:
                                odds_val = float(ov)
                                break
                            except (ValueError, TypeError):
                                continue
                    if odds_val is None or odds_val < 1.01:
                        continue
                    al = alt_label.lower()
                    if al in ('1', 'home', 'local', 'ganador local', 'gana local'):
                        sel_map['LOCAL'] = {'cuota': odds_val, 'seleccion': p1 or 'Local'}
                    elif al in ('x', 'draw', 'empate'):
                        sel_map['EMPATE'] = {'cuota': odds_val, 'seleccion': 'Empate'}
                    elif al in ('2', 'away', 'visitante', 'ganador visitante', 'gana visitante'):
                        sel_map['VISITANTE'] = {'cuota': odds_val, 'seleccion': p2 or 'Visitante'}
                if len(sel_map) < 3:
                    sels_sorted = sorted(sels, key=lambda s: s.get('position', 0) or 0)
                    valid = []
                    for s in sels_sorted:
                        for key in ('trueOdds', 'odds', 'displayOdds'):
                            ov = s.get(key)
                            if ov is not None:
                                if isinstance(ov, dict):
                                    ov = ov.get('decimalOdds') or ov.get('decimalOddsNoComma')
                                try:
                                    val = float(ov)
                                    if val >= 1.01:
                                        valid.append(val)
                                        break
                                except (ValueError, TypeError):
                                    continue
                    if len(valid) >= 3:
                        sel_map['LOCAL'] = {'cuota': valid[0], 'seleccion': p1 or 'Local'}
                        sel_map['EMPATE'] = {'cuota': valid[1], 'seleccion': 'Empate'}
                        sel_map['VISITANTE'] = {'cuota': valid[2], 'seleccion': p2 or 'Visitante'}
                if len(sel_map) < 3:
                    continue
                is_pre = not _is_event_live(event)
                url_link = f"https://inkabet.pe/deportes/futbol/{competition.lower().replace(' ', '-')}"
                for key, info in sel_map.items():
                    d = {
                        'evento': ev_name, 'casa': 'Inkabet', 'deporte': 'Futbol',
                        'liga': competition, 'fecha_hora': '',
                        'mercado': '1X2', 'tipo_mercado': '1X2',
                        'cuota': info['cuota'], 'seleccion': info['seleccion'],
                        'participantes': [p1, p2],
                        'es_pre_live': is_pre, 'url_completa': url_link,
                        'timestamp': datetime.now().isoformat(),
                    }
                    batch.append(d); total += 1
                    print(f"  {ev_name[:40]:40s} {'1X2':30s} {info['seleccion'][:20]:20s} {info['cuota']:.2f}")
                continue
            if mtid in ('ML', 'RLS', 'TR'):
                continue

            event_id = str(m.get('eventId', ''))
            event = event_map.get(event_id)
            if not event:
                continue

            bgd = m.get('betGroupDescription', '') or ''
            m_name = m.get('name', '') or ''
            m_period = m.get('periodDescription', '') or m.get('period', '') or ''
            m_type = m.get('marketTypeDescription', '') or m.get('description', '') or ''
            full_header = f"{bgd} {m_name} {m_period} {m_type}".strip()

            mercado = _detectar_mercado(mtid, full_header) or _detectar_mercado(mtid, bgd)
            if not mercado:
                continue

            # Period check: 1st half vs 2nd half
            is_1st = (
                str(mtid).upper().startswith(('1H', 'FH', 'HT1', 'P1')) or
                str(m.get('period', '')).upper() in ('1H', 'FIRST_HALF', '1ST_HALF', 'P1') or
                any(w in full_header.lower() for w in ('1er tiempo', 'primer tiempo', '1st half', '1.ª parte', '1ª mitad', '1ra mitad', '1h', 'first half'))
            )
            is_2nd = (
                str(mtid).upper().startswith(('2H', 'SH', 'HT2', 'P2')) or
                str(m.get('period', '')).upper() in ('2H', 'SECOND_HALF', '2ND_HALF', 'P2') or
                any(w in full_header.lower() for w in ('2do tiempo', 'segundo tiempo', '2nd half', '2.ª parte', '2ª mitad', '2da mitad', '2h', 'second half'))
            )

            if is_1st:
                if 'gol' in mercado.lower():
                    mercado = 'Goles 1er Tiempo - Mas/Menos'
                elif 'corner' in mercado.lower() or 'esquina' in mercado.lower():
                    mercado = 'Tiros de Esquina 1er Tiempo - Mas/Menos'
                elif 'tarjeta' in mercado.lower() or 'card' in mercado.lower():
                    mercado = 'Tarjetas 1er Tiempo - Mas/Menos'
                elif 'anotan' in mercado.lower() or 'marcan' in mercado.lower():
                    mercado = '1er Tiempo - Ambos Equipos Anotan'
                elif 'empate' in mercado.lower() or 'dnb' in mercado.lower():
                    mercado = '1er Tiempo - Apuesta Sin Empate'
            elif is_2nd:
                if 'gol' in mercado.lower():
                    mercado = 'Goles 2do Tiempo - Mas/Menos'
                elif 'corner' in mercado.lower() or 'esquina' in mercado.lower():
                    mercado = 'Tiros de Esquina 2do Tiempo - Mas/Menos'
                elif 'tarjeta' in mercado.lower() or 'card' in mercado.lower():
                    mercado = 'Tarjetas 2do Tiempo - Mas/Menos'
                elif 'anotan' in mercado.lower() or 'marcan' in mercado.lower():
                    mercado = '2do Tiempo - Ambos Equipos Anotan'
                elif 'empate' in mercado.lower() or 'dnb' in mercado.lower():
                    mercado = '2do Tiempo - Apuesta Sin Empate'

            mid = m.get('id', '')
            sels = sels_by_market.get(mid, [])
            if not sels:
                continue

            parts = event.get('participants', [])
            if parts and isinstance(parts[0], dict):
                p1 = parts[0].get('label', '') if len(parts) > 0 else ''
                p2 = parts[1].get('label', '') if len(parts) > 1 else ''
            else:
                p1 = str(parts[0]) if len(parts) > 0 else ''
                p2 = str(parts[1]) if len(parts) > 1 else ''

            ev_name = f"{p1} vs {p2}" if p1 and p2 else str(event.get('name', ''))
            competition = event.get('competitionName', '')
            is_pre = not _is_event_live(event)

            team_specific = False
            for sel in sels:
                sel_text = _norm(sel.get('alternateLabel') or sel.get('label', ''))
                if p1 and _norm(p1) in sel_text:
                    team_specific = True
                    break
                if p2 and _norm(p2) in sel_text:
                    team_specific = True
                    break
            if team_specific:
                continue

            base = {
                "evento": ev_name,
                "casa": "Inkabet",
                "deporte": "Futbol",
                "liga": competition,
                "fecha_hora": "",
                "participantes": [p1, p2],
                "es_pre_live": is_pre,
                "url_completa": url,
                "timestamp": datetime.now().isoformat(),
            }

            unidad = get_unidad(mercado)
            line_value = m.get('lineValueRaw') or m.get('lineValue', '')

            has_under = any(s.get('selectionTemplateId') == 'UNDER' for s in sels)
            has_over = any(s.get('selectionTemplateId') == 'OVER' for s in sels)
            has_yes = any(s.get('selectionTemplateId') == 'YES' for s in sels)
            has_no = any(s.get('selectionTemplateId') == 'NO' for s in sels)

            if has_over and has_under and len(sels) >= 2:
                try:
                    if line_value and float(line_value) <= 0:
                        continue
                except ValueError:
                    pass
                for sel in sels:
                    try:
                        odds = float(sel.get('odds', 0))
                    except (TypeError, ValueError):
                        continue
                    if odds < 1.01 or odds > 50:
                        continue
                    label = f"Mas de {line_value} {unidad}".strip() if sel.get('selectionTemplateId') == 'OVER' else f"Menos de {line_value} {unidad}".strip()
                    d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                         "cuota": odds, "seleccion": label}
                    batch.append(d)
                    total += 1
                print(f"  {ev_name:35s} OU {mercado:25s} ({len(sels)} sels) line={line_value}")

            elif has_yes and has_no and len(sels) >= 2:
                for sel in sels:
                    try:
                        odds = float(sel.get('odds', 0))
                    except (TypeError, ValueError):
                        continue
                    if odds < 1.01 or odds > 50:
                        continue
                    label = "Si" if sel.get('selectionTemplateId') == 'YES' else "No"
                    d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                         "cuota": odds, "seleccion": label}
                    batch.append(d)
                    total += 1
                print(f"  {ev_name:35s} SN {mercado:25s} ({len(sels)} sels)")

            else:
                for sel in sels:
                    try:
                        odds = float(sel.get('odds', 0))
                    except (TypeError, ValueError):
                        continue
                    if odds < 1.01 or odds > 50:
                        continue
                    sn = sel.get('alternateLabel') or sel.get('label', '')
                    d = {**base, "mercado": mercado, "tipo_mercado": mercado,
                         "cuota": odds, "seleccion": sn}
                    batch.append(d)
                    total += 1
                print(f"  {ev_name:35s} {mercado:25s} ({len(sels)} sels) RAW")

        print(f"Cuotas desde events-table: {total}")

        # Step 3: Fetch corners (MTC) and cards (COU) via accordion/v1 for each event
        print("\n=== Fetching corners and cards via accordion/v1 ===")
        acc_total = 0
        for ev in evs:
            eid = ev.get('id', '')
            if not eid:
                continue
            parts = ev.get('participants', [])
            if parts and isinstance(parts[0], dict):
                p1 = parts[0].get('label', '') if len(parts) > 0 else ''
                p2 = parts[1].get('label', '') if len(parts) > 1 else ''
            else:
                p1 = str(parts[0]) if len(parts) > 0 else ''
                p2 = str(parts[1]) if len(parts) > 1 else ''
            ev_name = f"{p1} vs {p2}" if p1 and p2 else str(ev.get('name', ''))
            competition = ev.get('competitionName', '')
            phase = ev.get('phase', '')

            for gid, mercado_name in GROUPABLE_MERCADO_MAP.items():
                try:
                    with _api(f"/widgets/accordion/v1?eventId={eid}&marketTemplateIds={gid}") as resp:
                        acc_body = json.loads(resp.read())
                except urllib.error.HTTPError as e:
                    if e.code == 400:
                        continue
                    continue
                except Exception:
                    continue

                accs = acc_body.get('data', {}).get('accordions', {})
                if not accs:
                    continue

                for acc_key in accs:
                    mkts = accs[acc_key].get('markets', [])
                    sels = accs[acc_key].get('selections', [])
                    if not mkts or not sels:
                        continue

                    # Map accordion key to canonical market name
                    acc_mercado = _normalizar_acc_key(acc_key, [p1, p2], mercado_name)

                    market_by_id = {}
                    for m in mkts:
                        mid = m.get('id', '')
                        if mid:
                            market_by_id[mid] = m

                    sels_by_mid = {}
                    for sel in sels:
                        mid = sel.get('marketId', '')
                        if mid:
                            sels_by_mid.setdefault(mid, []).append(sel)

                    unidad = GROUPABLE_UNIDADES.get(acc_mercado, '')
                    if not unidad:
                        unidad = GROUPABLE_UNIDADES.get(mercado_name, '')

                    base = {
                        "evento": ev_name,
                        "casa": "Inkabet",
                        "deporte": "Futbol",
                        "liga": competition,
                        "fecha_hora": "",
                        "participantes": [p1, p2],
                        "es_pre_live": not _is_event_live(ev),
                        "url_completa": url,
                        "timestamp": datetime.now().isoformat(),
                    }

                    for mid, market_sels in sels_by_mid.items():
                        m = market_by_id.get(mid)
                        if not m:
                            continue
                        line_value = m.get('lineValueRaw') or m.get('lineValue', '')

                        # Detect team-specific market via selection text (fallback)
                        team_specific = False
                        detected_team = ''
                        for sel in market_sels:
                            sel_text = _norm(sel.get('alternateLabel') or sel.get('label', ''))
                            for team_name in (p1, p2):
                                if team_name and _norm(team_name) in sel_text:
                                    team_specific = True
                                    detected_team = team_name
                                    break
                            if team_specific:
                                break
                        if team_specific and detected_team:
                            if "(" not in acc_mercado:
                                acc_mercado = f"{acc_mercado} ({detected_team})"

                        has_under = any(s.get('selectionTemplateId') == 'UNDER' for s in market_sels)
                        has_over = any(s.get('selectionTemplateId') == 'OVER' for s in market_sels)
                        has_yes = any(s.get('selectionTemplateId') == 'YES' for s in market_sels)
                        has_no = any(s.get('selectionTemplateId') == 'NO' for s in market_sels)

                        if has_over and has_under and len(market_sels) >= 2:
                            try:
                                if line_value and float(line_value) <= 0:
                                    continue
                            except ValueError:
                                pass
                            for sel in market_sels:
                                try:
                                    odds = float(sel.get('odds', 0))
                                except (TypeError, ValueError):
                                    continue
                                if odds < 1.01 or odds > 50:
                                    continue
                                label = f"Mas de {line_value} {unidad}".strip() if sel.get('selectionTemplateId') == 'OVER' else f"Menos de {line_value} {unidad}".strip()
                                d = {**base, "mercado": acc_mercado, "tipo_mercado": acc_mercado, "cuota": odds, "seleccion": label}
                                batch.append(d)
                                acc_total += 1
                            print(f"  {ev_name:35s} OU {acc_mercado:25s} ({len(market_sels)} sels) line={line_value}")
                        elif has_yes and has_no and len(market_sels) >= 2:
                            for sel in market_sels:
                                try:
                                    odds = float(sel.get('odds', 0))
                                except (TypeError, ValueError):
                                    continue
                                if odds < 1.01 or odds > 50:
                                    continue
                                label = "Si" if sel.get('selectionTemplateId') == 'YES' else "No"
                                d = {**base, "mercado": acc_mercado, "tipo_mercado": acc_mercado, "cuota": odds, "seleccion": label}
                                batch.append(d)
                                acc_total += 1
                            print(f"  {ev_name:35s} SN {acc_mercado:25s} ({len(market_sels)} sels)")
                        else:
                            for sel in market_sels:
                                try:
                                    odds = float(sel.get('odds', 0))
                                except (TypeError, ValueError):
                                    continue
                                if odds < 1.01 or odds > 50:
                                    continue
                                sn = sel.get('alternateLabel') or sel.get('label', '')
                                d = {**base, "mercado": acc_mercado, "tipo_mercado": acc_mercado, "cuota": odds, "seleccion": sn}
                                batch.append(d)
                                acc_total += 1
                            print(f"  {ev_name:35s} {acc_mercado:25s} ({len(market_sels)} sels) RAW")

        total += acc_total
        if batch: enviar_oportunidades_batch(batch)
        print(f"Cuotas adicionales (MTC/COU): {acc_total}")
        print(f"Total cuotas enviadas: {total}")
        return total

    def ejecutar_scraping(self):
        self._init_browser()
        try:
            return self._run()
        finally:
            if self.browser:
                if hasattr(self, 'page') and self.page:
                    try: self.page.close()
                    except: pass
                self.browser.close()

    def ejecutar_scraping_optimizado(self):
        return self.ejecutar_scraping()


if __name__ == "__main__":
    s = InkabetScraper()
    s.ejecutar_scraping()
