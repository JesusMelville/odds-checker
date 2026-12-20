from scrapers.base_altenar import AltenarScraper
from scrapers.scraper_atlantic import AtlanticScraper
from scrapers.scraper_doradobet import DoradoBetScraper


def test_origin_y_referer_salen_del_host_de_la_casa():
    # Sin Origin/Referer la API de Altenar devuelve 403 (pagina de bloqueo de Cloudflare)
    d = DoradoBetScraper().session.headers
    assert d["Origin"] == "https://doradobet.com"
    assert d["Referer"] == "https://doradobet.com/"
    a = AtlanticScraper().session.headers
    assert a["Origin"] == "https://www.casinoatlanticcity.com"
    assert a["Referer"] == "https://www.casinoatlanticcity.com/"


def test_user_agent_de_navegador_completo():
    ua = DoradoBetScraper().session.headers["User-Agent"]
    assert "Chrome/" in ua


def test_sin_default_url_no_agrega_origin():
    class Sin(AltenarScraper):
        CASA = "Sin"
        INTEGRATION = "x"
        DEFAULT_URL = ""
    assert "Origin" not in Sin().session.headers
