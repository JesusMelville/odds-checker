import requests
from datetime import datetime
import sys
import os
import time


def dom_fallback_habilitado() -> bool:
    """Los fallbacks que adivinan cuotas leyendo el DOM estan APAGADOS por defecto.

    Etiquetan cuotas sin saber el mercado ni la seleccion ("Opcion 1", "Mas de X" inventado)
    y pueden crear surebets falsos: es mejor 0 datos que datos inventados.
    Para depurar: ALLOW_DOM_FALLBACK=1
    """
    return os.environ.get("ALLOW_DOM_FALLBACK", "0").strip().lower() in ("1", "true", "yes")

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


def enviar_oportunidad(data, max_retries=3):
    if "timestamp" not in data:
        data["timestamp"] = datetime.now().isoformat()

    if detector_surebet:
        try:
            detector_surebet.registrar_oportunidad(data)
        except Exception as e:
            print(f"Error en detector de Surebets: {e}")

    for attempt in range(max_retries):
        try:
            r = requests.post(API_URL_SINGLE, json=data, timeout=30.0)
            if r.status_code == 200:
                print(f"[send] OK {data.get('casa','?')} {data.get('evento','?')[:30]}")
                return
            else:
                print(f"[send] FAIL {data.get('casa','?')} {data.get('evento','?')[:30]} HTTP {r.status_code}")
        except requests.exceptions.RequestException as e:
            print(f"[send] EXC {data.get('casa','?')} {data.get('evento','?')[:30]} intento {attempt+1}/{max_retries} {e}")

        if attempt < max_retries - 1:
            wait = 2 ** attempt
            time.sleep(wait)

    print(f"[send] LOST {data.get('casa','?')} {data.get('evento','?')[:30]} tras {max_retries} intentos")


def enviar_oportunidades_batch(lista_cuotas, batch_size=500, max_retries=2):
    if not lista_cuotas:
        return

    now_iso = datetime.now().isoformat()
    for d in lista_cuotas:
        if "timestamp" not in d:
            d["timestamp"] = now_iso

    total = len(lista_cuotas)
    enviados = 0
    for i in range(0, total, batch_size):
        batch = lista_cuotas[i:i + batch_size]
        sent = False
        for attempt in range(max_retries):
            try:
                r = requests.post(API_URL_BATCH, json=batch, timeout=30.0)
                if r.status_code == 200:
                    enviados += len(batch)
                    sent = True
                    break
                else:
                    print(f"  Batch {i // batch_size}: HTTP {r.status_code}")
            except requests.exceptions.RequestException as e:
                print(f"  Batch {i // batch_size}: {e}")
            if attempt < max_retries - 1:
                time.sleep(0.5)
        if not sent:
            print(f"  Batch {i // batch_size}: LOST")

    print(f"  Cuotas enviadas al backend: {enviados}/{total}")
