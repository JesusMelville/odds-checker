# Odds Checker

Sistema de detección de **surebets** (arbitraje deportivo) para casas de apuestas peruanas. Scrapea cuotas de varias casas, las normaliza y cruza en el backend, detecta oportunidades de arbitraje y las muestra en un dashboard Angular con cálculo de stakes, ROI y control de banca.

---

## Stack

| Capa | Tecnología |
|------|-----------|
| Scraper | Python 3.13 + Playwright (Chromium headless) y clientes HTTP directos (Altenar, Kambi) |
| Backend | Node.js + Express 5 + Socket.IO + better-sqlite3 |
| Colas / caché | Redis + BullMQ |
| Frontend | Angular 19 (standalone) + RxJS |
| Alertas | Telegram y Discord (webhook) |
| Monitoreo | Prometheus (`/metrics`) + Grafana |
| Infra | Docker Compose (redis, backend, frontend, scraper, prometheus, grafana) |
| CI | GitHub Actions (Jest, pytest, validación de `config.yaml` y de docker-compose) |

---

## Arquitectura

```
   Frontend (Angular 19, :4200)
            |  REST + Socket.IO
   Backend (Express + SQLite, :3000) ---- Redis (BullMQ jobs)
     |  normalización, cruces, detector       |
     |  alertas (Telegram/Discord)            +-- Prometheus (:9090) -> Grafana (:3001)
     ^
     |  POST /api/update-odds-batch
   Scraper (Python, ciclo cada ~45 min)
```

### Servicios (`docker-compose.yml`)

- **`odds-redis`**: Redis 7 con persistencia AOF, usado por BullMQ.
- **`odds-backend`**: recibe las odds, las normaliza (`normalization.js`, `odds-processor.js`), detecta surebets (`surebet-detector.js`), las guarda en SQLite y las emite por Socket.IO. Envía alertas y expone métricas.
- **`odds-frontend`**: build de producción de Angular servido con Nginx.
- **`odds-scraper`**: ejecuta los scrapers de cada casa por ciclo (`CICLO_INTERVAL`, 2700 s por defecto).
- **`odds-prometheus`** y **`odds-grafana`**: métricas y dashboards (`monitoring/`).

---

## Flujo de datos

1. El **scraper** recorre las casas activas (`scraper/config/casas_activas.json`) y extrae cuotas por mercado.
2. Envía las cuotas al backend vía `POST /api/update-odds-batch`, agrupadas por ciclo (`/api/cycle/start`).
3. El **backend** normaliza equipos, ligas y mercados, y guarda las odds en SQLite.
4. El detector del backend cruza las cuotas entre casas, calcula el ROI y registra los surebets.
5. Las oportunidades que superan `ALERT_MIN_ROI` generan alertas por Telegram/Discord.
6. El **frontend** consume las odds y los surebets por REST y se actualiza en tiempo real con Socket.IO.

---

## Casas de apuestas

La lista de casas y su estado se controla en `scraper/config/casas_activas.json` (`true` = activa). Casas configuradas: Apuesta Total, Betano, Stake, OlimpoBet, DoradoBet, RushBet (Kambi), Atlantic, Inkabet, Betsson, Bet365, Meridianbet, BetWarriors, Caliente, Coolbet y Tinbet.

Cada casa tiene su scraper en `scraper/scrapers/`. Las casas basadas en Altenar comparten `base_altenar.py` y el resto hereda utilidades de `base_scraper.py`.

---

## Configuración

- **`config.yaml`**: configuración centralizada (mercados permitidos y bloqueados, typeIds de Altenar, timeouts por casa, Redis, etc.). Se carga con `scraper/config_loader.py`.
- **`.env`** (no se commitea): credenciales y parámetros. Variables principales:

| Variable | Uso |
|----------|-----|
| `API_FOOTBALL_KEY` | API de predicciones/datos de partidos (backend) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Alertas por Telegram |
| `DISCORD_WEBHOOK_URL` | Alertas por Discord |
| `ALERT_MIN_ROI` | ROI mínimo para alertar (por defecto 1.5) |
| `RUSH_USER`, `RUSH_PASS` | Credenciales de RushBet |
| `CICLO_INTERVAL`, `LOG_LEVEL` | Ciclo y nivel de log del scraper |
| `PROXY_ENABLED` y `PROXY_*` | Proxies (opcional, ver `scraper/config/proxy.py`) |
| `REDIS_PASSWORD` | Contraseña de Redis (opcional) |

> Nunca commitees claves ni tokens. Si una clave se filtró, hay que rotarla.

---

## Endpoints principales del backend

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/api/cycle/start` | Inicia un ciclo de scraping |
| GET | `/api/cycle/current`, `/api/cycle/history` | Estado e historial de ciclos |
| POST | `/api/update-odds-batch` | Recibe un lote de odds del scraper |
| GET | `/api/odds/recent`, `/api/odds/grouped`, `/api/odds/processed` | Consulta de odds |
| POST | `/api/odds/match-bets` | Cruce de apuestas |
| GET | `/api/surebets-active` | Surebets activos (filtro por ROI) |
| GET | `/api/surebet-detector/stats` | Estadísticas del detector |
| POST | `/api/surebet/:id/mark-bet`, `/mark-result` | Registrar apuesta y resultado |
| GET | `/api/pnl`, `/api/pnl/detalle` | Ganancias y pérdidas |
| GET/POST/PUT/DELETE | `/api/accounts` | Cuentas de banca |
| GET | `/api/casas`, `/api/history` | Casas con datos e historial |
| GET/POST | `/api/alerts/*` | Estado y activación de alertas |
| GET | `/api/predict/*` | Búsqueda y predicciones de partidos |
| GET | `/health`, `/metrics` | Salud y métricas Prometheus |
| POST | `/api/clear-odds`, `/api/admin/*` | Mantenimiento |

---

## Comandos útiles

```bash
# Iniciar todo
docker compose up -d --build

# Logs del scraper
docker logs odds-scraper -f

# Tests
cd backend && npm test
cd scraper && python -m pytest tests -q

# Limpiar odds de prueba
curl -X POST http://localhost:3000/api/clear-odds
```

---

## Anti-bot

Algunas casas usan protección avanzada (por ejemplo AWS WAF en BetSafe, que no se pudo evadir y se retiró del ciclo). Estrategias usadas: headless con User-Agent realista, `playwright-stealth`, comportamiento humano simulado (`config/human_behavior.py`) y soporte opcional de proxies (`config/proxy.py`). Pendientes: proxies residenciales con rotación y evasión de fingerprinting.

---

## Pendientes

- Unificar la lógica de detección: existe `scraper/core/surebet_detector.py` (versión Python anterior) y `backend/surebet-detector.js` (la que usa el backend).
- Fijar versiones de las imágenes de Prometheus y Grafana, y no usar credenciales por defecto en Grafana.
- Commitear los `package-lock.json` para que el CI pueda usar `npm ci`.