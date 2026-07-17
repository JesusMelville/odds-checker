from scrapers.base_altenar import AltenarScraper


class DoradoBetScraper(AltenarScraper):
    CASA = "DoradoBet"
    INTEGRATION = "doradobet"
    DEFAULT_URL = "https://doradobet.com/deportes/66?tab=prematch"


if __name__ == "__main__":
    s = DoradoBetScraper()
    s.ejecutar_scraping()
