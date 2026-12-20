import sys, os, time
scraper_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.')
sys.path.insert(0, scraper_dir)
os.chdir(scraper_dir)
import logging
logging.basicConfig(level=logging.INFO, format='%(message)s')

from scrapers.scraper_atlantic import AtlanticScraper

start = time.time()
s = AtlanticScraper()
print(f"Casa: {s.CASA}")
odds = s.scrape()
elapsed = round(time.time() - start, 1)
print(f"Odds: {len(odds)} | Time: {elapsed}s")
if odds:
    print(f"First 3:")
    for o in odds[:3]:
        print(f"  {o.get('evento', '?')[:35]} | {o.get('mercado', '?')} | {o.get('cuota', '?')}")
