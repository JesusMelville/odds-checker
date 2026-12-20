#!/usr/bin/env python3
"""
Odds Checker - Entry Point Unico
Ejecuta en bucle: 6 casas (goal markets only)
"""
import os, sys, time, logging, subprocess, json, threading
from datetime import datetime, timedelta
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, as_completed
from http.server import HTTPServer, BaseHTTPRequestHandler

CONTROL_PORT = int(os.getenv('CONTROL_PORT', '5858'))
_manual_trigger = threading.Event()

_scraper_dir = os.path.dirname(os.path.abspath(__file__))
if _scraper_dir not in sys.path:
    sys.path.insert(0, _scraper_dir)

# Config singleton (config.yaml at repo root)
try:
    from config_loader import get_config
    _config = get_config()
except Exception:
    _config = None

os.environ.setdefault('PYTHONIOENCODING', 'utf-8')

def load_env(env_file='.env.production'):
    env_path = Path(env_file)
    if env_path.exists():
        with open(env_path, 'r') as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith('#') and '=' in line:
                    key, value = line.split('=', 1)
                    os.environ[key.strip()] = value.strip()

def setup_logging():
    log_dir = Path('logs')
    log_dir.mkdir(exist_ok=True)
    log_file = log_dir / 'production.log'
    logging.basicConfig(
        level=getattr(logging, os.getenv('LOG_LEVEL', 'INFO')),
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[logging.FileHandler(log_file, encoding='utf-8'), logging.StreamHandler(sys.stdout)],
        force=True,
    )
    logger = logging.getLogger(__name__)
    for h in logger.handlers:
        if isinstance(h, logging.StreamHandler) and hasattr(h.stream, 'encoding') and h.stream.encoding and h.stream.encoding.lower() != 'utf-8':
            import io
            h.stream = io.TextIOWrapper(h.stream.buffer, encoding='utf-8', errors='replace')
    return logger

# Mapa módulo -> nombre de casa (para activación y timeouts vía config.yaml)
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

# Timeouts por casa desde config.yaml (defaults.timeouts), con fallback 120s
def get_timeout(module_name: str) -> int:
    if _config is None:
        return 120
    short_mod = module_name.replace('scrapers.scraper_', '').lower()
    t = _config.get(f"defaults.timeouts.{short_mod}")
    if t:
        return int(t)
    casa = MODULE_TO_CASA.get(module_name, '').lower().replace(' ', '_')
    t = _config.get(f"defaults.timeouts.{casa}")
    return int(t) if t else int(_config.get("defaults.timeouts.default", 120))

class ControlHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == '/trigger-cycle':
            _manual_trigger.set()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({'status': 'ok', 'triggered': True}).encode())
        else:
            self.send_response(404)
            self.end_headers()
    def log_message(self, fmt, *args):
        pass  # silence HTTP server logs

def start_control_server():
    try:
        server = HTTPServer(('0.0.0.0', CONTROL_PORT), ControlHandler)
        t = threading.Thread(target=server.serve_forever, daemon=True)
        t.start()
        logger = logging.getLogger(__name__)
        logger.info(f"Control API en puerto {CONTROL_PORT}")
    except Exception as e:
        print(f"  Control API error: {e}")

def run_scraper(module_name: str, mode: str = "fast") -> int:
    logger = logging.getLogger(__name__)
    timeout = get_timeout(module_name)
    env = os.environ.copy()
    env["SCRAPER_MODE"] = mode
    try:
        result = subprocess.run(
            [sys.executable, '-u', '-m', module_name],
            timeout=timeout,
            cwd=_scraper_dir,
            env=env
        )
        if result.returncode != 0:
            logger.error(f"{module_name} exited with code {result.returncode}")
        return result.returncode
    except subprocess.TimeoutExpired:
        logger.error(f"{module_name}: timeout ({timeout}s)")
        return -1
    except Exception as e:
        logger.error(f"{module_name}: {e}")
        return -1

