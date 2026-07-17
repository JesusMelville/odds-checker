"""
Emulación de comportamiento humano realista para Playwright.
Simula movimientos de mouse, scrolling, pausas y patrones de navegación.
"""
import random, time, math
from playwright.sync_api import Page


def random_delay(min_s=0.3, max_s=2.0):
    """Pausa aleatoria simulando tiempo de reacción humano."""
    time.sleep(random.uniform(min_s, max_s))


def human_scroll(page: Page, steps=4, max_pixels=600):
    """Scroll con aceleración/deceleración natural."""
    for _ in range(steps):
        pixels = random.randint(100, max_pixels)
        delay = random.uniform(0.3, 1.2)
        page.evaluate(f"window.scrollBy({{top: {pixels}, behavior: 'smooth'}})")
        time.sleep(delay)


def human_mouse_move(page: Page, x=None, y=None):
    """Movimiento de mouse con trayectoria curva."""
    current = page.evaluate("({x: window.mouseX || 0, y: window.mouseY || 0})")
    target_x = x if x is not None else random.randint(100, 1000)
    target_y = y if y is not None else random.randint(100, 700)

    steps = random.randint(5, 12)
    for i in range(steps):
        t = (i + 1) / steps
        ease = t * t * (3 - 2 * t)
        cx = current["x"] + (target_x - current["x"]) * ease + random.randint(-3, 3)
        cy = current["y"] + (target_y - current["y"]) * ease + random.randint(-3, 3)
        try:
            page.mouse.move(cx, cy)
        except Exception:
            pass
        time.sleep(random.uniform(0.01, 0.05))

    try:
        page.mouse.move(target_x, target_y)
        page.evaluate(f"window.mouseX = {target_x}; window.mouseY = {target_y}")
    except Exception:
        pass


def human_click(page: Page, selector=None, x=None, y=None):
    """Click realista con movimiento previo y pausa."""
    if selector:
        box = page.locator(selector).bounding_box()
        if box:
            x = box["x"] + box["width"] * random.uniform(0.2, 0.8)
            y = box["y"] + box["height"] * random.uniform(0.2, 0.8)

    if x is not None and y is not None:
        human_mouse_move(page, x, y)
        random_delay(0.1, 0.3)
        try:
            page.mouse.click(x, y, delay=random.randint(30, 80))
        except Exception:
            pass
        random_delay(0.2, 0.8)


def human_type(page: Page, selector: str, text: str):
    """Escribe texto con velocidad variable (simula tipeo humano)."""
    page.locator(selector).click()
    random_delay(0.2, 0.5)
    for char in text:
        page.keyboard.type(char, delay=random.randint(30, 150))


def navigate_with_warmup(page: Page, url: str, google_warmup=True):
    """Navegación con warmup en Google para establecer sesión real."""
    if google_warmup:
        page.goto("https://www.google.com", wait_until="domcontentloaded")
        random_delay(1.0, 2.5)
    page.goto(url, wait_until="domcontentloaded")
    random_delay(2.0, 4.0)


def random_route(page: Page, url: str):
    """Navegación indirecta simulando que el usuario busca desde Google."""
    page.goto("https://www.google.com", wait_until="domcontentloaded")
    random_delay(1.0, 2.0)
    page.goto("https://www.google.com/search?q=apuestas+deportivas+peru", wait_until="domcontentloaded")
    random_delay(2.0, 4.0)
    page.goto(url, wait_until="domcontentloaded")
    random_delay(2.0, 4.0)
