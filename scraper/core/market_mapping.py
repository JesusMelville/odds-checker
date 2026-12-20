"""
Centralized market name mapper.
- Loads general aliases from market_variants.py (substring matching)
- Loads casa-specific overrides from market_aliases.json (exact match, casa-first)
- All scrapers use this single mapper instead of hardcoded maps
"""
import json, os, re, unicodedata
from core.market_variants import VARIANTES_SORTED

_JSON_PATH = os.path.join(os.path.dirname(__file__), "market_aliases.json")

# Cache
_CASA_OVERRIDES = None
_CASA_LONGEST_FIRST = {}

BLOCKED_CANONICAL = {
    "Tiros al Arco - Mas/Menos",
    "Tiros al Arco 1er Tiempo - Mas/Menos",
    "Tiros al Arco 2do Tiempo - Mas/Menos",
    "Tiros al Arco Asiatico - Mas/Menos",
}

def _load_overrides():
    global _CASA_OVERRIDES
    if _CASA_OVERRIDES is not None:
        return
    if not os.path.exists(_JSON_PATH):
        _CASA_OVERRIDES = {}
        return
    with open(_JSON_PATH, "r", encoding="utf-8") as f:
        raw = json.load(f)
    _CASA_OVERRIDES = {}
    for casa, mapping in raw.items():
        sorted_list = sorted(mapping.items(), key=lambda x: -len(x[0]))
        _CASA_OVERRIDES[casa] = sorted_list


def _normalize(text: str) -> str:
    n = text.lower().strip()
    n = unicodedata.normalize("NFD", n)
    n = re.sub(r"[\u0300-\u036f]", "", n)
    n = n.replace("\u00aa", "a")  # feminine ordinal (ª) -> a
    n = n.replace("\u00ba", "o")  # masculine ordinal (º) -> o
    n = re.sub(r"[-_/]+", " ", n)
    n = re.sub(r"\s+", " ", n).strip()
    return n


def _lookup_unidad(canonical: str) -> str:
    for _, (canonico, unidad) in VARIANTES_SORTED:
        if canonico == canonical:
            return unidad
    return ""


def _word_match(pattern: str, text: str) -> bool:
    """Match pattern as whole word/phrase (not partial substring)."""
    escaped = re.escape(pattern)
    return bool(re.search(r'(?<![a-z0-9])' + escaped + r'(?![a-z0-9])', text))

def _strip_team_qualifier(text: str) -> str:
    """Strip Kambi team qualifiers like 'by KFUM', 'By Rosenborg', 'por parte de Ceará', etc."""
    text = re.sub(r'\s+[Bb][Yy]\s+[\w][\w\s\-]*?(?=\s+-\s|\s*$)', '', text)
    text = re.sub(r'\s+por\s+parte\s+de\s+[\w][\w\s\-]*?(?=\s+-\s|\s*$)', '', text)
    return text


