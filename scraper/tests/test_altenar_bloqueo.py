from scrapers.base_altenar import DoradoBetScraper


class _Resp403:
    status_code = 403
    text = '<!DOCTYPE html><html class="no-js ie6 oldie">Cloudflare</html>'


def test_get_events_403_se_reporta_y_devuelve_vacio(capsys):
    s = DoradoBetScraper()
    s.session.get = lambda *a, **k: _Resp403()
    assert s._fetch_events_raw() == {}
    salida = capsys.readouterr().out
    assert "HTTP 403" in salida
    assert "Cloudflare" in salida


def test_sin_cuotas_no_envia_nada(monkeypatch, capsys):
    s = DoradoBetScraper()
    monkeypatch.setattr(s, "scrape", lambda: [])
    enviados = []
    monkeypatch.setattr("scrapers.base_altenar.enviar_oportunidades_batch",
                        lambda o: enviados.append(o))
    assert s.execute() == 0
    assert enviados == []
    assert "0 cuotas" in capsys.readouterr().out
