"""
BaseScraper - Clase base unificada para todos los scrapers.
Incluye: retry con backoff, circuit breaker, métricas, context pooling, config-driven.
"""
import os
import time
import logging
import threading
from abc import ABC, abstractmethod
from functools import wraps
from typing import Optional, Dict, Any, List
from dataclasses import dataclass, field
from datetime import datetime
from contextlib import contextmanager

try:
    import redis
except ImportError:
    redis = None

try:
    from playwright.sync_api import sync_playwright, Browser, BrowserContext, Page
    from playwright_stealth import stealth_sync
except ImportError:
    sync_playwright = None
    Browser = None
    BrowserContext = None
    Page = None
    stealth_sync = None

# Config-driven
try:
    from config_loader import get_config
except ImportError:
    get_config = None

logger = logging.getLogger(__name__)


@dataclass
class ScraperMetrics:
    """Métricas por scraper."""
    name: str
    runs: int = 0
    successes: int = 0
    failures: int = 0
    total_odds: int = 0
    total_latency_ms: float = 0.0
    last_run: Optional[datetime] = None
    last_error: Optional[str] = None
    consecutive_failures: int = 0


@dataclass
class CircuitBreakerState:
    """Estado del circuit breaker."""
    failures: int = 0
    last_failure: float = 0
    state: str = "closed"  # closed, open, half-open
    failure_threshold: int = 5
    recovery_timeout: int = 60  # seconds


class CircuitBreaker:
    """Circuit breaker simple para evitar cascada de fallos."""

    def __init__(self, name: str, failure_threshold: int = 5, recovery_timeout: int = 60):
        self.name = name
        self.state = CircuitBreakerState(failure_threshold=failure_threshold, recovery_timeout=recovery_timeout)
        self._lock = threading.Lock()

    def call(self, func, *args, **kwargs):
        with self._lock:
            if self.state.state == "open":
                if time.time() - self.state.last_failure > self.state.recovery_timeout:
                    self.state.state = "half-open"
                    logger.info(f"[{self.name}] Circuit breaker: half-open")
                else:
                    raise Exception(f"Circuit breaker OPEN for {self.name}")

        try:
            result = func(*args, **kwargs)
            with self._lock:
                self.state.failures = 0
                self.state.state = "closed"
            return result
        except Exception as e:
            with self._lock:
                self.state.failures += 1
                self.state.last_failure = time.time()
                if self.state.failures >= self.state.failure_threshold:
                    self.state.state = "open"
                    logger.error(f"[{self.name}] Circuit breaker OPENED after {self.state.failures} failures")
            raise

    def is_available(self) -> bool:
        with self._lock:
            if self.state.state == "open":
                if time.time() - self.state.last_failure > self.state.recovery_timeout:
                    return True
                return False
            return True


