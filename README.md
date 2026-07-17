# Odds Checker

Sistema de detección de **surebets** (arbitraje deportivo) enfocado en fútbol peruano/internacional, mercados de goles Over/Under. Escrapea 6 casas de apuestas, detecta oportunidades de arbitraje y las muestra en un dashboard Angular con cálculos de stake y ROI.

---

## Stack

| Capa | Tecnología |
|------|-----------|
| Scraper | Python 3.13 + Playwright (Chromium headless) |
| Backend | Node.js + Express + Socket.IO + better-sqlite3 |
| Frontend | Angular 19 (standalone) + RxJS |
| Infra | Docker Compose (3 servicios) |
| DB | SQLite (`odds.db`, WAL mode) |

---

## Arquitectura

```
                    +------------------+
                    |   Frontend       |
                    |   Angular 19     |
                    |   puerto 4200    |
                    +--------+---------+
                             |
                     Socket.IO + REST
                             |
                    +--------+---------+
                    |   Backend        |
                    |   Express + SQLite|
                    |   puerto 3000    |
                    +--------+---------+
                             |
                    POST /api/odds/batch
                    GET  /api/odds/recent
                    POST /api/surebet-detected
                    GET  /api/surebets-active
                             |
                    +--------+---------+
                    |   Scraper        |
                    |   Python/Playwright|
                    |   6 scrapers    |
                    +------------------+
```

### Servicios (docker-compose)

- **`odds-backend`**: Node.js, Express, SQLite. Recibe odds via API, las almacena, las sirve al frontend via REST + Socket.IO.
- **`odds-frontend`**: Angular 19 build en producción (Nginx), se conecta al backend.
- **`odds-scraper`**: Python, Playwright, Chromium. Ejecuta scrapers secuencialmente cada ~45 min.

---

## Flujo de datos

1. **Scraper** abre 6 navegadores Playwright headless, navega a cada casa de apuestas, extrae cuotas de mercados "Goles - Mas/Menos" (Over/Under).
2. Las cuotas se envían vía `POST /api/odds/batch` al backend.
3. **Backend** almacena en SQLite (`raw_odds`) y emite vía Socket.IO.
4. **Surebet Detector** (Python, proceso separado) lee odds recientes de `GET /api/odds/recent`, las bufferiza en memoria, y ejecuta `_check_2way` para encontrar pares complementarios (MAS/MENOS) de distintas casas cuyo inverso sume < 1.0.
5. Surebets detectados se envían vía `POST /api/surebet-detected` y se almacenan en tabla `surebets`.
6. **Frontend** obtiene surebets activos cada 5s via `GET /api/surebets-active?minRoi=1.0`.

---

## Casas de apuestas

| Casa | Scraper | Timeout | Estado |
|------|---------|---------|--------|
| DoradoBet | `scraper_doradobet.py` (requests) | 720s | ✅ Funcional |
| OlimpoBet | `scraper_olimpobet.py` (Playwright) | 300s | ✅ Funcional |
| Stake | `scraper_stake.py` (Playwright) | 300s | ✅ Funcional |
| ApuestaTotal | `scraper_apuesta_total_playwright.py` | 300s | ⚠️ Timeout frecuente (300s) |
| Betano | `scraper_betano_playwright.py` | 300s | ✅ Funcional |
| BetSafe | `scraper_betsafe.py` (Playwright) | 600s | ❌ Bloqueado por AWS WAF |

### Sobre BetSafe

BetSafe.pe está protegido por **AWS WAF** (challenge JavaScript `challenge.compact.js`). Playwright no puede pasar el bypass del WAF incluso con `playwright-stealth`. Las solicitudes son bloqueadas antes de que los datos de eventos se carguen → 0 odds. **No se pudo resolver**; queda fuera del ciclo activo.

---

## Detección de surebets (`surebet_detector.py`)

### Algoritmo

