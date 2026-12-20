"""
Login manual de Apuesta Total.
Ejecutar en la maquina host (NO en Docker):
    python scraper/at_login_manual.py

Abre un navegador, el usuario loguea manualmente, y se guardan las cookies
para que el scraper en Docker las use automaticamente.
"""
import sys, os, json, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("Instala playwright primero:")
    print("  pip install playwright")
    print("  playwright install chromium")
    sys.exit(1)

SESSION_DIR = Path(__file__).parent / "tmp" / "sessions"
SESSION_DIR.mkdir(parents=True, exist_ok=True)
COOKIES_FILE = SESSION_DIR / "apuesta_total_cookies.json"


def main():
    print("=" * 50)
    print("  LOGIN MANUAL - APUESTA TOTAL")
    print("=" * 50)
    print()
    print("Se abrira un navegador. Inicia sesion manualmente.")
    print("Cuando veas la pagina principal logueado, vuelve a esta")
    print("ventana y presiona ENTER para guardar las cookies.")
    print()

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=False,
            args=["--disable-blink-features=AutomationControlled", "--no-sandbox"],
        )
        ctx = browser.new_context(
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            viewport={"width": 1280, "height": 800},
        )
        page = ctx.new_page()

        try:
            page.goto("https://www.apuestatotal.com", wait_until="domcontentloaded", timeout=30000)
        except Exception:
            pass

        print("Navegador abierto. Inicia sesion manualmente.")
        print()
        input(">>> Presiona ENTER cuando estes logueado... ")

        cookies = ctx.cookies()
        COOKIES_FILE.write_text(json.dumps(cookies, indent=2))
        print()
        print(f"Cookies guardadas: {len(cookies)} en {COOKIES_FILE}")
        print("El scraper de Docker ahora usara estas cookies.")

        browser.close()


if __name__ == "__main__":
    main()
