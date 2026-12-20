from scrapers.base_altenar import AltenarScraper


class DoradoBetScraper(AltenarScraper):
    CASA = "DoradoBet"
    INTEGRATION = "doradobet"
    DEFAULT_URL = "https://doradobet.com/deportes/66?tab=prematch"


if __name__ == "__main__":
    s = DoradoBetScraper()
    # codigo de salida 1 si no se obtuvo ninguna cuota (para que production.py lo marque como fallo)
    raise SystemExit(0 if s.ejecutar_scraping() else 1)
