#!/usr/bin/env python3
"""
Single production cycle - runs all active scrapers in parallel
"""
import sys, os, time, json, requests
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime

scraper_dir = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, scraper_dir)
os.chdir(scraper_dir)

BACKEND_URL = os.environ.get('BACKEND_URL', 'http://127.0.0.1:3000')

MODULE_TO_CASA = {
    'scrapers.scraper_stake': 'Stake',
    'scrapers.scraper_atlantic': 'Atlantic',
    'scrapers.scraper_doradobet': 'DoradoBet',
    'scrapers.scraper_tinbet': 'Tinbet',
    'scrapers.scraper_olimpobet': 'OlimpoBet',
    'scrapers.scraper_apuesta_total_playwright': 'Apuesta Total',
    'scrapers.scraper_betano_v2': 'Betano',
    'scrapers.scraper_inkabet': 'Inkabet',
    'scrapers.scraper_rushbet': 'RushBet',
    'scrapers.scraper_betsson': 'Betsson',
    'scrapers.scraper_bet365': 'Bet365',
    'scrapers.scraper_meridianbet': 'Meridianbet',
    'scrapers.scraper_betwarriors': 'BetWarriors',
    'scrapers.scraper_caliente': 'Caliente',
    'scrapers.scraper_coolbet': 'Coolbet',
}

def load_active_casas():
    cfg_path = os.path.join(scraper_dir, 'config', 'casas_activas.json')
    with open(cfg_path, 'r', encoding='utf-8') as f:
        return json.load(f)

def run_scraper(module_name, casa_name, timeout=180):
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
            'module': module_name,
            'status': 'OK' if result.returncode == 0 else f'FAIL(rc={result.returncode})',
            'elapsed': elapsed,
            'output': output.strip()
        }
    except subprocess.TimeoutExpired:
        elapsed = round(time.time() - start, 1)
        return {'casa': casa_name, 'module': module_name, 'status': 'TIMEOUT', 'elapsed': elapsed, 'output': ''}
    except Exception as e:
        elapsed = round(time.time() - start, 1)
        return {'casa': casa_name, 'module': module_name, 'status': 'ERROR', 'elapsed': elapsed, 'output': str(e)}

def main():
    print("=" * 60)
    print(f"PRODUCTION CYCLE - {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("=" * 60)

    # Start new cycle in backend
    try:
        r = requests.post(f"{BACKEND_URL}/api/cycle/start", json={}, timeout=5.0)
        if r.status_code == 200:
            data = r.json()
            print(f"Backend cycle #{data.get('cycle_id')}")
        else:
            print(f"Backend cycle start failed: HTTP {r.status_code}")
    except Exception as e:
        print(f"Backend not reachable: {e}")

    # Load active casas
    casas_cfg = load_active_casas()
    active = [(mod, name) for mod, name in MODULE_TO_CASA.items() if casas_cfg.get(name, False)]
    print(f"\nActive scrapers: {len(active)}")
    for _, name in active:
        print(f"  + {name}")

    # Run all in parallel
    print(f"\nRunning {len(active)} scrapers in parallel...")
    cycle_start = time.time()
    results = []

    with ThreadPoolExecutor(max_workers=len(active)) as pool:
        futs = {pool.submit(run_scraper, mod, name): name for mod, name in active}
        for fut in as_completed(futs):
            r = fut.result()
            results.append(r)
            icon = 'OK' if r['status'] == 'OK' else 'XX'
            print(f"  [{icon}] {r['casa']}: {r['status']} ({r['elapsed']}s)")

    total_time = round(time.time() - cycle_start, 1)

    # Summary
    ok_count = sum(1 for r in results if r['status'] == 'OK')
    fail_count = len(results) - ok_count

    print(f"\n{'=' * 60}")
    print(f"RESULTS: {ok_count}/{len(results)} OK | {fail_count} FAILED | {total_time}s total")
    print(f"{'=' * 60}")

    if fail_count > 0:
        print("\nFailed scrapers:")
        for r in results:
            if r['status'] != 'OK':
                print(f"  {r['casa']}: {r['status']}")
                if r['output']:
                    print(f"    {r['output'][:200]}")

    # Check backend stats
    time.sleep(2)
    try:
        r = requests.get(f"{BACKEND_URL}/api/odds/processed", timeout=10)
        data = r.json()
        print(f"\nBackend stats:")
        print(f"  Total odds: {data.get('totalOdds', 0)}")
        print(f"  Casas: {data.get('countCasas', 0)}")
        print(f"  Grouped markets: {data.get('totalGroupedMarkets', 0)}")
        print(f"  Pairs: {data.get('totalPairsFound', 0)}")
        print(f"  Trios 1X2: {data.get('totalTrios1X2', 0)}")
    except Exception as e:
        print(f"\nBackend stats error: {e}")

    return 0 if fail_count == 0 else 1

if __name__ == '__main__':
    sys.exit(main())
