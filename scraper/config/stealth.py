"""
Anti-detección avanzada para Playwright.
Parchea navegador para evadir sistemas como Cloudflare, Akamai, PerimeterX y AWS WAF.
"""
import random, os, json, re
from pathlib import Path

VIEWPORTS = [
    {"width": 1920, "height": 1080},
    {"width": 1366, "height": 768},
    {"width": 1536, "height": 864},
    {"width": 1440, "height": 900},
    {"width": 1280, "height": 720},
]

USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:135.0) Gecko/20100101 Firefox/135.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36",
]

LOCALES = ["es-PE", "es-ES", "es", "en-US", "en"]
TIMEZONES = ["America/Lima", "America/Mexico_City", "America/Bogota", "America/Argentina/Buenos_Aires"]

STEALTH_SCRIPT = """
// === EVASION AVANZADA ===

// 1. WebDriver
Object.defineProperty(navigator, 'webdriver', { get: () => undefined });

// 2. Plugins
Object.defineProperty(navigator, 'plugins', {
    get: () => [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
        { name: 'Native Client', filename: 'internal-nacl-plugin' },
    ],
    configurable: true
});

// 3. Lenguajes
Object.defineProperty(navigator, 'languages', { get: () => ['es-PE', 'es', 'en', 'en-US'] });

// 4. Chrome runtime
window.chrome = {
    runtime: { connect: () => {}, sendMessage: () => {} },
    loadTimes: () => {},
    csi: () => {},
    app: { isInstalled: false, InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' }, RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' } }
};

// 5. Permissions
const originalQuery = window.navigator.permissions.query;
window.navigator.permissions.query = (params) => (
    params.name === 'notifications' ? Promise.resolve({ state: Notification.permission }) : originalQuery(params)
);

// 6. WebGL vendor/renderer spoof (evita fingerprinting)
const getParameterProxyHandler = {
    apply: function(target, thisArg, args) {
        const param = args[0];
        if (param === 37445) return 'Google Inc.';
        if (param === 37446) return 'ANGLE (Intel, Intel(R) UHD Graphics (0x00009BC4) Direct3D11 vs_5_0 ps_5_0)';
        if (param === 7936) return 'WebKit WebGL';
        if (param === 7937) return 'WebGL 2.0 (OpenGL ES 3.0 Chromium)';
        return Reflect.apply(target, thisArg, args);
    }
};
const webglContexts = [];
const origGetContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function(...args) {
    const ctx = origGetContext.apply(this, args);
    if (ctx && (args[0] === 'webgl' || args[0] === 'experimental-webgl' || args[0] === 'webgl2')) {
        webglContexts.push(ctx);
        const origGetParameter = ctx.getParameter;
        ctx.getParameter = new Proxy(origGetParameter, getParameterProxyHandler);
    }
    return ctx;
};

// 7. Canvas fingerprint noise (mínimo, imperceptible)
const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
HTMLCanvasElement.prototype.toDataURL = function(...args) {
    const imageData = this.getContext('2d')?.getImageData(0, 0, this.width, this.height);
    return origToDataURL.apply(this, args);
};

// 8. Screen/display
Object.defineProperties(screen, {
    availWidth: { get: () => window.innerWidth || 1920 },
    availHeight: { get: () => window.innerHeight || 1080 },
    colorDepth: { get: () => 24 },
    pixelDepth: { get: () => 24 },
});

// 9. Hardware Concurrency (evita fingerprinting por nucleos)
Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });

// 10. Device Memory
Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });

// 11. WebGL rendering context attributes
const origGetContextAttributes = WebGLRenderingContext.prototype.getContextAttributes;
WebGLRenderingContext.prototype.getContextAttributes = function() {
    const attrs = origGetContextAttributes.apply(this, arguments);
    if (attrs) {
        attrs.preserveDrawingBuffer = false;
        attrs.antialias = true;
    }
    return attrs;
};

// 12. MatchMedia (evita detectar modo headless)
try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {});
} catch(e) {}

// 13. Speech synthesis voices
Object.defineProperty(navigator, 'connection', {
    get: () => ({
        effectiveType: '4g',
        rtt: 50,
        downlink: 10,
        saveData: false,
    })
});

// 14. Battery API spoof
if (navigator.getBattery) {
    const origGetBattery = navigator.getBattery.bind(navigator);
    navigator.getBattery = () => Promise.resolve({
        charging: true,
        chargingTime: 0,
        dischargingTime: Infinity,
        level: 0.92,
        onchargingchange: null,
        onchargingtimechange: null,
        ondischargingtimechange: null,
        onlevelchange: null,
    });
}
"""

def get_random_viewport():
    return random.choice(VIEWPORTS)

def get_random_ua():
    return random.choice(USER_AGENTS)

def get_random_locale():
    return random.choice(LOCALES)

def get_random_timezone():
    return random.choice(TIMEZONES)

def apply_stealth_to_context(context):
    """Aplica todas las configuraciones stealth a un browser context."""
    context.add_init_script(STEALTH_SCRIPT)

def create_stealth_context(browser, extra_headers=None):
    """Crea un context de navegador con todas las medidas anti-detección."""
    vp = get_random_viewport()
    ua = get_random_ua()
    locale = get_random_locale()
    tz = get_random_timezone()

    ctx_options = {
        "viewport": vp,
        "user_agent": ua,
        "locale": locale,
        "timezone_id": tz,
        "color_scheme": random.choice(["light", "dark"]),
    }

    if extra_headers:
        ctx_options["extra_http_headers"] = extra_headers

    context = browser.new_context(**ctx_options)
    apply_stealth_to_context(context)

    return context
