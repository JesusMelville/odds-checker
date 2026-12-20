"""Diagnostico: que forma de acceder a la API de Altenar NO devuelve 403.

Copia este archivo a  scraper/scrapers/diag_altenar.py  (esa carpeta esta montada
en el contenedor) y ejecuta:

    docker exec odds-scraper python -m scrapers.diag_altenar

No modifica nada ni envia datos al backend.
"""
import json
import requests

API = "https://sb2frontend-altenar2.biahosted.com/api/widget/GetEvents"
QS = "culture=es-ES&timezoneOffset=300&sportId=66&integration={}"
CASAS = {
    "Atlantic": ("acity", "https://www.casinoatlanticcity.com"),
    "DoradoBet": ("doradobet", "https://doradobet.com"),
}
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")


def resumen(status, texto):
    n_eventos = None
    try:
        n_eventos = len(json.loads(texto).get("events", []))
    except Exception:
        pass
    bloqueo = "no-js ie6 oldie" in texto or "cloudflare" in texto.lower()
    return f"HTTP {status} | {len(texto)} bytes | eventos={n_eventos} | pagina_de_bloqueo={bloqueo}"


def probar_requests():
    print("\n[A] requests con cabeceras de navegador (Origin/Referer)")
    for casa, (integ, sitio) in CASAS.items():
        h = {"User-Agent": UA, "Accept": "application/json, text/plain, */*",
             "Accept-Language": "es-PE,es;q=0.9", "Origin": sitio, "Referer": sitio + "/"}
        try:
            r = requests.get(f"{API}?{QS.format(integ)}", headers=h, timeout=20)
            print(f"  {casa:10s} {resumen(r.status_code, r.text)}")
        except Exception as e:
            print(f"  {casa:10s} ERROR {e}")


def probar_playwright():
    try:
        from playwright.sync_api import sync_playwright
    except Exception as e:
        print("\n[B/C] Playwright no disponible:", e)
        return
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=[
            "--no-sandbox", "--disable-dev-shm-usage",
            "--disable-blink-features=AutomationControlled"])
        ctx = b.new_context(user_agent=UA, locale="es-PE")

        print("\n[B] Playwright: peticion directa con la pila de red de Chromium")
        for casa, (integ, sitio) in CASAS.items():
            try:
                r = ctx.request.get(f"{API}?{QS.format(integ)}", timeout=20000,
                                    headers={"Origin": sitio, "Referer": sitio + "/",
                                             "Accept": "application/json"})
                print(f"  {casa:10s} {resumen(r.status, r.text())}")
            except Exception as e:
                print(f"  {casa:10s} ERROR {e}")

        print("\n[C] Playwright: abrir la web de la casa y pedir la API desde esa pagina")
        for casa, (integ, sitio) in CASAS.items():
            try:
                page = ctx.new_page()
                page.goto(sitio + "/", wait_until="domcontentloaded", timeout=45000)
                page.wait_for_timeout(4000)
                st, txt = page.evaluate(
                    """async (u) => { try { const r = await fetch(u);
                         return [r.status, await r.text()]; }
                       catch (e) { return [0, String(e)]; } }""",
                    f"{API}?{QS.format(integ)}")
                print(f"  {casa:10s} {resumen(st, txt)}")
                page.close()
            except Exception as e:
                print(f"  {casa:10s} ERROR {e}")
        b.close()


if __name__ == "__main__":
    try:
        print("IP publica del contenedor:", requests.get("https://api.ipify.org", timeout=10).text)
    except Exception as e:
        print("No se pudo obtener la IP publica:", e)
    probar_requests()
    probar_playwright()
