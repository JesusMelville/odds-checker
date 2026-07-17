"""
Configuración de proxies con rotación para evasión anti-bot.
Soporta:
  - Proxies fijos (URL directa con auth)
  - Lista de proxies (rotación aleatoria)
  - Providers externos: BrightData, Oxylabs, Smartproxy, etc.
  - Rotación por request (cada llamada devuelve un proxy distinto)
"""
import os, random, re
from urllib.parse import urlparse


class ProxyRotator:
    """Rotador de proxies con soporte para múltiples fuentes."""

    def __init__(self):
        self._enabled = os.getenv("PROXY_ENABLED", "false").lower() == "true"
        self._list = self._parse_list(os.getenv("PROXY_LIST", ""))
        self._url = os.getenv("PROXY_URL", "")
        self._username = os.getenv("PROXY_USER", "")
        self._password = os.getenv("PROXY_PASS", "")
        self._provider = os.getenv("PROXY_PROVIDER", "").lower()
        self._rotation = os.getenv("PROXY_ROTATION", "request").lower()
        self._current_index = 0
        self._session_proxy = None

        # Providers conocidos
        self._providers = {
            "brightdata": self._parse_brightdata,
            "oxylabs": self._parse_oxylabs,
            "smartproxy": self._parse_smartproxy,
            "iproyal": self._parse_iproyal,
            "webshare": self._parse_webshare,
        }

    def _parse_list(self, raw: str) -> list:
        if not raw or raw.strip() == "":
            return []
        items = [s.strip() for s in raw.split(",") if s.strip()]
        result = []
        for item in items:
            if not item.startswith("http"):
                item = f"http://{item}"
            result.append(item)
        return result

    def _parse_brightdata(self) -> list:
        host = os.getenv("BRIGHTDATA_HOST", "brd.superproxy.io")
        port = os.getenv("BRIGHTDATA_PORT", "22225")
        user = os.getenv("BRIGHTDATA_USER", "")
        pwd = os.getenv("BRIGHTDATA_PASS", "")
        if user and pwd:
            return [f"http://{user}:{pwd}@{host}:{port}"]
        return []

    def _parse_oxylabs(self) -> list:
        host = os.getenv("OXYLABS_HOST", "pr.oxylabs.io")
        port = os.getenv("OXYLABS_PORT", "7777")
        user = os.getenv("OXYLABS_USER", "")
        pwd = os.getenv("OXYLABS_PASS", "")
        if user and pwd:
            return [f"http://{user}:{pwd}@{host}:{port}"]
        return []

    def _parse_smartproxy(self) -> list:
        host = os.getenv("SMARTPROXY_HOST", "gate.smartproxy.com")
        port = os.getenv("SMARTPROXY_PORT", "10000")
        user = os.getenv("SMARTPROXY_USER", "")
        pwd = os.getenv("SMARTPROXY_PASS", "")
        if user and pwd:
            return [f"http://{user}:{pwd}@{host}:{port}"]
        return []

    def _parse_iproyal(self) -> list:
        host = os.getenv("IPROYAL_HOST", "geo.iproyal.com")
        port = os.getenv("IPROYAL_PORT", "12321")
        user = os.getenv("IPROYAL_USER", "")
        pwd = os.getenv("IPROYAL_PASS", "")
        if user and pwd:
            return [f"http://{user}:{pwd}@{host}:{port}"]
        return []

    def _parse_webshare(self) -> list:
        host = os.getenv("WEBSHARE_HOST", "p.webshare.io")
        port = os.getenv("WEBSHARE_PORT", "80")
        user = os.getenv("WEBSHARE_USER", "")
        pwd = os.getenv("WEBSHARE_PASS", "")
        if user and pwd:
            return [f"http://{user}:{pwd}@{host}:{port}"]
        return []

    def _build_proxy_list(self) -> list:
        """Construye la lista completa de proxies desde todas las fuentes."""
        proxies = []

        if self._list:
            proxies.extend(self._list)

        if self._provider and self._provider in self._providers:
            provider_proxies = self._providers[self._provider]()
            proxies.extend(provider_proxies)

        if self._url and not proxies:
            p = {"server": self._url}
            if self._username and self._password:
                p["username"] = self._username
                p["password"] = self._password
            proxies.append(p)

        return proxies

    def get_proxy(self):
        """Obtiene configuración de proxy para Playwright."""
        if not self._enabled:
            return None

        proxies = self._build_proxy_list()
        if not proxies:
            return None

        if self._rotation == "session":
            if self._session_proxy is None:
                self._session_proxy = random.choice(proxies) if isinstance(proxies, list) else proxies
            proxy_str = self._session_proxy
        else:
            proxy_str = random.choice(proxies) if isinstance(proxies, list) else proxies

        if isinstance(proxy_str, str):
            return self._parse_proxy_string(proxy_str)
        return proxy_str

    def _parse_proxy_string(self, proxy_str: str) -> dict:
        """Parsea string de proxy a dict de Playwright."""
        parsed = urlparse(proxy_str)
        result = {
            "server": f"{parsed.scheme}://{parsed.hostname}:{parsed.port}" if parsed.port else f"{parsed.scheme}://{parsed.hostname}"
        }
        if parsed.username:
            result["username"] = parsed.username
        if parsed.password:
            result["password"] = parsed.password
        return result

    def rotate(self):
        """Fuerza rotación del proxy de sesión."""
        self._session_proxy = None

    def is_enabled(self):
        return self._enabled


_rotator = ProxyRotator()


def get_proxy():
    """API compatible con código existente."""
    return _rotator.get_proxy()


def actualizar_desde_env():
    """Recarga configuración desde variables de entorno."""
    _rotator.__init__()


def rotate():
    """Fuerza rotación del proxy actual."""
    _rotator.rotate()


def get_requests_proxies():
    """Retorna un dict de proxies compatible con `requests` (requests.Session.proxies).
    Formato: {"http": "http://user:pass@host:port", "https": "http://user:pass@host:port"}
    Retorna None si el proxy no está habilitado.
    """
    if not _rotator._enabled:
        return None

    proxies = _rotator._build_proxy_list()
    if not proxies:
        return None

    # Elegir proxy (session o random)
    if _rotator._rotation == "session":
        if _rotator._session_proxy is None:
            _rotator._session_proxy = random.choice(proxies) if isinstance(proxies, list) else proxies
        proxy_str = _rotator._session_proxy
    else:
        proxy_str = random.choice(proxies) if isinstance(proxies, list) else proxies

    # Si ya es dict Playwright, reconstruir la URL
    if isinstance(proxy_str, dict):
        server = proxy_str.get("server", "")
        username = proxy_str.get("username", "")
        password = proxy_str.get("password", "")
        if username and password:
            parsed = urlparse(server)
            proxy_url = f"{parsed.scheme}://{username}:{password}@{parsed.hostname}:{parsed.port}" if parsed.port else f"{parsed.scheme}://{username}:{password}@{parsed.hostname}"
        else:
            proxy_url = server
    else:
        proxy_url = proxy_str

    return {"http": proxy_url, "https": proxy_url}