class ProductionManager:
    def __init__(self):
        self.logger = setup_logging()
        self.ciclo = 0
        self.eventos_totales = 0
        self.start_time = datetime.now()
        self.fast_interval = int(_config.get("production.fast_interval_seconds", 35)) if _config else 35
        self.deep_every = int(_config.get("production.deep_interval_cycles", 6)) if _config else 6
        self.ciclo_interval = self.fast_interval
        self.surebet_process = None
        self.backend_process = None

    def _esta_activa(self, nombre_casa):
        """Check if a casa is active (config.yaml casas.<name>.enabled)."""
        if _config is not None:
            casa_cfg = _config.get_casa(nombre_casa)
            if casa_cfg:
                return casa_cfg.get('enabled', False)
        # Fallback: casas_activas.json
        try:
            import json, os
            cfg_path = os.path.join(os.path.dirname(__file__), 'config', 'casas_activas.json')
            with open(cfg_path, 'r', encoding='utf-8') as f:
                cfg = json.load(f)
            return cfg.get(nombre_casa, False)
        except Exception:
            return False

    def execute_cycle(self):
        self.ciclo += 1
        ciclo_start = datetime.now()
        
        # Determinar si es ciclo profundo (Tier 2) o rápido (Tier 1)
        is_deep_cycle = (self.ciclo % self.deep_every == 0)
        mode = "deep" if is_deep_cycle else "fast"
        os.environ['SCRAPER_MODE'] = mode

        self.logger.info("=" * 60)
        self.logger.info(f"CICLO #{self.ciclo} [{mode.upper()}] - {ciclo_start.strftime('%H:%M:%S')}")
        if is_deep_cycle:
            self.logger.info("📊 MODO TIER 2: Recolectando todas las estadísticas profundas (+50,000 cuotas)")
        else:
            self.logger.info("⚡ MODO TIER 1: Scraping ultra-rápido de mercados principales (1X2, Goles, BTTS, DNB)")
        self.logger.info("=" * 60)

        # Iniciar nuevo ciclo en backend — limpia data anterior
        try:
            import requests
            backend_url = os.environ.get('BACKEND_URL', 'http://127.0.0.1:3000')
            r = requests.post(f"{backend_url.rstrip('/')}/api/cycle/start", json={}, timeout=5.0)
            if r.status_code == 200:
                data = r.json()
                self.logger.info(f"Nuevo ciclo backend #{data.get('cycle_id')}")
            else:
                self.logger.warning(f"Error iniciando ciclo: HTTP {r.status_code}")
        except Exception as e:
            self.logger.warning(f"No se pudo iniciar ciclo en backend: {e}")

        self.logger.info(f"Iniciando scraping en modo {mode.upper()}...")

        # Scrapers y batch desde config.yaml (production.sequential_first / parallel_groups)
        sequential = _config.get("production.sequential_first", []) if _config else []
        parallel_groups = _config.get("production.parallel_groups", []) if _config else []
        PARALLEL_BATCH = _config.parallel_batch_size if _config else 4

        for module in sequential:
            name = MODULE_TO_CASA.get(module, module)
            if self._esta_activa(name):
                self.logger.info(f"Ejecutando {name}...")
                rc = run_scraper(module, mode=mode)
                if rc == 0:
                    self.logger.info(f"{name} OK")
                else:
                    self.logger.error(f"{name} FAILED (rc={rc})")

        for group in parallel_groups:
            if not isinstance(group, list):
                continue
            activos = [(m, MODULE_TO_CASA.get(m, m)) for m in group if self._esta_activa(MODULE_TO_CASA.get(m, m))]
            for batch_start in range(0, len(activos), PARALLEL_BATCH):
                batch = activos[batch_start:batch_start + PARALLEL_BATCH]
                batch_names = [n for _, n in batch]
                self.logger.info(f"Lanzando batch ({', '.join(batch_names)})...")
                with ThreadPoolExecutor(max_workers=len(batch)) as pool:
                    futs = {pool.submit(run_scraper, module, mode): name for module, name in batch}
                    for fut in as_completed(futs):
                        name = futs[fut]
                        rc = fut.result()
                        if rc == 0:
                            self.logger.info(f"{name} OK")
                        else:
                            self.logger.error(f"{name} FAILED (rc={rc})")

        duracion = (datetime.now() - ciclo_start).total_seconds()
        self.logger.info(f"Ciclo #{self.ciclo} ({mode.upper()}) completado en {duracion:.1f}s")

    def wait_for_next_cycle(self):
        proximo = datetime.now() + timedelta(seconds=self.ciclo_interval)
        self.logger.info(f"Proximo ciclo en {self.ciclo_interval}s ({proximo.strftime('%H:%M:%S')})")
        # Check manual trigger every 5 seconds
        elapsed = 0
        while elapsed < self.ciclo_interval:
            if _manual_trigger.wait(timeout=5):
                _manual_trigger.clear()
                self.logger.info("Ciclo manual solicitado via API")
                return
            elapsed += 5

    def print_statistics(self):
        uptime = datetime.now() - self.start_time
        self.logger.info("ESTADISTICAS FINALES:")
        self.logger.info(f"   Tiempo: {uptime.total_seconds() / 3600:.2f} horas")
        self.logger.info(f"   Ciclos: {self.ciclo}")

    def start_backend(self):
        backend_dir = os.path.join(os.path.dirname(_scraper_dir), 'backend')
        server_path = os.path.join(backend_dir, 'server_sqlite.js')
        if not os.path.exists(server_path):
            self.logger.warning("Backend no encontrado en %s, saltando...", backend_dir)
            return
        import socket
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        already_running = sock.connect_ex(('127.0.0.1', 3000)) == 0
        sock.close()
        if already_running:
            self.logger.info("Backend Node.js ya está corriendo en puerto 3000")
            return
        node_cmds = ['node', 'node.exe']
        if os.name == 'nt':
            node_cmds = ['node.exe', 'node']
        node_path = None
        for cmd in node_cmds:
            try:
                r = subprocess.run([cmd, '--version'], capture_output=True, timeout=5, shell=True)
                if r.returncode == 0:
                    node_path = cmd
                    break
            except Exception:
                continue
        if not node_path:
            common = [
                r'C:\Program Files\nodejs\node.exe',
                r'C:\Program Files (x86)\nodejs\node.exe',
                os.path.expandvars(r'%APPDATA%\npm\node.exe'),
                os.path.expandvars(r'%ProgramFiles%\nodejs\node.exe'),
            ]
            for p in common:
                if os.path.exists(p):
                    node_path = p
                    break
        if not node_path:
            self.logger.error("Node.js no encontrado.")
            return
        try:
            proc = subprocess.Popen(
                [node_path, 'server.js'],
                cwd=backend_dir,
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            )
            self.backend_process = proc
            self.logger.info("Backend Node.js iniciado (PID: %d, path: %s)", proc.pid, node_path)
            import time as _time
            for _ in range(10):
                _time.sleep(1)
                sock2 = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                ready = sock2.connect_ex(('127.0.0.1', 3000)) == 0
                sock2.close()
                if ready:
                    self.logger.info("Backend Node.js listo en puerto 3000")
                    return
            self.logger.warning("Backend Node.js no responde en puerto 3000 luego de 10s")
        except Exception as e:
            self.logger.error("Error iniciando Backend Node.js: %s", e)

    def stop_backend(self):
        if hasattr(self, 'backend_process') and self.backend_process:
            self.backend_process.terminate()
            try:
                self.backend_process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.backend_process.kill()
            self.logger.info("Backend Node.js detenido")

    def start_surebet_service(self):
        try:
            proc = subprocess.Popen(
                [sys.executable, '-u', '-m', 'core.surebet_service'],
                cwd=_scraper_dir,
                stdout=None, stderr=None
            )
            self.surebet_process = proc
            self.logger.info("Surebet Service iniciado (PID: %d)", proc.pid)
        except Exception as e:
            self.logger.error("Error iniciando Surebet Service: %s", e)

    def stop_surebet_service(self):
        if self.surebet_process:
            self.surebet_process.terminate()
            self.surebet_process.wait(timeout=5)
            self.logger.info("Surebet Service detenido")

    def run(self):
        print("\nODDS CHECKER - 6 Casas")
        print("=" * 50)
        print(f"   Ciclo cada {self.ciclo_interval}s")
        print("   Presiona Ctrl+C para detener\n")

        start_control_server()
        self.start_backend()
        time.sleep(3)
        self.start_surebet_service()

        try:
            while True:
                self.execute_cycle()
                self.wait_for_next_cycle()
        except KeyboardInterrupt:
            self.logger.info("Sistema detenido por el usuario")
        except Exception as e:
            self.logger.error(f"Error critico: {e}")
        finally:
            self.stop_surebet_service()
            self.stop_backend()
            self.print_statistics()
        return True

