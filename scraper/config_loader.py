"""
Config loader - Carga configuración desde config.yaml
Singleton pattern para acceso global a la configuración.
"""
import yaml
import os
from pathlib import Path
from typing import Any, Dict, Optional
import threading


class Config:
    _instance = None
    _lock = threading.Lock()
    _config: Optional[Dict] = None
    _config_path: Optional[Path] = None

    def __new__(cls):
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = super().__new__(cls)
        return cls._instance

    def load(self, path: str = None):
        """Carga config.yaml desde ruta dada o busca en ubicaciones estándar."""
        if path:
            self._config_path = Path(path)
        elif self._config_path is None:
            # Buscar en directorio actual, padre, y raíz del proyecto
            search_paths = [
                Path.cwd() / "config.yaml",
                Path(__file__).parent.parent.parent / "config.yaml",
                Path(__file__).parent.parent / "config.yaml",
            ]
            for p in search_paths:
                if p.exists():
                    self._config_path = p
                    break

        if self._config_path and self._config_path.exists():
            with open(self._config_path, 'r', encoding='utf-8') as f:
                self._config = yaml.safe_load(f)
            print(f"[Config] Cargado desde: {self._config_path}")
        else:
            self._config = self._default_config()
            print("[Config] Usando configuración por defecto")

        return self._config

    def _default_config(self) -> Dict:
        """Configuración mínima por defecto si no hay archivo."""
        return {
            "defaults": {
                "blocked_canonical": [],
                "altenar_allowed_type_ids": [],
                "altenar_blocked_type_ids": [],
                "timeouts": {"default": 120},
                "browser_pool": {"max_contexts": 3, "headless": True, "args": []},
            },
            "casas": {},
            "production": {
                "interval_seconds": 600,
                "parallel_batch_size": 3,
            },
            "backend": {
                "host": "127.0.0.1",
                "port": 3000,
                "redis_url": "redis://localhost:6379",
                "cache_ttl_seconds": 10,
            },
            "surebet": {
                "min_roi_percent": -20.0,
                "max_buffer_age_ms": 300000,
                "max_events": 5000,
            }
        }

    def get(self, key: str, default: Any = None) -> Any:
        """Acceso con dot notation: config.get('defaults.timeouts.default')"""
        if self._config is None:
            self.load()
        keys = key.split('.')
        val = self._config
        for k in keys:
            if isinstance(val, dict):
                val = val.get(k)
            else:
                return default
            if val is None:
                return default
        return val

    def get_casa(self, casa_name: str) -> Dict:
        """Obtiene config de una casa específica con merge de defaults."""
        if self._config is None:
            self.load()
        casa_config = self._config.get("casas", {}).get(casa_name, {})
        if not casa_config:
            return {}
        # Merge con defaults
        defaults = self._config.get("defaults", {})
        merged = {**defaults, **casa_config}
        return merged

    def get_enabled_casas(self) -> Dict[str, Dict]:
        """Retorna solo casas habilitadas."""
        if self._config is None:
            self.load()
        return {
            name: cfg for name, cfg in self._config.get("casas", {}).items()
            if cfg.get("enabled", False)
        }

    @property
    def timeouts(self) -> Dict[str, int]:
        return self.get("defaults.timeouts", {"default": 120})

    @property
    def production_interval(self) -> int:
        return self.get("production.interval_seconds", 600)

    @property
    def parallel_batch_size(self) -> int:
        return self.get("production.parallel_batch_size", 3)

    @property
    def backend_url(self) -> str:
        host = self.get("backend.host", "127.0.0.1")
        port = self.get("backend.port", 3000)
        return f"http://{host}:{port}"

    @property
    def redis_url(self) -> str:
        return self.get("backend.redis_url", "redis://localhost:6379")

    @property
    def cache_ttl(self) -> int:
        return self.get("backend.cache_ttl_seconds", 10)


# Singleton instance
config = Config()


def get_config() -> Config:
    """Helper para obtener la instancia de config."""
    return config


if __name__ == "__main__":
    # Test
    cfg = get_config()
    cfg.load()
    print(f"Backend URL: {cfg.backend_url}")
    print(f"Timeouts: {cfg.timeouts}")
    print(f"Casas habilitadas: {list(cfg.get_enabled_casas().keys())}")
    print(f"OlimpoBet config: {cfg.get_casa('OlimpoBet')}")