"""
Gestor de sesiones persistente para scrapers.
Guarda/carga cookies entre ejecuciones para evitar re-ejecutar challenges WAF/Cloudflare.
"""
import json, os, time
from pathlib import Path


SESSION_DIR = Path(__file__).parent.parent / "tmp" / "sessions"


def _ensure_dir():
    SESSION_DIR.mkdir(parents=True, exist_ok=True)


def _casa_key(casa: str) -> str:
    """Normalize casa name for filename: lowercase, spaces->underscores."""
    return casa.lower().replace(" ", "_")


def save_cookies(context, casa: str):
    """Guarda cookies del context de Playwright a disco."""
    _ensure_dir()
    try:
        cookies = context.cookies()
        filepath = SESSION_DIR / f"{_casa_key(casa)}_cookies.json"
        filepath.write_text(json.dumps(cookies, indent=2))
        print(f"  [{casa}] Cookies guardadas: {len(cookies)}")
        return True
    except Exception as e:
        print(f"  [{casa}] Error guardando cookies: {e}")
        return False


def load_cookies(context, casa: str) -> bool:
    """Carga cookies desde disco al context de Playwright."""
    _ensure_dir()
    filepath = SESSION_DIR / f"{_casa_key(casa)}_cookies.json"
    if not filepath.exists():
        return False
    try:
        cookies = json.loads(filepath.read_text())
        if not cookies:
            return False
        context.add_cookies(cookies)
        print(f"  [{casa}] Cookies cargadas: {len(cookies)}")
        return True
    except Exception as e:
        print(f"  [{casa}] Error cargando cookies: {e}")
        return False


def clear_cookies(casa: str):
    """Elimina cookies guardadas para forzar nueva sesión."""
    filepath = SESSION_DIR / f"{_casa_key(casa)}_cookies.json"
    if filepath.exists():
        filepath.unlink()
        print(f"  [{casa}] Cookies eliminadas")


def has_saved_cookies(casa: str) -> bool:
    """Verifica si existen cookies guardadas."""
    filepath = SESSION_DIR / f"{_casa_key(casa)}_cookies.json"
    return filepath.exists() and filepath.stat().st_size > 10


def get_cookie_age(casa: str) -> float:
    """Retorna edad de las cookies en horas."""
    filepath = SESSION_DIR / f"{_casa_key(casa)}_cookies.json"
    if not filepath.exists():
        return -1
    age_seconds = time.time() - filepath.stat().st_mtime
    return age_seconds / 3600