def retry_with_backoff(max_retries: int = 3, base_delay: float = 1.0, max_delay: float = 30.0,
                       exponential_base: float = 2.0, exceptions: tuple = (Exception,)):
    """Decorator para retry con exponential backoff."""
    def decorator(func):
        @wraps(func)
        def wrapper(*args, **kwargs):
            last_exception = None
            for attempt in range(max_retries + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions as e:
                    last_exception = e
                    if attempt < max_retries:
                        delay = min(base_delay * (exponential_base ** attempt), max_delay)
                        logger.warning(f"[{func.__name__}] Attempt {attempt + 1}/{max_retries + 1} failed: {e}. Retrying in {delay:.1f}s")
                        time.sleep(delay)
                    else:
                        logger.error(f"[{func.__name__}] All {max_retries + 1} attempts failed")
            raise last_exception
        return wrapper
    return decorator


class BrowserPool:
    """Pool de contextos de Playwright reutilizables."""

    def __init__(self, max_contexts: int = None, headless: bool = None, browser_args: list = None):
        cfg = get_config() if get_config else None
        self.max_contexts = max_contexts or (cfg.get("defaults.browser_pool.max_contexts") if cfg else 3)
        self.headless = headless if headless is not None else (cfg.get("defaults.browser_pool.headless") if cfg else True)
        self.browser_args = browser_args or (cfg.get("defaults.browser_pool.args") if cfg else [
            "--disable-blink-features=AutomationControlled", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"
        ])
        self._playwright = None
        self._browser: Optional[Browser] = None
        self._contexts: List[BrowserContext] = []
        self._available: List[BrowserContext] = []
        self._in_use: Dict[int, BrowserContext] = {}
        self._lock = threading.Lock()
        self._initialized = False

    def initialize(self):
        """Inicializa el browser pool (llamar una vez al inicio)."""
        with self._lock:
            if self._initialized:
                return
            if sync_playwright is None:
                raise RuntimeError("Playwright no instalado")
            self._playwright = sync_playwright().__enter__()
            proxy_cfg = self._get_proxy()
            self._browser = self._playwright.chromium.launch(
                headless=self.headless,
                args=self.browser_args,
                proxy=proxy_cfg,
            )
            # Pre-create contexts
            for _ in range(self.max_contexts):
                ctx = self._create_context()
                self._contexts.append(ctx)
                self._available.append(ctx)
            self._initialized = True
            logger.info(f"BrowserPool inicializado con {self.max_contexts} contextos")

    def _get_proxy(self):
        """Override en subclass para proxy custom."""
        return None

    def _create_context(self) -> BrowserContext:
        """Crea un nuevo contexto con stealth."""
        ctx = self._browser.new_context(
            viewport={"width": 1920, "height": 1080},
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            locale="es-PE",
            timezone_id="America/Lima",
        )
        if stealth_sync:
            stealth_sync(ctx)
        return ctx

    @contextmanager
    def acquire(self):
        """Adquiere un contexto del pool."""
        ctx = None
        with self._lock:
            if not self._available:
                # Crear uno nuevo si hay espacio
                if len(self._contexts) < self.max_contexts:
                    ctx = self._create_context()
                    self._contexts.append(ctx)
                else:
                    raise RuntimeError("No hay contextos disponibles en el pool")
            else:
                ctx = self._available.pop()
            self._in_use[id(ctx)] = ctx
        try:
            yield ctx
        finally:
            with self._lock:
                if id(ctx) in self._in_use:
                    del self._in_use[id(ctx)]
                if ctx not in self._available:
                    self._available.append(ctx)

    def close(self):
        """Cierra todo el pool."""
        with self._lock:
            for ctx in self._contexts:
                try:
                    ctx.close()
                except Exception:
                    pass
            if self._browser:
                try:
                    self._browser.close()
                except Exception:
                    pass
            if self._playwright:
                try:
                    self._playwright.__exit__(None, None, None)
                except Exception:
                    pass
            self._contexts.clear()
            self._available.clear()
            self._in_use.clear()
            self._initialized = False


# Global browser pool (singleton)
_browser_pool: Optional[BrowserPool] = None
_pool_lock = threading.Lock()


def get_browser_pool(max_contexts: int = 3, headless: bool = True) -> BrowserPool:
    """Obtiene el pool global de browsers."""
    global _browser_pool
    with _pool_lock:
        if _browser_pool is None:
            _browser_pool = BrowserPool(max_contexts=max_contexts, headless=headless)
            _browser_pool.initialize()
        return _browser_pool


def close_browser_pool():
    """Cierra el pool global."""
    global _browser_pool
    with _pool_lock:
        if _browser_pool:
            _browser_pool.close()
            _browser_pool = None


class BaseScraper(ABC):
    """
    Clase base para todos los scrapers.
    Uso:
        class MiScraper(BaseScraper):
            CASA = "MiCasa"
            def scrape(self):
                # implementar lógica
                return odds_list
    """

    CASA: str = ""
    REQUIRES_BROWSER: bool = True
    MAX_RETRIES: int = 3
    CIRCUIT_BREAKER_THRESHOLD: int = 5
    CIRCUIT_BREAKER_TIMEOUT: int = 120  # 2 minutos

    def __init__(self, redis_url: Optional[str] = None):
        self.casa = self.CASA or self.__class__.__name__.replace("Scraper", "")
        self.metrics = ScraperMetrics(name=self.casa)
        self.circuit_breaker = CircuitBreaker(
            self.casa,
            failure_threshold=self.CIRCUIT_BREAKER_THRESHOLD,
            recovery_timeout=self.CIRCUIT_BREAKER_TIMEOUT
        )
        self._redis = None
        if redis and redis_url:
            try:
                self._redis = redis.from_url(redis_url, decode_responses=True)
            except Exception:
                pass

    def _record_metric(self, success: bool, odds_count: int = 0, latency_ms: float = 0, error: str = None):
        """Registra métricas del scrape."""
        self.metrics.runs += 1
        self.metrics.last_run = datetime.now()
        self.metrics.total_latency_ms += latency_ms
        if success:
            self.metrics.successes += 1
            self.metrics.total_odds += odds_count
            self.metrics.consecutive_failures = 0
        else:
            self.metrics.failures += 1
            self.metrics.consecutive_failures += 1
            self.metrics.last_error = error

        # Push a Redis si está disponible
        if self._redis:
            try:
                key = f"scraper:metrics:{self.casa}"
                self._redis.hset(key, mapping={
                    "runs": self.metrics.runs,
                    "successes": self.metrics.successes,
                    "failures": self.metrics.failures,
                    "total_odds": self.metrics.total_odds,
                    "avg_latency_ms": round(self.metrics.total_latency_ms / max(self.metrics.runs, 1), 2),
                    "last_run": self.metrics.last_run.isoformat() if self.metrics.last_run else "",
                    "last_error": self.metrics.last_error or "",
                    "consecutive_failures": self.metrics.consecutive_failures,
                })
                self._redis.expire(key, 86400)  # 24h TTL
            except Exception:
                pass

    @abstractmethod
    def scrape(self) -> List[Dict[str, Any]]:
        """
        Implementar en subclass.
        Debe retornar lista de dicts con keys: evento, casa, mercado, seleccion, cuota, ...
        """
        pass

    @retry_with_backoff(max_retries=3, base_delay=1.0, max_delay=15.0)
    def _safe_scrape(self) -> List[Dict[str, Any]]:
        """Wrapper con retry para el scrape principal."""
        return self.scrape()

    def execute(self) -> int:
        """Ejecuta el scraper con circuit breaker y métricas."""
        if not self.circuit_breaker.is_available():
            logger.warning(f"[{self.casa}] Circuit breaker open, skipping")
            self._record_metric(False, error="Circuit breaker open")
            return 0

        start_time = time.time()
        try:
            odds = self.circuit_breaker.call(self._safe_scrape)
            latency_ms = (time.time() - start_time) * 1000
            self._record_metric(True, odds_count=len(odds), latency_ms=latency_ms)
            logger.info(f"[{self.casa}] OK - {len(odds)} odds en {latency_ms:.0f}ms")
            return len(odds)
        except Exception as e:
            latency_ms = (time.time() - start_time) * 1000
            self._record_metric(False, latency_ms=latency_ms, error=str(e))
            logger.error(f"[{self.casa}] FAILED: {e}")
            return 0

    def get_metrics(self) -> Dict[str, Any]:
        """Retorna métricas actuales."""
        return {
            "casa": self.casa,
            "runs": self.metrics.runs,
            "successes": self.metrics.successes,
            "failures": self.metrics.failures,
            "success_rate": round(self.metrics.successes / max(self.metrics.runs, 1) * 100, 1),
            "total_odds": self.metrics.total_odds,
            "avg_latency_ms": round(self.metrics.total_latency_ms / max(self.metrics.runs, 1), 1),
            "last_run": self.metrics.last_run.isoformat() if self.metrics.last_run else None,
            "last_error": self.metrics.last_error,
            "consecutive_failures": self.metrics.consecutive_failures,
            "circuit_breaker": self.circuit_breaker.state.state,
        }


class BrowserScraper(BaseScraper):
    """Base para scrapers que necesitan Playwright."""

    REQUIRES_BROWSER = True
    BROWSER_POOL_SIZE: int = 2

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._pool = None

    def _get_pool(self) -> BrowserPool:
        if self._pool is None:
            self._pool = get_browser_pool(max_contexts=self.BROWSER_POOL_SIZE)
        return self._pool

    @contextmanager
    def browser_context(self):
        """Context manager para obtener página del pool."""
        pool = self._get_pool()
        with pool.acquire() as ctx:
            page = ctx.new_page()
            page.set_default_timeout(60000)
            try:
                yield page
            finally:
                page.close()


class APIScraper(BaseScraper):
    """Base para scrapers que usan APIs directas (sin browser)."""

    REQUIRES_BROWSER = False

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._session = None

    def _get_session(self):
        """Lazy session creation."""
        if self._session is None:
            import requests
            self._session = requests.Session()
            self._session.headers.update({
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            })
        return self._session

    @property
    def session(self):
        """Acceso lazy a la sesión HTTP (compatible con base_altenar y otros)."""
        return self._get_session()