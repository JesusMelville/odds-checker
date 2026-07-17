from scrapers.base_altenar import AltenarScraper


class AtlanticScraper(AltenarScraper):
    CASA = "Atlantic"
    INTEGRATION = "acity"
    DEFAULT_URL = "https://www.casinoatlanticcity.com/apuestas-deportivas#/sport/66?tab=prematch"


if __name__ == "__main__":
    s = AtlanticScraper()
    s.ejecutar_scraping()
