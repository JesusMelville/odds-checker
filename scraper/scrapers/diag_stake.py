"""Diagnostico de Stake: por que no llegan las respuestas del sportsbook.

Copiar a  scraper/scrapers/diag_stake.py  y ejecutar UNA vez por modo:

    docker compose stop scraper
    docker compose run --rm --no-deps scraper python -m scrapers.diag_stake actual
    docker compose run --rm --no-deps scraper python -m scrapers.diag_stake coherente

  actual     -> exactamente el navegador/stealth que usa hoy el scraper
  coherente  -> Chrome de Windows fijo, es-PE y America/Lima (acorde a una IP de Peru)

Carga la pagina de Stake una vez, no envia nada al backend y guarda una captura en
scraper/scrapers/diag_stake_<modo>.png
"""
import collections
import os
import re
import sys
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

from config.human_behavior import navigate_with_warmup
from config.proxy import get_proxy
from config.stealth import apply_stealth_to_context, create_stealth_context

URL = "https://stake.pe/deportes/football?tab=upcoming"
UA_FIJO = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
           "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
PALABRAS = ["cloudflare", "captcha", "verify you are human", "verifica", "just a moment",
            "access denied", "no disponible", "not available", "restringido", "restricted",
            "vpn", "geo", "bloquead", "blocked"]


def main(modo):
    hosts = collections.Counter()
    jsons = []
    documentos = []

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=os.environ.get("PLAYWRIGHT_HEADLESS", "true").lower() == "true",
            args=["--disable-blink-features=AutomationControlled", "--no-sandbox",
                  "--disable-dev-shm-usage"],
            proxy=get_proxy())
        print("Chromium:", browser.version)

        if modo == "coherente":
            ctx = browser.new_context(user_agent=UA_FIJO, locale="es-PE",
                                      timezone_id="America/Lima",
                                      viewport={"width": 1366, "height": 768})
            apply_stealth_to_context(ctx)
        else:
            ctx = create_stealth_context(browser)

        page = ctx.new_page()
        page.set_default_timeout(60000)

        def on_resp(r):
            try:
                host = urlparse(r.url).netloc
                hosts[host] += 1
                if r.request.resource_type == "document":
                    documentos.append((r.status, r.url[:110]))
                if r.status == 200 and "json" in r.headers.get("content-type", ""):
                    jsons.append((host, urlparse(r.url).path[:70]))
            except Exception:
                pass

        page.on("response", on_resp)
        try:
            navigate_with_warmup(page, URL, google_warmup=False)
            try:
                page.wait_for_load_state("networkidle", timeout=30000)
            except Exception:
                pass
            page.wait_for_timeout(8000)
        except Exception as e:
            print("ERROR navegando:", e)

        print("\nURL final :", page.url)
        try:
            print("Titulo    :", page.title())
        except Exception:
            pass
        try:
            ua = page.evaluate("navigator.userAgent")
            plat = page.evaluate("[navigator.platform, navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone]")
            print("UA        :", ua)
            print("platform/lang/tz:", plat)
        except Exception:
            pass

        print("\nDocumentos (status, url):")
        for st, u in documentos[:8]:
            print("  ", st, u)

        print("\nFrames:")
        for f in page.frames[:10]:
            print("  ", f.url[:110])

        try:
            texto = page.inner_text("body")
        except Exception:
            texto = ""
        limpio = re.sub(r"\s+", " ", texto)[:400]
        print("\nTexto visible (400 car.):", limpio)
        encontradas = [w for w in PALABRAS if w in texto.lower()]
        print("Palabras de bloqueo detectadas:", encontradas or "ninguna")
        print("Numeros tipo cuota (x.xx) en el DOM:", len(re.findall(r"\b\d\.\d{2}\b", texto)))

        print("\nHosts con mas respuestas:")
        for h, n in hosts.most_common(12):
            print(f"  {n:4d}  {h}")

        print("\nEndpoints JSON (host + ruta):")
        vistos = set()
        for h, path in jsons:
            if (h, path) not in vistos:
                vistos.add((h, path))
                print("  ", h, path)
            if len(vistos) >= 25:
                break

        ruta = os.path.join(os.path.dirname(__file__), f"diag_stake_{modo}.png")
        try:
            page.screenshot(path=ruta, full_page=False)
            print("\nCaptura guardada en:", ruta)
        except Exception as e:
            print("No se pudo guardar la captura:", e)

        browser.close()


if __name__ == "__main__":
    modo = sys.argv[1] if len(sys.argv) > 1 else "actual"
    if modo not in ("actual", "coherente"):
        print("Uso: python -m scrapers.diag_stake <actual|coherente>")
        raise SystemExit(2)
    main(modo)
