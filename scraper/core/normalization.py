"""
Normalización unificada para eventos y mercados (Python).
Equivalente exacto de backend/normalization.js.
Fuente única de verdad para el scraper.
"""
import re
import unicodedata

TEAM_MAP = {
    'r.': 'real', 'atl.': 'atletico', 'athl.': 'atletico', 'd.': 'deportivo',
    'n.': 'nacional', 'u.': 'universidad', 'ind.': 'independiente', 'sp.': 'sporting',
    'sport.': 'sporting', 'belg.': 'belgrano', 'gim.': 'gimnasia', 'inst.': 'instituto',
    'est.': 'estudiantes', 'col.': 'colon', 'arg.': 'argentinos', 's.': 'san',
    'sa.': 'santa', 'c.': 'club', 'j.': 'juan', 'l.': 'los', 'la.': 'las',
    'p.': 'puerto', 'sao': 'sao', 'pal.': 'palmeiras', 'fla.': 'flamengo',
    'flu.': 'fluminense', 'san.': 'santos', 'cor.': 'corinthians', 'cru.': 'cruzeiro',
    'gre.': 'gremio', 'int.': 'internacional', 'vasc.': 'vasco', 'bot.': 'botafogo',
    'fort.': 'fortaleza', 'bah.': 'bahia', 'brag.': 'bragantino', 'cui.': 'cuiaba',
    'juv.': 'juventude', 'bay.': 'bayern', 'lev.': 'leverkusen', 'bor.': 'borussia',
    'glad.': 'gladbach', 'chel.': 'chelsea', 'ars.': 'arsenal', 'liv.': 'liverpool',
    'manc.': 'manchester', 'tott.': 'tottenham', 'spurs': 'tottenham', 'wolf.': 'wolves',
    'newc.': 'newcastle', 'leic.': 'leicester', 'ful.': 'fulham', 'brent.': 'brentford',
    'bour.': 'bournemouth', 'nott.': 'nottingham',
}

STOP_WORDS = [
    'ud', 'fc', 'cf', 'cd', 'sc', 'ac', 'ad', 'fbc', 'ec', 'club', 'sociedad',
    'asociacion', 'deportivo', 'athletic', 'atletico', 'sporting', 'real', 'union',
    'universidad', 'nacional', 'independiente', 'sport', 'sao',
]


def remove_accents(s: str) -> str:
    n = unicodedata.normalize('NFD', s)
    return re.sub(r'[\u0300-\u036f]', '', n)


def normalize_text(s: str) -> str:
    """Full text normalization: lowercase, strip accents, normalize whitespace.
    Drop-in replacement for local _normalize() functions in scrapers."""
    n = s.lower().strip()
    n = unicodedata.normalize('NFD', n)
    n = re.sub(r'[\u0300-\u036f]', '', n)
    n = re.sub(r'\s+', ' ', n).strip()
    return n


def _remove_team_abbrevs(s: str) -> str:
    for abbr, full in TEAM_MAP.items():
        pattern = r'\b' + re.escape(abbr) + r'\b'
        s = re.sub(pattern, full, s, flags=re.IGNORECASE)
    return s


def _remove_stop_words(s: str) -> str:
    pattern = r'\b(' + '|'.join(STOP_WORDS) + r')\b'
    return re.sub(pattern, '', s, flags=re.IGNORECASE)


def extract_category(s: str) -> str:
    sl = (s or '').lower()
    if re.search(r'\[f\]|\(f\)|\bf\b|femenin|women|ladies|dames|femmes', sl):
        return 'fem'
    if re.search(r'reserves|reserva|reserve', sl):
        return 'res'
    if re.search(r'u23|sub\s*23', sl):
        return 'u23'
    if re.search(r'u21|sub\s*21', sl):
        return 'u21'
    if re.search(r'u20|sub\s*20', sl):
        return 'u20'
    if re.search(r'u19|sub\s*19', sl):
        return 'u19'
    if re.search(r'u18|sub\s*18', sl):
        return 'u18'
    return ''


def clean_team(s: str) -> str:
    n = (s or '').lower()
    n = remove_accents(n)
    n = _remove_team_abbrevs(n)
    n = re.sub(r'\b(fc|cf|cd|sc|ac|ad|fbc|ec|ud|ca|csd|fk|sk|bk|sv|ff|if|afc|ssc|club|calcio|futbol|balompie|de|la|el|los|las|rj|sp|mg|rs|pr|ba|pe|ce|go)\b', ' ', n, flags=re.IGNORECASE)
    n = re.sub(r'\[f\]|\[m\]|\(f\)|\(m\)|\bf\b|wom(en)?|fem(enino)?|u\d+|sub\s*\d+', ' ', n, flags=re.IGNORECASE)
    n = re.sub(r'[^a-z0-9\s]', ' ', n)
    return re.sub(r'\s+', ' ', n).strip()


