from scrapers.base_altenar import AltenarScraper


class AtlanticScraper(AltenarScraper):
    CASA = "Atlantic"
    INTEGRATION = "acity"
    DEFAULT_URL = "https://www.casinoatlanticcity.com/apuestas-deportivas#/sport/66?tab=prematch"


if __name__ == "__main__":
    s = AtlanticScraper()
    # codigo de salida 1 si no se obtuvo ninguna cuota (para que production.py lo marque como fallo)
    raise SystemExit(0 if s.ejecutar_scraping() else 1)
