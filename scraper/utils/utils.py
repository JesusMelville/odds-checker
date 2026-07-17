import requests
from datetime import datetime
import sys
import os

root_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if root_path not in sys.path:
    sys.path.append(root_path)

try:
    from core.surebet_detector import detector_surebet
except ImportError:
    detector_surebet = None

BACKEND_HOST = os.environ.get('BACKEND_URL', 'http://127.0.0.1:3000')
API_URL_SINGLE = BACKEND_HOST.rstrip('/') + '/api/update-odds'
API_URL_BATCH = BACKEND_HOST.rstrip('/') + '/api/update-odds-batch'


def clear_odds():
    try:
        r = requests.post(f"{BACKEND_HOST.rstrip('/')}/api/clear-odds", json={}, timeout=5.0)
        if r.status_code == 200:
            data = r.json()
            print(f"{data.get('deleted', 0)} oportunidades eliminadas")
        else:
            print(f"Error limpiando BD: {r.status_code}")
    except requests.exceptions.RequestException as e:
        print(f"No se pudo limpiar BD: {e}")


def enviar_oportunidad(data):
    if "timestamp" not in data:
        data["timestamp"] = datetime.now().isoformat()

    if detector_surebet:
        try:
            detector_surebet.registrar_oportunidad(data)
        except Exception as e:
            print(f"Error en detector de Surebets: {e}")

    try:
        r = requests.post(API_URL_SINGLE, json=data, timeout=15.0)
        if r.status_code != 200:
            print(f"[send] FAIL {data.get('casa','?')} {data.get('evento','?')[:30]} HTTP {r.status_code}")
        else:
            print(f"[send] OK {data.get('casa','?')} {data.get('evento','?')[:30]}")
    except requests.exceptions.RequestException as e:
        print(f"[send] EXC {data.get('casa','?')} {data.get('evento','?')[:30]} {e}")


def enviar_oportunidades_batch(lista_cuotas, batch_size=500):
    if not lista_cuotas:
        return

    for d in lista_cuotas:
        if "timestamp" not in d:
            d["timestamp"] = datetime.now().isoformat()

    if detector_surebet:
        for d in lista_cuotas:
            try:
                detector_surebet.registrar_oportunidad(d)
            except:
                pass

    total = len(lista_cuotas)
    enviados = 0
    for i in range(0, total, batch_size):
        batch = lista_cuotas[i:i + batch_size]
        try:
            r = requests.post(API_URL_BATCH, json=batch, timeout=60.0)
            if r.status_code == 200:
                enviados += len(batch)
            else:
                print(f"  Error en batch {i // batch_size}: HTTP {r.status_code}")
        except requests.exceptions.RequestException as e:
            print(f"  Error enviando batch {i // batch_size}: {e}")

    print(f"  Cuotas enviadas al backend: {enviados}/{total}")