def detectar(raw_name: str, casa: str = "") -> tuple | None:
    """
    Returns (canonical_name, unidad) or None.
    Collects all matching patterns (casa + general) and returns the longest match.
    """
    _load_overrides()

    n = _normalize(raw_name)
    n_clean = _strip_team_qualifier(n)

    best = None
    best_len = 0

    # 1. Casa overrides
    if casa and casa in _CASA_OVERRIDES:
        for pattern, canonical in _CASA_OVERRIDES[casa]:
            p = _normalize(pattern)
            if _word_match(p, n) or _word_match(p, n_clean):
                if canonical not in BLOCKED_CANONICAL:
                    if len(p) > best_len:
                        best_len = len(p)
                        best = (canonical, _lookup_unidad(canonical))
                else:
                    return None

    # 2. General variants (already sorted longest-first)
    if not best:
        for variante, (canonico, unidad) in VARIANTES_SORTED:
            if _word_match(variante, n) or _word_match(variante, n_clean):
                if canonico not in BLOCKED_CANONICAL:
                    best = (canonico, unidad)
                    break
                return None

    # Structural half qualifiers fallback (never map half to full match, prioritize specific units)
    if best:
        canon_name, canon_unit = best
        if canon_name in ("Tarjetas - Mas/Menos", "Tarjetas 1er Tiempo - Mas/Menos", "Tarjetas 2do Tiempo - Mas/Menos") or "tarjeta" in n or "card" in n:
            if re.search(r'\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b', n):
                best = ("Tarjetas 1er Tiempo - Mas/Menos", "tarjetas")
            elif re.search(r'\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b', n):
                best = ("Tarjetas 2do Tiempo - Mas/Menos", "tarjetas")
            else:
                best = ("Tarjetas - Mas/Menos", "tarjetas")
        elif canon_name in ("Tiros de Esquina - Mas/Menos", "Tiros de Esquina 1er Tiempo - Mas/Menos", "Tiros de Esquina 2do Tiempo - Mas/Menos") or "esquina" in n or "corner" in n:
            if re.search(r'\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b', n):
                best = ("Tiros de Esquina 1er Tiempo - Mas/Menos", "córners")
            elif re.search(r'\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b', n):
                best = ("Tiros de Esquina 2do Tiempo - Mas/Menos", "córners")
            else:
                best = ("Tiros de Esquina - Mas/Menos", "córners")
        elif canon_name in ("Apuesta Sin Empate", "1er Tiempo - Apuesta Sin Empate", "2do Tiempo - Apuesta Sin Empate") or "empate" in n or "dnb" in n:
            if re.search(r'\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b', n):
                best = ("1er Tiempo - Apuesta Sin Empate", "")
            elif re.search(r'\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b', n):
                best = ("2do Tiempo - Apuesta Sin Empate", "")
            else:
                best = ("Apuesta Sin Empate", "")
        elif canon_name in ("Goles - Mas/Menos", "Goles 1er Tiempo - Mas/Menos", "Goles 2do Tiempo - Mas/Menos", "1er Tiempo - Goles Mas/Menos", "2do Tiempo - Goles Mas/Menos") or "goles" in n or "gol" in n:
            if re.search(r'\b(1er tiempo|1er t|1ra mitad|1a mitad|primer tiempo|1st half|first half)\b', n):
                best = ("Goles 1er Tiempo - Mas/Menos", "goles")
            elif re.search(r'\b(2do tiempo|2do t|2da mitad|2a mitad|segundo tiempo|2nd half|second half)\b', n):
                best = ("Goles 2do Tiempo - Mas/Menos", "goles")
            else:
                best = ("Goles - Mas/Menos", "goles")

    return best


def get_unidad(canonical_name: str) -> str:
    return _lookup_unidad(canonical_name)


def detectar_key(raw_key: str, casa: str = "") -> tuple | None:
    """Exact key match (no substring) — for cases like Stake API keys."""
    _load_overrides()
    n = _normalize(raw_key)

    if casa and casa in _CASA_OVERRIDES:
        for pattern, canonical in _CASA_OVERRIDES[casa]:
            if _normalize(pattern) == n:
                if canonical not in BLOCKED_CANONICAL:
                    return (canonical, _lookup_unidad(canonical))
                return None

    for variante, (canonico, unidad) in VARIANTES_SORTED:
        if variante == n:
            if canonico not in BLOCKED_CANONICAL:
                return (canonico, unidad)
            return None

    return None


def list_canonical() -> list[dict]:
    """Return all known canonical markets with unidad."""
    seen = {}
    for _, (canonico, unidad) in VARIANTES_SORTED:
        if canonico not in seen:
            seen[canonico] = {"nombre": canonico, "unidad": unidad}
    return list(seen.values())


def list_all_casa_aliases() -> dict:
    """Returns {casa: [{raw: ..., canonical: ...}, ...], ...}"""
    _load_overrides()
    result = {}
    for casa, pairs in _CASA_OVERRIDES.items():
        result[casa] = [{"raw": r, "canonical": c} for r, c in pairs]
    return result


def list_casa_overrides(casa: str) -> list[dict]:
    """Return (raw_name, canonical) pairs for a casa from JSON."""
    _load_overrides()
    raw = _CASA_OVERRIDES.get(casa, [])
    # raw is list of (raw, canonical) tuples
    return [{"raw": r, "canonical": c} for r, c in raw]


def add_alias(raw_name: str, canonical: str, casa: str = ""):
    """Add a new alias at runtime. If casa is given, it's casa-specific."""
    _load_overrides()
    if casa not in _CASA_OVERRIDES:
        _CASA_OVERRIDES[casa] = []
    # Avoid duplicates
    for i, (r, c) in enumerate(_CASA_OVERRIDES[casa]):
        if r.lower() == raw_name.lower():
            _CASA_OVERRIDES[casa][i] = (raw_name, canonical)
            break
    else:
        _CASA_OVERRIDES[casa].append((raw_name, canonical))
    # Resort by length
    _CASA_OVERRIDES[casa].sort(key=lambda x: -len(x[0]))
    _save()


def _save():
    raw = {}
    for casa, pairs in _CASA_OVERRIDES.items():
        raw[casa] = {r: c for r, c in pairs}
    with open(_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(raw, f, ensure_ascii=False, indent=2)
