"""Tests para config_loader."""
import sys
import os
import tempfile
import yaml

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from config_loader import Config


def _make_config(tmp_path, extra=None):
    data = {
        "defaults": {"timeouts": {"default": 120}, "browser_pool": {"max_contexts": 3, "headless": True, "args": []}},
        "casas": {
            "OlimpoBet": {"enabled": True, "url": "https://olimpobet.example"},
            "DoradoBet": {"enabled": False, "url": "https://dora.example"},
        },
        "production": {"interval_seconds": 900, "parallel_batch_size": 2},
        "backend": {"host": "127.0.0.1", "port": 3000, "cache_ttl_seconds": 10},
    }
    if extra:
        data.update(extra)
    p = os.path.join(tmp_path, "config.yaml")
    with open(p, "w", encoding="utf-8") as f:
        import yaml
        yaml.dump(data, f)
    return p, data


def test_load_resets_instance(tmp_path):
    cfg = Config()
    cfg.load(_make_config(tmp_path)[0])
    assert cfg.get("production.interval_seconds") == 900


def test_get_dot_notation(tmp_path):
    cfg = Config()
    cfg.load(_make_config(tmp_path)[0])
    assert cfg.get("defaults.timeouts.default") == 120
    assert cfg.get("no.such.key", "fallback") == "fallback"


def test_get_casa_merges_defaults(tmp_path):
    cfg = Config()
    cfg.load(_make_config(tmp_path)[0])
    casa = cfg.get_casa("OlimpoBet")
    assert casa["enabled"] is True
    assert casa["browser_pool"]["max_contexts"] == 3


def test_get_enabled_casas(tmp_path):
    cfg = Config()
    cfg.load(_make_config(tmp_path)[0])
    enabled = cfg.get_enabled_casas()
    assert list(enabled.keys()) == ["OlimpoBet"]


def test_backend_url_property(tmp_path):
    cfg = Config()
    cfg.load(_make_config(tmp_path)[0])
    assert cfg.backend_url == "http://127.0.0.1:3000"


def test_timeouts_property(tmp_path):
    cfg = Config()
    cfg.load(_make_config(tmp_path)[0])
    assert cfg.timeouts == {"default": 120}