1. **Normalización**: eventos, mercados y selecciones se normalizan para emparejar entre casas.
2. **Buffer en memoria**: `{evento_key -> {mercado -> {casa -> {seleccion -> {cuota, mercado_original}}}}`
3. **Al detectar una nueva cuota**, se ejecuta `_detectar_surebets()`:
   - Reúne todas las casas y selecciones para ese evento/mercado
   - **`_check_2way()`**: para pares de casas, agrupa por línea numérica (ej. 2.5), verifica si las selecciones son complementarias (MAS/MENOS, OVER/UNDER), y calcula `inv = 1/cuota_a + 1/cuota_b`. Si `inv < 1.0` → **surebet**.
   - **`_check_3way()`**: para mercados 1X2 con 3+ casas en la misma línea, busca tripletes con `inv3 < 1.0`.

### Filtros clave

- Solo mercados con **"gol" + "mas/menos"** en el nombre
- Excluye: `1er tiempo`, `2do tiempo`, `asiatico`, `asian`
- Solo líneas con **.5 decimal** (Over X.5 vs Under X.5 cubre todos los resultados)
- **Mercado original**: se normaliza para comparación, quitando sufijos de liga/torneo (ej. "Goles - Mas/Menos - Mundial - Partidos" → "Goles - Mas/Menos"), pero **preservando sufijos team-specific** con paréntesis (ej. "Goles - Mas/Menos (España)" ≠ "Goles - Mas/Menos")

### Cálculo de ROI

```
ROI% = (1 / inv - 1) * 100
```

Donde `inv = 1/cuota_over + 1/cuota_under`.

Si Betano ofrece Over 2.5 @2.5 y DoradoBet Under 2.5 @2.1:
- `inv = 1/2.5 + 1/2.1 = 0.4 + 0.4762 = 0.8762`
- `ROI = (1/0.8762 - 1) * 100 = 14.13%`
- Se apuesta S/47.62 en Betano y S/52.38 en DoradoBet → siempre se gana S/14.13 por cada S/100

---

## Correcciones importantes aplicadas

### 1. Falsos positivos por selecciones idénticas (junio 2026)

`_check_3way()` emparejaba selecciones idénticas (ej. "MENOS DE 2.5 GOLES" vs "MENOS DE 2.5 GOLES") de distintas casas sin verificar complementariedad, generando ~16000 falsos positivos con ROI 87-155%.

**Fix**: `_detectar_surebets()` ahora detecta si el mercado es 2-way (tiene pares MAS/MENOS) y salta `_check_3way()` completamente para mercados over/under. Además se agregó filtro de selecciones idénticas en la sección 3-way.

### 2. Normalización de mercado de Betano

Betano usa formato "Goles - Mas/Menos - Islandia - Urvalsdeild" (con sufijo de liga/torneo). `_normalizar_mercado()` ahora toma `parts[1]` ("Mas/Menos") en vez de `parts[-1]` ("Urvalsdeild"), y se agregó `mercado_cmp` para comparación de mercado original ignorando sufijos de liga.

### 3. Stake y Betano en Docker

Ambos scrapers tenían `headless='false'` por defecto; cambiado a `'true'` para funcionar en Docker sin XServer.

---

## Endpoints del backend

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/api/odds/batch` | Recibe lote de odds desde scrapers |
| GET | `/api/odds/recent` | Devuelve odds recientes (último ciclo) |
| DELETE | `/api/clear-odds` | Limpia raw_odds y surebets |
| POST | `/api/surebet-detected` | Recibe surebet detectado |
| GET | `/api/surebets-active?minRoi=1.0` | Surebets activos con ROI >= umbral |
| POST | `/api/accounts` | Crea cuenta de banca |
| GET | `/api/accounts` | Lista cuentas |
| PUT | `/api/accounts/:id` | Actualiza cuenta |
| GET | `/api/history` | Historial de cuotas |
| GET | `/api/casas` | Lista casas con datos |

---

## Comandos útiles

```bash
# Iniciar todo
docker compose up -d --build