LOCK_FILE = Path(_scraper_dir) / "production.lock"

def acquire_lock():
    my_pid = os.getpid()
    if LOCK_FILE.exists():
        try:
            pid = int(LOCK_FILE.read_text().strip())
            if pid == my_pid:
                LOCK_FILE.unlink(missing_ok=True)
            elif os.name == 'nt':
                import ctypes
                kernel32 = ctypes.windll.kernel32
                h = kernel32.OpenProcess(1, False, pid)
                if h:
                    kernel32.CloseHandle(h)
                    print(f"Ya hay una instancia corriendo (PID {pid})")
                    return False
            else:
                try:
                    os.kill(pid, 0)
                    print(f"Ya hay una instancia corriendo (PID {pid})")
                    return False
                except ProcessLookupError:
                    pass
        except:
            pass
    LOCK_FILE.write_text(str(my_pid))
    return True

def release_lock():
    if LOCK_FILE.exists() and LOCK_FILE.read_text().strip() == str(os.getpid()):
        LOCK_FILE.unlink(missing_ok=True)

def main():
    if not acquire_lock():
        sys.exit(1)
    try:
        load_env()
        manager = ProductionManager()
        success = manager.run()
        sys.exit(0 if success else 1)
    finally:
        release_lock()

if __name__ == "__main__":
    main()
