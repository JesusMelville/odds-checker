import os, requests, time, json
from datetime import datetime

from core.surebet_detector import SurebetDetector

BACKEND = os.environ.get('BACKEND_URL', 'http://127.0.0.1:3000')
POLL_INTERVAL = 8

seen = set()
detector = SurebetDetector(backend_url=BACKEND)

def poll():
    global seen
    try:
        r = requests.get(f"{BACKEND}/api/odds/recent?limit=50000", timeout=60)
        if r.status_code != 200:
            return
        odds = r.json()
        nuevas = 0
        casas_vistas = set()
        eventos_vistos = set()
        for odd in odds:
            uid = f"{odd['evento']}|{odd['casa']}|{odd['mercado']}|{odd['seleccion']}|{odd['cuota']}"
            if uid in seen:
                continue
            seen.add(uid)
            nuevas += 1
            casas_vistas.add(odd.get('casa','?'))
            eventos_vistos.add(odd.get('evento','?'))
            if len(seen) > 5000:
                seen = set(list(seen)[-2500:])
            detector.registrar_oportunidad(odd)
        if nuevas > 0:
            print(f"[surebet_service] +{nuevas} nuevas odds | casas: {len(casas_vistas)} ({','.join(list(casas_vistas)[:5])}) | eventos: {len(eventos_vistos)}")
    except requests.exceptions.ConnectionError:
        pass
    except Exception as e:
        print(f"[surebet_service] Error: {e}")

if __name__ == "__main__":
    print("Surebet Service iniciado - poll cada {}s".format(POLL_INTERVAL))
    cycle = 0
    while True:
        poll()
        cycle += 1
        if cycle % 10 == 0:
            # Print buffer stats every ~80s
            eventos = len(detector.buffer)
            total_pares = 0
            total_casas = 0
            multi_casa = 0
            for ek, mercados in detector.buffer.items():
                for mk, casas in mercados.items():
                    c = [k for k in casas if k != '_ts']
                    total_pares += 1
                    total_casas += len(c)
                    if len(c) >= 2:
                        multi_casa += 1
            print(f"[surebet_service] BUFFER: {eventos} eventos, {total_pares} mercados, {total_casas} casas total, {multi_casa} mercados con >=2 casas")
            print(f"[surebet_service] {detector.mostrar_estadisticas()}")
        time.sleep(POLL_INTERVAL)