# Ver logs del scraper
docker logs odds-scraper -f 2>&1

# Ver DB directo
docker exec odds-backend sh -c 'node -e "var D=require(\"better-sqlite3\");var db=new D(\"/app/odds.db\");..."'

# Ver producción log
docker exec odds-scraper tail -f /app/logs/production.log

# Ejecutar scraper individual
docker exec odds-scraper python -m scrapers.scraper_doradobet

# Limpiar datos de prueba
curl -X POST http://localhost:3000/api/clear-odds
```

---

## Estado actual (julio 2026)

- **5 casas funcionales**: DoradoBet, OlimpoBet, Stake, ApuestaTotal, Betano
- **BetSafe**: Bloqueado por AWS WAF (no funcional)
- **Detección**: ~10,000 odds por ciclo, 0 surebets típicamente (cuotas alineadas)
- **Ciclo**: 45 min (2700s); ApuestaTotal suele timeout a 300s, el resto completa en ~700s totales
- **Frontend**: 4 tabs (Scanner, Surebets, Calculadora, Banca), Socket.IO en tiempo real

---

## Anti-Bot: Sistemas de protección detectados

Las casas de apuestas implementan protección avanzada. Estrategias aplicadas y pendientes:

| Estrategia | Aplicado | Notas |
|-----------|----------|-------|
| **Headless mode** | ✅ Sí | `headless=True` en todos los scrapers Docker |
| **User-Agent realista** | ✅ Sí | `Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/145` |
| **Playwright Stealth** | ✅ Sí (BetSafe) | `playwright-stealth` vía `hook_playwright_context` — no fue suficiente contra AWS WAF |
| **Retrasos aleatorios** | ✅ Sí | `time.sleep()` entre navegaciones y scrolls |
| **Proxies residenciales** | ❌ No implementado | Proxy config (`config/proxy.py`) existe pero sin rotación |
| **Rotación de IP** | ❌ No implementado | Usar proxies residenciales rotativos entre requests |
| **Captura de token WAF** | ❌ No implementado | AWS WAF emite `aws-waf-token` en cookie tras resolver challenge; se podría capturar y reutilizar |
| **Evasión de fingerprinting** | ❌ No implementado | WebGL, Canvas, fuentes, resolución — personalizar para cada sesión |

### BetSafe y AWS WAF

BetSafe.pe está protegido por **AWS WAF** con challenge JS (`challenge.compact.js`). El WAF ejecuta:
1. Proof-of-work computacional en JavaScript
2. Verificación de WebGL/Canvas fingerprint
3. Análisis de timing y comportamiento
4. Emisión de token `aws-waf-token` en cookie si pasa

`playwright-stealth` no es suficiente porque el challenge detecta la ausencia de ciertas APIs del navegador real y el motor V8 de Node.js tiene diferencias sutiles vs Chrome nativo.

**Posibles soluciones a futuro:**
- Proxy residencial + rotación de IP
- Resolver el challenge manualmente (extraer token vía CDP y reinyectarlo)
- Usar un navegador real vía Browserbase/Fingerprint.com
- Reemplazar BetSafe con otra casa sin WAF

---

## Recomendaciones

1. **ApuestaTotal timeout**: Aumentar timeout a 600s o refactorizar scraper para ser más rápido
2. **BetSafe**: Sin proxies residenciales ni resolución de WAF token, no hay solución
3. **Escalar a más mercados**: Actualmente solo goles Over/Under. Se podría extender a hándicap asiático, córners, tarjetas
4. **Alertas**: Las alertas sonoras fueron eliminadas por solicitud; se podrían reintroducir como notificaciones push vía Web Push API
5. **Persistencia**: SQLite es sencillo pero no escala. Si se agregan más casas/mercados, considerar PostgreSQL
