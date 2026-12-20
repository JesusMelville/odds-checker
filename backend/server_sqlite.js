require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const Redis = require('ioredis');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const client = require('prom-client');

console.log('[STARTUP] Loading server_sqlite.js - version with surebet-detector stats');

const { getDetector } = require('./surebet-detector');
const surebetDetector = getDetector();
const { validarOdd, esCuotaSospechosa, canonicalMercado, cleanEvento, cleanMercado, esEventoVirtual } = require('./normalization');
const alertNotifier = require('./alert-notifier');

// Deduplication map for WebSocket surebet emissions (10s window)
const recentlyEmittedSurebets = new Map();
const DEDUP_TTL_MS = 10000;

function emitSurebetDedup(surebet) {
  if (!surebet) return;
  const now = Date.now();
  const pk = surebet.pair_key || `${surebet.evento_key || ''}|${surebet.mercado || ''}|${surebet.casa_a}|${surebet.seleccion_a}|${surebet.casa_b}|${surebet.seleccion_b}`;
  const last = recentlyEmittedSurebets.get(pk);
  if (last && (now - last) < DEDUP_TTL_MS) {
    return; // Skip duplicate emission within TTL
  }
  recentlyEmittedSurebets.set(pk, now);
  io.emit('new-surebet', surebet);

  // Save surebet to DB
  try {
    const cycleId = getCurrentCycleId();
    saveSurebet(surebet, cycleId);
  } catch (e) {}

  // Send Discord / Telegram alerts
  alertNotifier.notify(surebet).catch(() => {});

  // Periodic memory prune
  if (recentlyEmittedSurebets.size > 2000) {
    for (const [k, t] of recentlyEmittedSurebets.entries()) {
      if (now - t > DEDUP_TTL_MS) recentlyEmittedSurebets.delete(k);
    }
  }
}

function expireSurebet(pairKey) {
  if (!pairKey) return;
  try {
    db.prepare("UPDATE surebets SET estado = 'expirado' WHERE pair_key = ?").run(pairKey);
    io.emit('surebet-removed', { pair_key: pairKey });
  } catch (e) {}
}

let batchUpdateTimer = null;
let pendingBatchCount = 0;

function notifyBatchUpdated(count, cycleId) {
  pendingBatchCount += count;
  if (!batchUpdateTimer) {
    batchUpdateTimer = setTimeout(() => {
      io.emit('batch-updated', { count: pendingBatchCount, cycle_id: cycleId });
      pendingBatchCount = 0;
      batchUpdateTimer = null;
    }, 400); // 400ms debounce window
  }
}

// Prometheus metrics
client.collectDefaultMetrics({
  prefix: 'odds_',
  labels: { app: 'odds-checker-backend' },
});

const httpRequestDuration = new client.Histogram({
  name: 'odds_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});
const httpRequestsTotal = new client.Counter({
  name: 'odds_http_requests_total',
  help: 'Total HTTP requests',
  labelNames: ['method', 'route', 'status'],
});

// Scraper metrics (published by Python scrapers to Redis)
const scraperMetricsGauge = new client.Gauge({
  name: 'odds_scraper',
  help: 'Scraper runtime metrics (casa, runs, failures, odds, latency)',
  labelNames: ['casa', 'metric'],
});

// Queue metrics (BullMQ)
const queueJobsGauge = new client.Gauge({
  name: 'odds_queue_jobs',
  help: 'Jobs in a queue',
  labelNames: ['queue', 'state'],
});

// Surebets and Odds Gauges
const surebetsActiveGauge = new client.Gauge({
  name: 'odds_surebets_active_total',
  help: 'Total active surebets detected',
  collect() {
    try {
      const row = db.prepare("SELECT COUNT(*) as count FROM surebets WHERE estado = 'activo' AND roi_porcentaje >= 0.5").get();
      this.set(row ? row.count : 0);
    } catch (e) {
      this.set(0);
    }
  }
});

const totalOddsGauge = new client.Gauge({
  name: 'odds_total_current_cycle',
  help: 'Total raw odds in current cycle',
  collect() {
    try {
      const cid = getCurrentCycleId();
      const row = db.prepare("SELECT COUNT(*) as count FROM raw_odds WHERE cycle_id = ?").get(cid);
      this.set(row ? row.count : 0);
    } catch (e) {
      this.set(0);
    }
  }
});

// Global error handlers
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

const app = express();

console.log('[STARTUP] Express app created');

// REQUEST LOGGER
app.use((req, res, next) => {
  console.log(`[REQ] ${req.method} ${req.path}`);
  next();
});

// FIRST ROUTE TEST
app.get('/api/first-test', (req, res) => {
  console.log('[DEBUG] /api/first-test hit');
  res.json({ ok: true, message: 'first route works' });
});

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 300, // limit each IP to 300 requests per windowMs
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Stricter rate limit for write endpoints
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  message: { error: 'Too many write requests' }
});

app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:4200' }));
app.use(express.json({ limit: '50mb' }));

// Metrics collection
app.use((req, res, next) => {
  const start = process.hrtime();
  res.on('finish', () => {
    const duration = process.hrtime(start);
    const seconds = duration[0] + duration[1] / 1e9;
    const route = req.route ? req.baseUrl + req.route.path : req.path;
    httpRequestDuration.observe(
      { method: req.method, route, status: res.statusCode },
      seconds
    );
    httpRequestsTotal.inc({ method: req.method, route, status: res.statusCode });
  });
  next();
});

async function collectScraperMetrics() {
  scraperMetricsGauge.reset();
  
  // 1. Populate metrics for all casas directly from SQLite (guarantees all active houses show in Grafana)
  try {
    const cid = getCurrentCycleId();
    const rows = db.prepare(`
      SELECT casa, COUNT(*) as total_odds
      FROM raw_odds
      WHERE cycle_id = ?
      GROUP BY casa
    `).all(cid);

    const activeCasas = new Set();
    for (const r of rows) {
      activeCasas.add(r.casa);
      scraperMetricsGauge.set({ casa: r.casa, metric: 'total_odds' }, r.total_odds);
      scraperMetricsGauge.set({ casa: r.casa, metric: 'successes' }, 1);
      scraperMetricsGauge.set({ casa: r.casa, metric: 'failures' }, 0);
      scraperMetricsGauge.set({ casa: r.casa, metric: 'runs' }, 1);
    }

    // Historical fallback for houses that ran in previous recent cycles
    const histRows = db.prepare(`
      SELECT casa, COUNT(*) as total_odds
      FROM raw_odds
      WHERE fecha >= datetime('now', '-2 hours')
      GROUP BY casa
    `).all();

    for (const r of histRows) {
      if (!activeCasas.has(r.casa)) {
        scraperMetricsGauge.set({ casa: r.casa, metric: 'total_odds' }, r.total_odds);
        scraperMetricsGauge.set({ casa: r.casa, metric: 'successes' }, 1);
        scraperMetricsGauge.set({ casa: r.casa, metric: 'failures' }, 0);
        scraperMetricsGauge.set({ casa: r.casa, metric: 'runs' }, 1);
      }
    }
  } catch (e) {
    console.error('Error collecting SQLite metrics for Prometheus:', e.message);
  }

  // 2. Overlay detailed Redis metrics if scrapers pushed them
  if (redisAvailable && redis) {
    try {
      const keys = await redis.keys('scraper:metrics:*');
      for (const k of keys) {
        const casa = k.split(':').pop();
        const data = await redis.hgetall(k);
        for (const [metric, value] of Object.entries(data)) {
          const n = parseFloat(value);
          if (!Number.isFinite(n)) continue;
          scraperMetricsGauge.set({ casa, metric }, n);
        }
      }
    } catch (e) { /* noop */ }
  }
}

