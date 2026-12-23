from utils.utils import dom_fallback_habilitado


def test_dom_fallback_apagado_por_defecto(monkeypatch):
    monkeypatch.delenv("ALLOW_DOM_FALLBACK", raising=False)
    assert dom_fallback_habilitado() is False


def test_dom_fallback_se_activa_solo_con_variable(monkeypatch):
    for v in ("1", "true", "YES"):
        monkeypatch.setenv("ALLOW_DOM_FALLBACK", v)
        assert dom_fallback_habilitado() is True
    for v in ("0", "false", ""):
        monkeypatch.setenv("ALLOW_DOM_FALLBACK", v)
        assert dom_fallback_habilitado() is False