def clean_evento(s: str) -> str:
    if not s:
        return ''
    cat = extract_category(s)
    parts = re.split(r'\s+vs\.?\s+|\s+-\s+|\s+v\s+', s, flags=re.IGNORECASE)
    if len(parts) >= 2:
        t1 = clean_team(parts[0])
        t2 = clean_team(parts[1])
        # Se respeta el orden local/visitante: "Ayr vs Morton" y "Morton vs Ayr" son partidos distintos
        ev_key = f"{t1} __vs__ {t2}"
        return f"{ev_key}__{cat}" if cat else ev_key
    clean = clean_team(s)
    return f"{clean}__{cat}" if cat else clean


def clean_mercado(s: str) -> str:
    n = (s or '').lower()
    n = remove_accents(n)
    n = re.sub(r'[^a-z0-9\s/]', '', n)
    n = re.sub(r'\s+', ' ', n).strip()
    n = re.sub(r' - (uefa|conmebol|concacaf|fifa|liga|primera|segunda|tercera|copa|champions|europa|sudamericana|libertadores|premier|serie|bundesliga|ligue|eredivisie|primeira|superliga|championship|league|cup|trophy|challenge|qualifiers|playoffs|clausura|apertura|final|regular|season|torneo|campeonato|division|grupo|fase|ronda|jornada|fecha|temporada)[^a-z0-9]*.*$', '', n, flags=re.IGNORECASE)
    return n or 'MERCADO'


def canonical_mercado(raw_name: str) -> str | None:
    """Delegate to market_mapping.detectar for canonical lookup."""
    from core.market_mapping import detectar
    result = detectar(raw_name)
    return result[0] if result else None


def es_side_a(seleccion: str) -> bool:
    if not seleccion:
        return False
    s = remove_accents(seleccion).upper()
    s = re.sub(r'[^A-Z0-9\s]', '', s)
    key = s.split()[0] if s.split() else ''
    return key in ('MAS', 'MASDE', 'MS', 'OVER', 'OV', 'SI', 'HOME', 'LOCAL', '1', 'EMPATE', 'DRAW')


def es_side_b(seleccion: str) -> bool:
    if not seleccion:
        return False
    s = remove_accents(seleccion).upper()
    s = re.sub(r'[^A-Z0-9\s]', '', s)
    key = s.split()[0] if s.split() else ''
    return key in ('MENOS', 'MNOS', 'UNDER', 'UND', 'NO', 'AWAY', 'VISITANTE', '2', 'EMPATE', 'DRAW')


def extraer_linea(seleccion: str) -> float | None:
    if not seleccion:
        return None
    m = re.search(r'(\d+(?:\.\d+)?)', seleccion)
    return float(m.group(1)) if m else None


def es_mercado_valido(mercado: str) -> bool:
    m = mercado.lower().strip()
    if not m or (len(m) < 5 and m != '1x2'):
        return False
    if re.search(r'doble\s*oportunidad', m):
        return False
    if re.search(r'proximos?\s*partidos', m):
        return False
    return True


def validar_odd(d: dict) -> list[str]:
    errors = []
    if not d.get('evento') or not isinstance(d['evento'], str):
        errors.append('evento requerido')
    if not d.get('casa') or not isinstance(d['casa'], str):
        errors.append('casa requerida')
    if not d.get('seleccion') or not isinstance(d['seleccion'], str):
        errors.append('seleccion requerida')
    try:
        cuota = float(d.get('cuota', 0))
        if cuota < 1.01 or cuota > 100:
            errors.append(f'cuota invalida: {d.get("cuota")}')
    except (TypeError, ValueError):
        errors.append(f'cuota invalida: {d.get("cuota")}')
    if d.get('mercado') and not isinstance(d['mercado'], str):
        errors.append('mercado invalido')
    if d.get('mercado') and re.search(r'doble\s*oportunidad', d['mercado'].lower()):
        errors.append('mercado Doble Oportunidad no permitido')
    return errors


def es_cuota_sospechosa(cuota) -> bool:
    try:
        c = float(cuota)
    except (TypeError, ValueError):
        return True
    return c < 1.01 or c > 50


def levenshtein(a: str, b: str) -> int:
    m, n = len(a), len(b)
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i
    for j in range(n + 1):
        dp[0][j] = j
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            dp[i][j] = min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + (0 if a[i - 1] == b[j - 1] else 1)
            )
    return dp[m][n]


def _invertir_clave_evento(k: str) -> str:
    """'a __vs__ b__fem' -> 'b __vs__ a__fem'"""
    m = re.match(r'^(.*?) __vs__ (.*?)(__[a-z0-9]+)?$', k or '')
    return f"{m.group(2)} __vs__ {m.group(1)}{m.group(3) or ''}" if m else k


def eventos_similares(ev1: str, ev2: str) -> bool:
    n1 = clean_evento(ev1)
    n2 = clean_evento(ev2)
    if n1 == n2:
        return True
    if _invertir_clave_evento(n1) == n2:
        return False  # mismos equipos con local/visitante invertido = otro partido
    dist = levenshtein(n1, n2)
    max_len = max(len(n1), len(n2))
    if max_len == 0:
        return False
    similarity = 1 - dist / max_len
    return similarity >= 0.8