async function collectQueueMetrics() {
  queueJobsGauge.reset();
  if (!redisAvailable || !redis) return;
  try {
    const queuePrefixes = ['bull:predictions:'];
    for (const prefix of queuePrefixes) {
      const queue = prefix.split(':')[1];
      const counts = await redis.pipeline()
        .llen(prefix + 'wait')
        .llen(prefix + 'active')
        .llen(prefix + 'delayed')
        .llen(prefix + 'failed')
        .llen(prefix + 'completed')
        .exec();
      for (const [idx, state] of ['wait', 'active', 'delayed', 'failed', 'completed'].entries()) {
        const val = counts && counts[idx] ? parseInt(counts[idx][1] || 0) : 0;
        queueJobsGauge.set({ queue, state }, val);
      }
    }
  } catch (e) { /* noop */ }
}

app.get('/metrics', async (req, res) => {
  try {
    await Promise.all([collectScraperMetrics(), collectQueueMetrics()]);
    res.set('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
  } catch (err) {
    res.status(500).end(err.message);
  }
});

const server = http.createServer(app);

server.on('request', (req, res) => {
  console.log('[HTTP SERVER] Request:', req.method, req.url);
});

const io = new Server(server, { cors: { origin: process.env.CORS_ORIGIN || 'http://localhost:4200' } });

// Redis for caching (optional - falls back to in-memory if unavailable)
let redis = null;
let redisAvailable = false;
try {
  const Redis = require('ioredis');
  redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    maxRetriesPerRequest: 1,
    retryDelayOnFailover: 100,
    enableReadyCheck: true,
    lazyConnect: true,
    connectTimeout: 2000,
  });
  redis.on('connect', () => { redisAvailable = true; console.log('Redis conectado'); });
  redis.on('error', () => { redisAvailable = false; });
  redis.connect().catch(() => { redisAvailable = false; });
} catch (e) {
  console.log('Redis no disponible, usando cache en memoria');
  redisAvailable = false;
}

// In-memory fallback cache
const memoryCache = new Map();
const CACHE_TTL = 10000; // 10 seconds

