#!/usr/bin/env python3
"""Retry failed scrapers with longer timeout"""
import sys, os, time, json, requests
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

scraper_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, scraper_dir)
os.chdir(scraper_dir)

BACKEND_URL = os.environ.get('BACKEND_URL', 'http://127.0.0.1:3000')

FAILED_SCRAPERS = {
    'scrapers.scraper_rushbet': 'RushBet',
    'scrapers.scraper_atlantic': 'Atlantic',
    'scrapers.scraper_olimpobet': 'OlimpoBet',
    'scrapers.scraper_doradobet': 'DoradoBet',
    'scrapers.scraper_betsson': 'Betsson',
    'scrapers.scraper_apuesta_total_playwright': 'Apuesta Total',
    'scrapers.scraper_inkabet': 'Inkabet',
    'scrapers.scraper_caliente': 'Caliente',
}

def run_scraper(module_name, casa_name, timeout=360):
    import subprocess
    start = time.time()
    try:
        result = subprocess.run(
            [sys.executable, '-u', '-m', module_name],
            timeout=timeout,
            cwd=scraper_dir,
            capture_output=True, text=True
        )
        elapsed = round(time.time() - start, 1)
        output = (result.stdout + result.stderr)[-500:] if result.returncode != 0 else ''
        return {
            'casa': casa_name,
            'status': 'OK' if result.returncode == 0 else f'FAIL(rc={result.returncode})',
            'elapsed': elapsed,
            'output': output.strip()
        }
    except subprocess.TimeoutExpired:
        elapsed = round(time.time() - start, 1)
        return {'casa': casa_name, 'status': 'TIMEOUT', 'elapsed': elapsed, 'output': ''}
    except Exception as e:
        elapsed = round(time.time() - start, 1)
        return {'casa': casa_name, 'status': 'ERROR', 'elapsed': elapsed, 'output': str(e)}

print(f"Retrying {len(FAILED_SCRAPERS)} failed scrapers (360s timeout)...")
cycle_start = time.time()
results = []

with ThreadPoolExecutor(max_workers=4) as pool:
    futs = {pool.submit(run_scraper, mod, name, 360): name for mod, name in FAILED_SCRAPERS.items()}
    for fut in as_completed(futs):
        r = fut.result()
        results.append(r)
        icon = 'OK' if r['status'] == 'OK' else 'XX'
        print(f"  [{icon}] {r['casa']}: {r['status']} ({r['elapsed']}s)")

total_time = round(time.time() - cycle_start, 1)
ok = sum(1 for r in results if r['status'] == 'OK')
print(f"\nRetry results: {ok}/{len(results)} OK | {total_time}s")

# Final backend stats
time.sleep(2)
try:
    r = requests.get(f"{BACKEND_URL}/api/odds/processed", timeout=10)
    data = r.json()
    print(f"\nFinal backend stats:")
    print(f"  Total odds: {data.get('totalOdds', 0)}")
    print(f"  Casas: {data.get('countCasas', 0)}")
    print(f"  Grouped markets: {data.get('totalGroupedMarkets', 0)}")
    print(f"  Pairs: {data.get('totalPairsFound', 0)}")
    print(f"  Trios 1X2: {data.get('totalTrios1X2', 0)}")
except Exception as e:
    print(f"Backend stats error: {e}")