const dbPath = path.join(__dirname, 'data', 'odds.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('temp_store = MEMORY');
db.pragma('cache_size = -64000');

db.exec(`
  CREATE TABLE IF NOT EXISTS raw_odds (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    evento TEXT,
    casa TEXT,
    mercado TEXT,
    seleccion TEXT,
    cuota REAL,
    tipo_mercado TEXT,
    liga TEXT,
    deporte TEXT DEFAULT 'Futbol',
    fecha DATETIME DEFAULT CURRENT_TIMESTAMP,
    es_pre_live INTEGER DEFAULT 1,
    cycle_id INTEGER,
    UNIQUE(evento, casa, mercado, seleccion)
  );

  CREATE TABLE IF NOT EXISTS surebets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pair_key TEXT UNIQUE,
    evento TEXT,
    evento_key TEXT,
    mercado TEXT,
    casa_a TEXT,
    cuota_a REAL,
    seleccion_a TEXT,
    casa_b TEXT,
    cuota_b REAL,
    seleccion_b TEXT,
    casa_c TEXT,
    cuota_c REAL,
    seleccion_c TEXT,
    suma_inversas REAL,
    roi_porcentaje REAL,
    stake_a REAL,
    stake_b REAL,
    stake_c REAL,
    alertas TEXT,
    estado TEXT DEFAULT 'activo',
    es_pre_live INTEGER DEFAULT 1,
    apostado_en DATETIME,
    resultado TEXT DEFAULT 'pendiente',
    ganancia REAL,
    cycle_id INTEGER,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    casa TEXT,
    usuario TEXT,
    correo TEXT,
    saldo REAL DEFAULT 0,
    fecha_registro DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS team_name_cache (
    normalized_key TEXT NOT NULL,
    original_name TEXT NOT NULL,
    casa TEXT NOT NULL,
    count INTEGER DEFAULT 1,
    last_seen DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (normalized_key, original_name, casa)
  );

  CREATE TABLE IF NOT EXISTS cycles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    finished_at DATETIME,
    total_odds INTEGER DEFAULT 0,
    total_casas INTEGER DEFAULT 0,
    duracion_seg REAL,
    notas TEXT
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

console.log('SQLite: Conectada OK');

// Load persistent alert status from SQLite
try {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'alerts_enabled'").get();
  if (row) {
    alertNotifier.setEnabled(row.value === 'true');
    console.log(`[STARTUP] Alertas restauradas desde BD: ${row.value === 'true' ? 'ACTIVADAS' : 'PAUSADAS'}`);
  }
} catch (e) {}

// Migrate: add resultado/ganancia columns if missing
try { db.prepare("ALTER TABLE surebets ADD COLUMN resultado TEXT DEFAULT 'pendiente'").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN ganancia REAL").run(); } catch (e) {}
try { db.prepare("ALTER TABLE raw_odds ADD COLUMN es_pre_live INTEGER DEFAULT 1").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN es_pre_live INTEGER DEFAULT 1").run(); } catch (e) {}
try { db.prepare("ALTER TABLE raw_odds ADD COLUMN cycle_id INTEGER").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN cycle_id INTEGER").run(); } catch (e) {}
// New columns for 1X2 (3-way) surebets
try { db.prepare("ALTER TABLE surebets ADD COLUMN casa_c TEXT").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN cuota_c REAL").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN seleccion_c TEXT").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN stake_c REAL").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN es_virtual INTEGER DEFAULT 0").run(); } catch (e) {}

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_raw_fecha ON raw_odds(fecha DESC);
  CREATE INDEX IF NOT EXISTS idx_raw_pre_live ON raw_odds(es_pre_live, fecha DESC);
  CREATE INDEX IF NOT EXISTS idx_raw_casa ON raw_odds(casa);
  CREATE INDEX IF NOT EXISTS idx_sb_estado ON surebets(estado, roi_porcentaje);
  CREATE INDEX IF NOT EXISTS idx_sb_timestamp ON surebets(timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_raw_cycle ON raw_odds(cycle_id);
  CREATE INDEX IF NOT EXISTS idx_sb_cycle ON surebets(cycle_id);
`);
console.log('SQLite: Indexes OK');

// Cleanup inicial de team_name_cache
try {
  const r1 = db.prepare(
    `DELETE FROM team_name_cache WHERE count < 3 AND last_seen < datetime('now', '-7 days')`
  ).run();
  const r2 = db.prepare(
    `DELETE FROM team_name_cache WHERE last_seen < datetime('now', '-30 days')`
  ).run();
  if (r1.changes + r2.changes > 0) {
    console.log(`[TTL Startup] Team-cache cleanup: ${r1.changes + r2.changes} eliminadas`);
  }
} catch (e) {
  console.log('[TTL] Error en cleanup inicial:', e.message);
}

// Tarea periódica de expiración de surebets inactivas (cada 15 segundos)
setInterval(() => {
  try {
    const res = db.prepare(`
      UPDATE surebets
      SET estado = 'expirado'
      WHERE estado = 'activo'
      AND (
        (es_pre_live = 0 AND timestamp < datetime('now', '-45 seconds'))
        OR
        (es_pre_live = 1 AND timestamp < datetime('now', '-4 minutes'))
        OR
        timestamp < datetime('now', '-5 minutes')
      )
    `).run();
    if (res.changes > 0) {
      console.log(`[SUREBET TTL] ${res.changes} surebets marcadas como expiradas`);
      io.emit('surebets-expired', { count: res.changes });
    }

    // Purgar cuotas crudas obsoletas (> 2 horas) para mantener SQLite ligero y sin datos fantasma
    db.prepare("DELETE FROM raw_odds WHERE fecha < datetime('now', '-2 hours')").run();
  } catch (e) {
    console.error('[SUREBET TTL] Error en expiración:', e.message);
  }
}, 15000);

io.on('connection', (socket) => {
  console.log('Dashboard vinculado:', socket.id);
  const surebets = db.prepare("SELECT * FROM surebets WHERE estado = 'activo' AND roi_porcentaje >= 0.1 ORDER BY timestamp DESC LIMIT 50").all();
  socket.emit('initial-surebets', surebets);
  const cycleId = getCurrentCycleId();
  const rows = db.prepare('SELECT * FROM raw_odds WHERE cycle_id = ? ORDER BY fecha DESC LIMIT 50').all(cycleId);
  socket.emit('initial-data', rows);
  socket.emit('cycle-info', { cycle_id: cycleId, started_at: cycleStartTime });
});

// === CYCLE MANAGEMENT ===
let currentCycleId = null;
let cycleStartTime = null;

function getCurrentCycleId() {
  if (!currentCycleId) {
    const row = db.prepare('SELECT id FROM cycles ORDER BY id DESC LIMIT 1').get();
    if (row) {
      currentCycleId = row.id;
    } else {
      const r = db.prepare('INSERT INTO cycles DEFAULT VALUES').run();
      currentCycleId = r.lastInsertRowid;
    }
  }
  return currentCycleId;
}

// Busca el ciclo más reciente que tenga cuotas para un partido.
// El ciclo actual puede estar vacío a mitad del scraping; para el análisis
// predictivo usamos el último ciclo con datos de ambos equipos.
function findBestCycleForTeams(team1, team2) {
  const t1 = (team1 || '').toLowerCase();
  const t2 = (team2 || '').toLowerCase();
  if (!t1 || !t2) return getCurrentCycleId();

  const row = db.prepare(`
    SELECT cycle_id FROM raw_odds
    WHERE (LOWER(evento) LIKE '%' || ? || '%' OR LOWER(evento) LIKE '%' || ? || '%')
    ORDER BY cycle_id DESC LIMIT 1
  `).get(t1, t2);
  return row ? row.cycle_id : getCurrentCycleId();
}

// Start new cycle — mark previous as finished, keep historical data
app.post('/api/cycle/start', writeLimiter, (req, res) => {
  try {
    // Close previous cycle
    if (currentCycleId) {
      const duracion = cycleStartTime ? (Date.now() - cycleStartTime) / 1000 : 0;
      db.prepare('UPDATE cycles SET finished_at = CURRENT_TIMESTAMP, duracion_seg = ? WHERE id = ?')
        .run(duracion, currentCycleId);
    }

    // Create new cycle (NO data deletion - historical data preserved)
    const r = db.prepare('INSERT INTO cycles DEFAULT VALUES').run();
    currentCycleId = r.lastInsertRowid;
    cycleStartTime = Date.now();

    // Mark active surebets older than 8 minutes as expired
    db.prepare("UPDATE surebets SET estado = 'expirado' WHERE estado = 'activo' AND timestamp < datetime('now', '-8 minutes')").run();

    // Reset in-memory detector buffers for fresh cycle matching
    surebetDetector.purgeAll();

    console.log(`[CYCLE] Nuevo ciclo #${currentCycleId} iniciado (data histórica preservada)`);
    io.emit('cycle-started', { cycle_id: currentCycleId });
    res.json({ status: 'ok', cycle_id: currentCycleId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get current cycle
app.get('/api/cycle/current', (req, res) => {
  try {
    const id = getCurrentCycleId();
    const cycle = db.prepare('SELECT * FROM cycles WHERE id = ?').get(id);
    const oddsCount = db.prepare('SELECT COUNT(*) as cnt FROM raw_odds WHERE cycle_id = ?').get(id);
    res.json({ ...cycle, odds_count: oddsCount.cnt });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Cycle history
app.get('/api/cycle/history', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT c.*, 
        (SELECT COUNT(*) FROM raw_odds WHERE cycle_id = c.id) as odds_count,
        (SELECT COUNT(DISTINCT casa) FROM raw_odds WHERE cycle_id = c.id) as casas_count,
        (SELECT COUNT(*) FROM surebets WHERE cycle_id = c.id) as surebets_count
      FROM cycles c ORDER BY c.id DESC LIMIT 50
    `).all();
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === LIMPIAR DATOS SCRAPERS (legacy) ===
app.post('/api/clear-odds', (req, res) => {
  try {
    db.exec('DELETE FROM raw_odds; DELETE FROM surebets;');
    console.log('Datos limpiados');
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === RECIBIR ODDS INDIVIDUAL ===
app.post('/api/update-odds', (req, res) => {
  const data = req.body;
  const errs = validarOdd(data);
  if (errs.length > 0) {
    console.log(`RECHAZADO: ${errs.join(', ')} | ${data.evento} ${data.casa} ${data.seleccion}`);
    return res.status(400).json({ status: 'error', errors: errs });
  }
  console.log(`RECIBIDO: ${data.evento} | ${data.casa}`);
  const parsedCuota = parseFloat(data.cuota) || 0;
  try {
    const cycleId = getCurrentCycleId();
    // Canonicalize mercado before storing
    const mercadoCanon = canonicalMercado(data.mercado || '');
    const stmt = db.prepare(`
      INSERT INTO raw_odds (evento, casa, mercado, seleccion, cuota, tipo_mercado, liga, deporte, es_pre_live, cycle_id, fecha)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(evento, casa, mercado, seleccion) DO UPDATE SET
        cuota = excluded.cuota,
        tipo_mercado = excluded.tipo_mercado,
        liga = excluded.liga,
        deporte = excluded.deporte,
        es_pre_live = excluded.es_pre_live,
        cycle_id = excluded.cycle_id,
        fecha = CURRENT_TIMESTAMP
    `);
    stmt.run(
      data.evento, data.casa, mercadoCanon || data.mercado || '',
      data.seleccion || '', parsedCuota,
      data.tipo_mercado || '', data.liga || '', data.deporte || 'Futbol',
      data.es_pre_live != null ? (data.es_pre_live ? 1 : 0) : 1,
      cycleId
    );

    // Real-time surebet detection
    const result = surebetDetector.registrarOportunidad(data);
    if (result) {
      if (result.type === 'surebet') {
        saveSurebet(result.data, cycleId);
        emitSurebetDedup(result.data);
      } else if (result.type === 'removed') {
        expireSurebet(result.pair_key);
      }
    }

    io.emit('new-opportunity', data);
    // Invalidate processed cache for current cycle
    cacheDel(`odds:processed:${cycleId}`).catch(() => {});
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === HEALTH CHECK ===
app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));
app.get('/api/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// === RECIBIR ODDS EN BATCH ===
app.post('/api/update-odds-batch', (req, res) => {
  const lista = req.body;
  if (!Array.isArray(lista) || lista.length === 0) {
    return res.status(400).json({ status: 'error', message: 'Se esperaba un array' });
  }
  const validos = [];
  const rechazados = [];
  for (const d of lista) {
    const errs = validarOdd(d);
    if (errs.length > 0) {
      rechazados.push({ evento: d.evento, casa: d.casa, seleccion: d.seleccion, errors: errs });
    } else {
      validos.push(d);
    }
  }
  if (rechazados.length > 0) {
    console.log(`BATCH: ${rechazados.length} rechazados de ${lista.length}: ${rechazados[0].errors.join(', ')}`);
  }
  if (validos.length === 0) {
    return res.status(400).json({ status: 'error', message: 'Ningun odd valido en el batch', rechazados });
  }
  try {
    const cycleId = getCurrentCycleId();
    const stmt = db.prepare(`
      INSERT INTO raw_odds (evento, casa, mercado, seleccion, cuota, tipo_mercado, liga, deporte, es_pre_live, cycle_id, fecha)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(evento, casa, mercado, seleccion) DO UPDATE SET
        cuota = excluded.cuota,
        tipo_mercado = excluded.tipo_mercado,
        liga = excluded.liga,
        deporte = excluded.deporte,
        es_pre_live = excluded.es_pre_live,
        cycle_id = excluded.cycle_id,
        fecha = CURRENT_TIMESTAMP
    `);
    const upsertMany = db.transaction((items) => {
      for (const d of items) {
        // Canonicalize mercado before storing
        const mercadoCanon = canonicalMercado(d.mercado || '');
        stmt.run(
          d.evento, d.casa, mercadoCanon || d.mercado || '',
          d.seleccion || '', parseFloat(d.cuota) || 0,
          d.tipo_mercado || '', d.liga || '', d.deporte || 'Futbol',
          d.es_pre_live != null ? (d.es_pre_live ? 1 : 0) : 1,
          cycleId
        );
      }
    });
    upsertMany(validos);

    // Fast batch surebet detection
    const batchResult = surebetDetector.registrarLote ? surebetDetector.registrarLote(validos) : { surebets: [], removed: [] };
    const foundSurebets = batchResult.surebets || (Array.isArray(batchResult) ? batchResult : []);
    const removedSurebets = batchResult.removed || [];

    // When matches go live, expire any active pre-match surebets in SQLite
    const liveEvents = new Set(
      validos.filter(d => d.es_pre_live === 0 || d.es_pre_live === false || d.es_pre_live === '0')
             .map(d => cleanEvento(d.evento))
             .filter(Boolean)
    );
    if (liveEvents.size > 0) {
      const expStmt = db.prepare(`
        UPDATE surebets SET estado = 'expirado'
        WHERE estado = 'activo' AND es_pre_live = 1 AND evento_key = ?
      `);
      for (const evKey of liveEvents) {
        expStmt.run(evKey);
      }
    }

    for (const sb of foundSurebets) {
      saveSurebet(sb, cycleId);
      emitSurebetDedup(sb);
    }
    for (const rm of removedSurebets) {
      expireSurebet(rm.pair_key);
    }

    notifyBatchUpdated(validos.length, cycleId);
    // Invalidate processed cache for current cycle
    cacheDel(`odds:processed:${cycleId}`).catch(() => {});
    res.json({ status: 'ok', upserted: validos.length, rejected: rechazados.length, cycle_id: cycleId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

function saveAlertSetting(enabled) {
  try {
    db.prepare(`
      INSERT INTO app_settings (key, value, updated_at) 
      VALUES ('alerts_enabled', ?, CURRENT_TIMESTAMP)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
    `).run(enabled ? 'true' : 'false');
  } catch (e) {
    console.error('Error saving alerts setting:', e.message);
  }
}

// === CONTROL DE ALERTAS (Discord / Telegram) ===
app.get('/api/alerts/status', (req, res) => {
  res.json(alertNotifier.getStatus());
});

app.post('/api/alerts/toggle', (req, res) => {
  const enabled = alertNotifier.toggle();
  saveAlertSetting(enabled);
  io.emit('alerts-status-changed', { enabled });
  res.json({ status: 'ok', enabled, message: `Alertas ${enabled ? 'ACTIVADAS' : 'PAUSADAS'}` });
});

app.post('/api/alerts/enable', (req, res) => {
  alertNotifier.setEnabled(true);
  saveAlertSetting(true);
  io.emit('alerts-status-changed', { enabled: true });
  res.json({ status: 'ok', enabled: true, message: 'Alertas ACTIVADAS' });
});

app.post('/api/alerts/disable', (req, res) => {
  alertNotifier.setEnabled(false);
  saveAlertSetting(false);
  io.emit('alerts-status-changed', { enabled: false });
  res.json({ status: 'ok', enabled: false, message: 'Alertas PAUSADAS' });
});

// === OBTENER ODDS RECIENTES ===
// === ODDS AGRUPADAS (optimizado para frontend) ===
app.get('/api/odds/grouped', (req, res) => {
  try {
    const preLive = req.query.pre_live;
    const reqCycleId = req.query.cycle_id;
    const cycleId = reqCycleId ? parseInt(reqCycleId) : getCurrentCycleId();
    let where = " WHERE (fecha >= datetime('now', '-10 minutes') OR cycle_id = ?)";
    const params = [cycleId];
    if (preLive === '1') { where += ' AND es_pre_live = 1'; }
    else if (preLive === '0') { where += ' AND es_pre_live = 0'; }

    const rows = db.prepare(`SELECT evento, casa, mercado, seleccion, cuota, tipo_mercado, liga, deporte, es_pre_live FROM raw_odds${where} ORDER BY fecha DESC`).all(...params);

    const eventos = new Map();
    for (const r of rows) {
      if (r.cuota == null || !r.seleccion) continue;
      const ek = r.evento;
      if (!eventos.has(ek)) eventos.set(ek, { evento: ek, liga: r.liga || '', deporte: r.deporte || 'Futbol', es_pre_live: !!r.es_pre_live, casas: {} });
      const ev = eventos.get(ek);
      if (!ev.casas[r.casa]) ev.casas[r.casa] = {};
      const mk = r.mercado || r.tipo_mercado || 'general';
      if (!ev.casas[r.casa][mk]) ev.casas[r.casa][mk] = [];
      ev.casas[r.casa][mk].push({ s: r.seleccion, c: parseFloat(r.cuota) || 0 });
    }

    const result = Array.from(eventos.values());
    res.json({ eventos: result, total: result.length, totalOdds: rows.length, cycle_id: cycleId });
  } catch (e) {
    res.status(500).json({ eventos: [], total: 0, totalOdds: 0 });
  }
});

// === ODDS RECENT (crudo, para pair processor) ===
app.get('/api/odds/recent', (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 50000, 50000);
    const preLive = req.query.pre_live;
    let rows;
    if (preLive === '1') {
      rows = db.prepare('SELECT * FROM raw_odds WHERE es_pre_live = 1 ORDER BY fecha DESC LIMIT ?').all(limit);
    } else if (preLive === '0') {
      rows = db.prepare('SELECT * FROM raw_odds WHERE es_pre_live = 0 ORDER BY fecha DESC LIMIT ?').all(limit);
    } else {
      rows = db.prepare('SELECT * FROM raw_odds ORDER BY fecha DESC LIMIT ?').all(limit);
    }
    const items = rows.filter(r => r.cuota != null && r.seleccion).map(r => ({
      evento: r.evento, casa: r.casa,
      mercado: r.mercado || '', seleccion: r.seleccion,
      cuota: parseFloat(r.cuota) || 0, liga: r.liga || '',
      deporte: r.deporte || 'Futbol',
      tipo_mercado: r.tipo_mercado || '',
      es_pre_live: r.es_pre_live != null ? !!r.es_pre_live : true
    }));
    res.json(items);
  } catch (e) {
    res.status(500).json([]);
  }
});

// === ODDS PROCESSED: cruces en backend ===
const oddsProcessor = require('./odds-processor');
const PROCESSED_CACHE_TTL = 10; // seconds

// Cache helpers with Redis fallback to memory
// Both paths return the parsed object (or null) so callers don't re-parse.
async function cacheGet(key) {
  if (redisAvailable && redis) {
    try {
      const raw = await redis.get(key);
      if (raw == null) return null;
      return JSON.parse(raw);
    } catch (e) {
      redisAvailable = false;
    }
  }
  const entry = memoryCache.get(key);
  if (entry && Date.now() - entry.ts < CACHE_TTL) {
    return entry.data;
  }
  return null;
}

async function cacheSet(key, data, ttl = PROCESSED_CACHE_TTL) {
  if (redisAvailable && redis) {
    try {
      await redis.setex(key, ttl, JSON.stringify(data));
      return;
    } catch (e) {
      redisAvailable = false;
    }
  }
  memoryCache.set(key, { data, ts: Date.now() });
}

async function cacheDel(key) {
  if (redisAvailable && redis) {
    try {
      await redis.del(key);
      return;
    } catch (e) {
      redisAvailable = false;
    }
  }
  memoryCache.delete(key);
}

app.get('/api/odds/processed', async (req, res) => {
  try {
    const cycleId = req.query.cycle_id ? parseInt(req.query.cycle_id) : getCurrentCycleId();
    const cacheKey = `odds:processed:${cycleId}`;

    // Try cache first
    const cached = await cacheGet(cacheKey);
    if (cached) {
      return res.json({ ...cached, cycle_id: cycleId, cached: true });
    }

    const rows = db.prepare(
      `SELECT evento, casa, mercado, seleccion, cuota, tipo_mercado, liga, deporte, es_pre_live 
       FROM raw_odds 
       WHERE fecha >= datetime('now', '-15 minutes')`
    ).all();
    const odds = rows.filter(r => r.cuota != null && r.seleccion).map(r => ({
      ...r, cuota: parseFloat(r.cuota) || 0
    }));
    const result = oddsProcessor.processAllOdds(odds);

    // Store in cache with TTL
    await cacheSet(cacheKey, result);

    res.json({ ...result, cycle_id: cycleId });
  } catch (e) {
    console.error('[ODDS PROCESSED] Error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// === MATCH ODDS FOR BETS: odds reales para combinadas ===
app.post('/api/odds/match-bets', (req, res) => {
  try {
    const { team1, team2, bets } = req.body;
    if (!team1 || !team2 || !bets) return res.status(400).json({ error: 'team1, team2, and bets required' });

    const casasPermitidas = req.body.casas && Array.isArray(req.body.casas)
      ? req.body.casas
      : ['Betano', 'Apuesta Total'];

    const cycleId = req.body.cycle_id ? parseInt(req.body.cycle_id) : findBestCycleForTeams(team1, team2);
    const placeholders = casasPermitidas.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT evento, casa, mercado, seleccion, cuota FROM raw_odds WHERE cycle_id = ? AND casa IN (${placeholders})`
    ).all(cycleId, ...casasPermitidas);

    const t1 = team1.toLowerCase();
    const t2 = team2.toLowerCase();

    const matched = rows.filter(r => {
      if (r.cuota == null) return false;
      const ev = (r.evento || '').toLowerCase();
      return (ev.includes(t1) || ev.includes(t2));
    });

    const casasFinal = {};
    for (const r of matched) {
      if (!casasPermitidas.includes(r.casa)) continue;
      if (!casasFinal[r.casa]) casasFinal[r.casa] = [];
      const mMap = new Map(casasFinal[r.casa].map(m => [m.mercado, m]));
      const mk = r.mercado || '';
      if (!mMap.has(mk)) mMap.set(mk, { mercado: mk, selections: [] });
      mMap.get(mk).selections.push({ seleccion: r.seleccion, cuota: parseFloat(r.cuota) || 0 });
      casasFinal[r.casa] = Array.from(mMap.values());
    }

    const result = oddsProcessor.matchOddsForBets(bets, casasFinal);
    res.json(result);
  } catch (e) {
    console.error('[MATCH BETS] Error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// === SUREBET HELPER: Save surebet to DB ===
function saveSurebet(sb, cycleId) {
  try {
    const roi = parseFloat(sb.roi_porcentaje) || 0;
    if (roi <= 0.05) return; // Ignore zero or negative ROI phantom surebets
    const cleanMercado = (sb.mercado || '').split('___')[0];
    const mLow = cleanMercado.toLowerCase();
    // 1X2 pertenece exclusivamente al Scanner de 3 Vías, nunca a Surebets
    if (mLow === '1x2' || /1x2|resultado\s*del\s*partido|ganador\s*del\s*partido|tres\s*vias|match\s*result/i.test(mLow) || sb.casa_c) {
      return;
    }
    const pairKey = sb.pair_key || `${sb.evento_key || ''}|${cleanMercado}|${sb.casa_a}|${sb.seleccion_a}|${sb.casa_b}|${sb.seleccion_b}`;
    const isVirt = sb.es_virtual != null ? (sb.es_virtual ? 1 : 0) : (esEventoVirtual(sb.evento) ? 1 : 0);
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO surebets
      (pair_key, evento, evento_key, mercado, casa_a, cuota_a, seleccion_a,
       casa_b, cuota_b, seleccion_b, casa_c, cuota_c, seleccion_c,
       suma_inversas, roi_porcentaje, stake_a, stake_b, stake_c,
       alertas, estado, es_pre_live, es_virtual, cycle_id, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `);
    stmt.run(
      pairKey, sb.evento, sb.evento_key, cleanMercado,
      sb.casa_a, sb.cuota_a, sb.seleccion_a,
      sb.casa_b, sb.cuota_b, sb.seleccion_b,
      null, null, null,
      sb.suma_inversas, roi,
      sb.stake_a || null, sb.stake_b || null, null,
      sb.alertas ? JSON.stringify(sb.alertas) : null,
      roi >= 0.1 ? 'activo' : 'bajo-roi',
      sb.es_pre_live != null ? (sb.es_pre_live ? 1 : 0) : 1,
      isVirt,
      cycleId
    );
  } catch (e) {
    console.error('Error guardando surebet:', e.message);
  }
}

// === RECIBIR SUREBETS (legacy - from external detector) ===
app.post('/api/surebet-detected', (req, res) => {
  const sb = req.body;
  console.log('SUREBET RECIBIDO:', sb?.evento?.substring(0,30), sb?.casa_a, sb?.casa_b, sb?.roi_porcentaje+'%');
  try {
    const cycleId = getCurrentCycleId();
    saveSurebet(sb, cycleId);
    io.emit('new-surebet', sb);
    res.json({ status: 'ok' });
  } catch (e) {
    console.error('Error guardando surebet:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// === OBTENER SUREBETS ACTIVOS ===
app.get('/api/surebets-active', (req, res) => {
  try {
    const minRoi = parseFloat(req.query.minRoi || 1.0);
    const preLive = req.query.pre_live;
    const tipo = req.query.tipo; // 'real' | 'virtual' | 'todos'
    let sql = "SELECT * FROM surebets WHERE roi_porcentaje >= ? AND estado = ? AND mercado != '1X2' AND casa_c IS NULL";
    const params = [minRoi, 'activo'];

    if (preLive === '1') {
      sql += ' AND es_pre_live = 1';
    } else if (preLive === '0') {
      sql += ' AND es_pre_live = 0';
    }

    if (tipo === 'real') {
      sql += ' AND (es_virtual IS NULL OR es_virtual = 0)';
    } else if (tipo === 'virtual') {
      sql += ' AND es_virtual = 1';
    }

    sql += ' ORDER BY timestamp DESC LIMIT 50';
    const rows = db.prepare(sql).all(...params);
    res.json(rows);
  } catch (e) {
    res.status(500).json([]);
  }
});

// === SUREBET DETECTOR STATS ===
app.get('/api/surebet-detector/stats', (req, res) => {
  console.log('[DEBUG] /api/surebet-detector/stats hit');
  try {
    const stats = surebetDetector.getStats();
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// TEST ROUTE
app.get('/api/test-route', (req, res) => {
  console.log('[DEBUG] /api/test-route hit');
  res.json({ ok: true, message: 'test route works' });
});

// === HISTORIAL ===
app.get('/api/history', (req, res) => {
  try {
    const porCasa = Math.min(parseInt(req.query.porCasa) || 5000, 10000);
    const rows = db.prepare(`
      SELECT * FROM raw_odds WHERE id IN (
        SELECT id FROM (
          SELECT id, ROW_NUMBER() OVER (PARTITION BY casa ORDER BY fecha DESC) as rn
          FROM raw_odds
        ) WHERE rn <= ?
      ) ORDER BY casa, fecha DESC
    `).all(porCasa);
    res.json(rows);
  } catch (e) {
    res.status(500).json([]);
  }
});

// === CASAS ACTIVAS ===
app.get('/api/casas', (req, res) => {
  try {
    const rows = db.prepare('SELECT DISTINCT casa FROM raw_odds WHERE casa IS NOT NULL AND casa != ?').all('');
    res.json(rows.map(r => r.casa).filter(Boolean));
  } catch (e) {
    res.status(500).json([]);
  }
});

// === CUENTAS ===
app.get('/api/my-accounts', (req, res) => {
  try {
    const accounts = db.prepare('SELECT * FROM accounts ORDER BY id').all();
    const capital = accounts.reduce((sum, a) => sum + (a.saldo || 0), 0);
    res.json({ accounts, totalCapital: capital });
  } catch (e) {
    res.status(500).json({ accounts: [], totalCapital: 0 });
  }
});

app.post('/api/accounts', (req, res) => {
  try {
    const casa = (req.body.casa || '').trim();
    const correo = (req.body.correo || '').trim();
    if (!casa || !correo) {
      return res.status(400).json({ error: 'Casa y correo son obligatorios' });
    }
    const dup = db.prepare('SELECT id FROM accounts WHERE LOWER(casa)=LOWER(?) AND LOWER(correo)=LOWER(?)').get(casa, correo);
    if (dup) {
      return res.status(409).json({ error: `Ya existe una cuenta en ${casa} con el correo ${correo}` });
    }
    const stmt = db.prepare('INSERT INTO accounts (casa, usuario, correo, saldo) VALUES (?, ?, ?, ?)');
    const result = stmt.run(
      casa, req.body.usuario || '',
      correo, parseFloat(req.body.saldo) || 0
    );
    const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(result.lastInsertRowid);
    res.json(acct);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/accounts/:id', (req, res) => {
  try {
    const casa = (req.body.casa || '').trim();
    const correo = (req.body.correo || '').trim();
    if (!casa || !correo) {
      return res.status(400).json({ error: 'Casa y correo son obligatorios' });
    }
    const dup = db.prepare('SELECT id FROM accounts WHERE LOWER(casa)=LOWER(?) AND LOWER(correo)=LOWER(?) AND id != ?').get(casa, correo, req.params.id);
    if (dup) {
      return res.status(409).json({ error: `Ya existe otra cuenta en ${casa} con el correo ${correo}` });
    }
    const stmt = db.prepare('UPDATE accounts SET casa=?, usuario=?, correo=?, saldo=? WHERE id=?');
    stmt.run(
      casa, req.body.usuario || '',
      correo, parseFloat(req.body.saldo) || 0,
      req.params.id
    );
    const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(req.params.id);
    res.json(acct);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/accounts/:id', (req, res) => {
  try {
    const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(req.params.id);
    if (!acct) {
      return res.status(404).json({ error: 'Cuenta no encontrada' });
    }
    db.prepare('DELETE FROM accounts WHERE id = ?').run(req.params.id);
    res.json({ deleted: true, account: acct });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === REGISTRAR APUESTA MANUAL (desde calculadora) ===
app.post('/api/bets', (req, res) => {
  try {
    const stmt = db.prepare(`
      INSERT INTO surebets (
        evento, mercado, casa_a, cuota_a, seleccion_a,
        casa_b, cuota_b, seleccion_b, casa_c, cuota_c, seleccion_c,
        stake_a, stake_b, stake_c, estado, resultado, roi_porcentaje, es_virtual
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'apostado', 'pendiente', ?, ?)
    `);
    const ca = parseFloat(req.body.cuotaA) || 0;
    const cb = parseFloat(req.body.cuotaB) || 0;
    const cc = parseFloat(req.body.cuotaC) || 0;
    const stakeA = parseFloat(req.body.stakeA) || 0;
    const stakeB = parseFloat(req.body.stakeB) || 0;
    const stakeC = parseFloat(req.body.stakeC) || 0;
    const totalStake = stakeA + stakeB + stakeC;
    
    let retMin = 0;
    if (cc > 0 && stakeC > 0) {
      retMin = Math.min(stakeA * ca, stakeB * cb, stakeC * cc);
    } else {
      retMin = Math.min(stakeA * ca, stakeB * cb);
    }
    const roi = totalStake > 0 ? Math.round(((retMin - totalStake) / totalStake) * 10000) / 100 : 0;
    const isVirt = esEventoVirtual(req.body.evento || '') ? 1 : 0;

    const result = stmt.run(
      req.body.evento || 'Manual',
      req.body.mercado || '',
      req.body.casaA || '', ca, req.body.seleccionA || '',
      req.body.casaB || '', cb, req.body.seleccionB || '',
      req.body.casaC || null, cc > 0 ? cc : null, req.body.seleccionC || null,
      stakeA, stakeB, stakeC > 0 ? stakeC : null,
      roi, isVirt
    );

    // Actualizar saldo de cuentas en banca si existen
    const deductAccount = (casa, stake) => {
      if (!casa || !stake || stake <= 0) return;
      try {
        db.prepare('UPDATE accounts SET saldo = saldo - ? WHERE LOWER(casa) = LOWER(?)').run(stake, casa.trim());
      } catch (err) {}
    };
    deductAccount(req.body.casaA, stakeA);
    deductAccount(req.body.casaB, stakeB);
    deductAccount(req.body.casaC, stakeC);

    const bet = db.prepare('SELECT * FROM surebets WHERE id = ?').get(result.lastInsertRowid);
    io.emit('surebet-updated', bet);
    res.json(bet);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === MARCAR APOSTADO ===
app.post('/api/surebet/:id/mark-bet', (req, res) => {
  try {
    const stmt = db.prepare(
      'UPDATE surebets SET estado = ?, apostado_en = CURRENT_TIMESTAMP, stake_a = ?, stake_b = ? WHERE id = ?'
    );
    stmt.run('apostado', req.body.stake_a || null, req.body.stake_b || null, req.params.id);
    const sb = db.prepare('SELECT * FROM surebets WHERE id = ?').get(req.params.id);
    io.emit('surebet-updated', sb);
    res.json(sb);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === MARCAR RESULTADO ===
app.delete('/api/surebet/:id', (req, res) => {
  try {
    const sb = db.prepare('SELECT * FROM surebets WHERE id = ?').get(req.params.id);
    if (!sb) return res.status(404).json({ error: 'Apuesta no encontrada' });
    db.prepare('DELETE FROM surebets WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/surebet/:id/mark-result', (req, res) => {
  try {
    const { resultado, ganancia } = req.body;
    if (!['ganada', 'perdida', 'cancelada'].includes(resultado)) {
      return res.status(400).json({ error: 'resultado invalido' });
    }
    const stmt = db.prepare(
      'UPDATE surebets SET resultado = ?, ganancia = ?, estado = ? WHERE id = ?'
    );
    stmt.run(resultado, ganancia != null ? parseFloat(ganancia) : null, resultado, req.params.id);
    const sb = db.prepare('SELECT * FROM surebets WHERE id = ?').get(req.params.id);
    io.emit('surebet-updated', sb);
    res.json(sb);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === P&L STATS ===
app.get('/api/pnl', (req, res) => {
  try {
    const stats = db.prepare(`
      SELECT
        COUNT(*) as total_apostadas,
        SUM(CASE WHEN resultado = 'ganada' THEN 1 ELSE 0 END) as ganadas,
        SUM(CASE WHEN resultado = 'perdida' THEN 1 ELSE 0 END) as perdidas,
        SUM(CASE WHEN resultado = 'cancelada' THEN 1 ELSE 0 END) as canceladas,
        COALESCE(SUM(ganancia), 0) as ganancia_neta,
        COALESCE(SUM(stake_a + stake_b), 0) as total_invertido
      FROM surebets WHERE estado IN ('ganada', 'perdida', 'cancelada')
    `).get();
    const roi = stats.total_invertido > 0
      ? ((stats.ganancia_neta / stats.total_invertido) * 100).toFixed(2)
      : '0.00';
    const pendientes = db.prepare(`
      SELECT COUNT(*) as count FROM surebets WHERE resultado = 'pendiente' AND estado = 'apostado'
    `).get();
    res.json({ ...stats, roi_porcentaje: parseFloat(roi), pendientes: pendientes.count });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === P&L DETALLADO ===
app.get('/api/pnl/detalle', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT * FROM surebets
      WHERE estado IN ('ganada', 'perdida', 'cancelada', 'apostado')
      ORDER BY timestamp DESC LIMIT 100
    `).all();
    res.json(rows);
  } catch (e) {
    res.status(500).json([]);
  }
});

// === TEAM NAME CACHE (auto-learning) ===
app.get('/api/team-mappings', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT t1.normalized_key, t1.original_name, t1.casa, t1.count
      FROM team_name_cache t1
      INNER JOIN (
        SELECT normalized_key, original_name, MAX(count) as max_count
        FROM team_name_cache
        GROUP BY normalized_key, original_name
      ) t2 ON t1.normalized_key = t2.normalized_key AND t1.original_name = t2.original_name AND t1.count = t2.max_count
      ORDER BY t1.normalized_key
    `).all();
    res.json(rows);
  } catch (e) {
    res.status(500).json([]);
  }
});

app.post('/api/team-mappings/observe', (req, res) => {
  try {
    const { normalizedKey, originalName, casa } = req.body;
    if (!normalizedKey || !originalName || !casa) {
      return res.status(400).json({ error: 'missing fields' });
    }
    const stmt = db.prepare(`
      INSERT INTO team_name_cache (normalized_key, original_name, casa, count, last_seen)
      VALUES (?, ?, ?, 1, CURRENT_TIMESTAMP)
      ON CONFLICT(normalized_key, original_name, casa) DO UPDATE SET
        count = count + 1,
        last_seen = CURRENT_TIMESTAMP
    `);
    stmt.run(normalizedKey, originalName, casa);
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Cleanup: eliminar variantes viejas (ruido)
app.post('/api/team-mappings/cleanup', (req, res) => {
  try {
    const deletedUmbral7 = db.prepare(
      `DELETE FROM team_name_cache WHERE count < 3 AND last_seen < datetime('now', '-7 days')`
    ).run();
    const deletedUmbral30 = db.prepare(
      `DELETE FROM team_name_cache WHERE last_seen < datetime('now', '-30 days')`
    ).run();
    const total = deletedUmbral7.changes + deletedUmbral30.changes;
    console.log(`Team-cache cleanup: ${total} entradas eliminadas (${deletedUmbral7.changes} low-count, ${deletedUmbral30.changes} expiradas)`);
    res.json({ status: 'ok', deleted: total });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Cleanup automático cada hora
setInterval(() => {
  const r1 = db.prepare(
    `DELETE FROM team_name_cache WHERE count < 3 AND last_seen < datetime('now', '-7 days')`
  ).run();
  const r2 = db.prepare(
    `DELETE FROM team_name_cache WHERE last_seen < datetime('now', '-30 days')`
  ).run();
  if (r1.changes + r2.changes > 0) {
    console.log(`[TTL] Team-cache cleanup: ${r1.changes + r2.changes} eliminadas`);
  }
  const r3 = db.prepare(
    `DELETE FROM raw_odds WHERE fecha < datetime('now', '-6 hours')`
  ).run();
  const r4 = db.prepare(
    `DELETE FROM surebets WHERE timestamp < datetime('now', '-6 hours') AND estado = 'activo'`
  ).run();
  if (r3.changes + r4.changes > 0) {
    console.log(`[TTL] Cleanup: ${r3.changes} stale odds, ${r4.changes} stale surebets`);
  }
}, 3600000);

// === ADMIN: LIMPIAR BD ===
app.post('/api/admin/clear-db', (req, res) => {
  try {
    db.exec('DELETE FROM raw_odds; DELETE FROM surebets; DELETE FROM team_name_cache;');
    console.log('BD limpiada');
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === ADMIN: TRIGGER CICLO (llama a la API de control del scraper) ===
app.post('/api/admin/trigger-cycle', (req, res) => {
  const http = require('http');
  const hosts = ['scraper', 'localhost'];
  const tryHost = (idx) => {
    if (idx >= hosts.length) {
      return res.status(502).json({ status: 'error', message: 'No se pudo contactar al scraper' });
    }
    const opts = { hostname: hosts[idx], port: 5858, path: '/trigger-cycle', method: 'POST' };
    const req2 = http.request(opts, (resp) => {
      let body = '';
      resp.on('data', chunk => body += chunk);
      resp.on('end', () => {
        try { res.json(JSON.parse(body)); } catch(e) { res.json({ status: 'ok' }); }
      });
    });
    req2.on('error', () => tryHost(idx + 1));
    req2.setTimeout(5000, () => { req2.destroy(); tryHost(idx + 1); });
    req2.end();
  };
  tryHost(0);
});

// === MARKET MAPPING (from central market_mapping.py → all_markets.json) ===
app.get('/api/market-mapping', (req, res) => {
  try {
    const p = path.join(__dirname, 'data', 'all_markets.json');
    if (!fs.existsSync(p)) return res.json({ canonical: [], casa_aliases: {} });
    const data = JSON.parse(fs.readFileSync(p, 'utf-8'));
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

const PORT = process.env.PORT || 3000;

// === PREDICTOR POISSON ===
const { runPrediction, searchTeams, apiStats } = require('./predictor');

// BullMQ queue for heavy prediction jobs (falls back to inline if Redis unavailable)
const { createQueue, createWorker, addJob } = require('./jobs');
const predictionQueue = createQueue('predictions');

if (predictionQueue) {
  createWorker('predictions', async (job) => {
    const { team1, team2 } = job.data;
    const result = await runPrediction(team1, team2);
    return result;
  });
  console.log('[JOBS] Cola de predicciones activa (BullMQ + Redis)');
} else {
  console.log('[JOBS] Cola de predicciones desactivada (sin Redis)');
}

app.get('/api/predict/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 2) return res.json([]);
    const teams = await searchTeams(q);
    res.json(teams);
  } catch (e) {
    res.status(500).json([]);
  }
});

app.get('/api/predict/stats', (req, res) => {
  res.json(apiStats);
});

app.get('/api/predict/match', async (req, res) => {
  try {
    const team1 = parseInt(req.query.team1);
    const team2 = parseInt(req.query.team2);
    if (!team1 || !team2) return res.status(400).json({ error: 'team1 y team2 requeridos' });

    const prediction = await runPrediction(team1, team2);
    res.json(prediction);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/predict/job/:id', async (req, res) => {
  try {
    if (!predictionQueue) return res.status(400).json({ error: 'Colas desactivadas' });
    const job = await predictionQueue.getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job no encontrado' });
    res.json({ id: job.id, state: await job.getState(), result: job.returnvalue });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/predict/match-odds', (req, res) => {
  try {
    const team1 = (req.query.team1 || '').trim();
    const team2 = (req.query.team2 || '').trim();
    if (!team1 || !team2) return res.status(400).json({ error: 'team1 y team2 names requeridos' });

    const cycleId = findBestCycleForTeams(team1, team2);
    const casas = ['Betano', 'Apuesta Total'];

    const rows = db.prepare(`
      SELECT evento, casa, mercado, seleccion, cuota, liga, fecha
      FROM raw_odds
      WHERE cycle_id = ?
        AND casa IN ('Betano', 'Apuesta Total')
        AND seleccion IS NOT NULL AND cuota IS NOT NULL
      ORDER BY casa, mercado, cuota DESC
    `).all(cycleId);

    const filtered = rows.filter(r => {
      const ev = r.evento.toLowerCase();
      return ev.includes(team1.toLowerCase()) && ev.includes(team2.toLowerCase());
    });

    const grouped = {};
    for (const r of filtered) {
      const key = `${r.casa}|${r.mercado}`;
      if (!grouped[key]) grouped[key] = { casa: r.casa, mercado: r.mercado, selections: [] };
      grouped[key].selections.push({ seleccion: r.seleccion, cuota: r.cuota });
    }

    const result = Object.values(grouped).reduce((acc, g) => {
      if (!acc[g.casa]) acc[g.casa] = [];
      acc[g.casa].push({ mercado: g.mercado, selections: g.selections });
      return acc;
    }, {});

    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// LAST ROUTE TEST
app.get('/api/last-test', (req, res) => {
  console.log('[DEBUG] /api/last-test hit');
  res.json({ ok: true, message: 'last route works' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend SQLite corriendo en http://localhost:${PORT}`);
  console.log(`Server listening on port ${PORT}`);
}).on('error', (err) => {
  console.error('Server listen error:', err);
});

console.log('[STARTUP] server.listen called, waiting for callback...');
