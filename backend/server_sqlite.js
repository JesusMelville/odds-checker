const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const dbPath = path.join(__dirname, 'data', 'odds.db');
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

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
    suma_inversas REAL,
    roi_porcentaje REAL,
    stake_a REAL,
    stake_b REAL,
    alertas TEXT,
    estado TEXT DEFAULT 'activo',
    es_pre_live INTEGER DEFAULT 1,
    apostado_en DATETIME,
    resultado TEXT DEFAULT 'pendiente',
    ganancia REAL,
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
`);

console.log('SQLite: Conectada OK');

// Migrate: add resultado/ganancia columns if missing
try { db.prepare("ALTER TABLE surebets ADD COLUMN resultado TEXT DEFAULT 'pendiente'").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN ganancia REAL").run(); } catch (e) {}
try { db.prepare("ALTER TABLE raw_odds ADD COLUMN es_pre_live INTEGER DEFAULT 1").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN es_pre_live INTEGER DEFAULT 1").run(); } catch (e) {}
try { db.prepare("ALTER TABLE raw_odds ADD COLUMN cycle_id INTEGER").run(); } catch (e) {}
try { db.prepare("ALTER TABLE surebets ADD COLUMN cycle_id INTEGER").run(); } catch (e) {}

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

io.on('connection', (socket) => {
  console.log('Dashboard vinculado:', socket.id);
  const surebets = db.prepare('SELECT * FROM surebets WHERE estado = ? ORDER BY timestamp DESC LIMIT 20').all('activo');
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

// Start new cycle — clean previous odds
app.post('/api/cycle/start', (req, res) => {
  try {
    // Close previous cycle
    if (currentCycleId) {
      const duracion = cycleStartTime ? (Date.now() - cycleStartTime) / 1000 : 0;
      db.prepare('UPDATE cycles SET finished_at = CURRENT_TIMESTAMP, duracion_seg = ? WHERE id = ?')
        .run(duracion, currentCycleId);
    }
    // Limpiar TODA la data vieja — solo quedan las odds del nuevo ciclo
    const deletedOdds = db.prepare('DELETE FROM raw_odds').run();
    const deletedSurebets = db.prepare('DELETE FROM surebets').run();
    if (deletedOdds.changes + deletedSurebets.changes > 0) {
      console.log(`[CYCLE] Limpiados ${deletedOdds.changes} odds y ${deletedSurebets.changes} surebets viejos`);
    }

    // Create new cycle
    const r = db.prepare('INSERT INTO cycles DEFAULT VALUES').run();
    currentCycleId = r.lastInsertRowid;
    cycleStartTime = Date.now();

    console.log(`[CYCLE] Nuevo ciclo #${currentCycleId} iniciado`);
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

// === VALIDATE ODDS INPUT ===
function validarOdd(d) {
  const errors = [];
  if (!d.evento || typeof d.evento !== 'string') errors.push('evento requerido');
  if (!d.casa || typeof d.casa !== 'string') errors.push('casa requerida');
  if (!d.seleccion || typeof d.seleccion !== 'string') errors.push('seleccion requerida');
  const cuota = parseFloat(d.cuota);
  if (isNaN(cuota) || cuota < 1.01 || cuota > 100) errors.push(`cuota invalida: ${d.cuota}`);
  if (d.mercado && typeof d.mercado !== 'string') errors.push('mercado invalido');
  const m = (d.mercado || '').toLowerCase();
  if (/\b1\s*x\s*2\b/.test(m)) errors.push('mercado 1X2 no permitido');
  if (/doble\s*oportunidad/.test(m)) errors.push('mercado Doble Oportunidad no permitido');
  return errors;
}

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
      data.evento, data.casa, data.mercado || '',
      data.seleccion || '', parsedCuota,
      data.tipo_mercado || '', data.liga || '', data.deporte || 'Futbol',
      data.es_pre_live != null ? (data.es_pre_live ? 1 : 0) : 1,
      cycleId
    );
    io.emit('new-opportunity', data);
    res.json({ status: 'ok' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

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
        stmt.run(
          d.evento, d.casa, d.mercado || '',
          d.seleccion || '', parseFloat(d.cuota) || 0,
          d.tipo_mercado || '', d.liga || '', d.deporte || 'Futbol',
          d.es_pre_live != null ? (d.es_pre_live ? 1 : 0) : 1,
          cycleId
        );
      }
    });
    upsertMany(validos);
    io.emit('batch-updated', { count: validos.length, cycle_id: cycleId });
    res.json({ status: 'ok', upserted: validos.length, rejected: rechazados.length, cycle_id: cycleId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// === OBTENER ODDS RECIENTES ===
// === ODDS AGRUPADAS (optimizado para frontend) ===
app.get('/api/odds/grouped', (req, res) => {
  try {
    const preLive = req.query.pre_live;
    const reqCycleId = req.query.cycle_id;
    const cycleId = reqCycleId ? parseInt(reqCycleId) : getCurrentCycleId();
    let where = ' WHERE cycle_id = ?';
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

app.get('/api/odds/processed', (req, res) => {
  try {
    const cycleId = req.query.cycle_id ? parseInt(req.query.cycle_id) : getCurrentCycleId();
    const rows = db.prepare(
      'SELECT evento, casa, mercado, seleccion, cuota, tipo_mercado, liga, deporte, es_pre_live FROM raw_odds WHERE cycle_id = ?'
    ).all(cycleId);
    const odds = rows.filter(r => r.cuota != null && r.seleccion).map(r => ({
      ...r, cuota: parseFloat(r.cuota) || 0
    }));
    const result = oddsProcessor.processAllOdds(odds);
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

    const cycleId = req.body.cycle_id ? parseInt(req.body.cycle_id) : getCurrentCycleId();
    const rows = db.prepare(
      'SELECT evento, casa, mercado, seleccion, cuota FROM raw_odds WHERE cycle_id = ?'
    ).all(cycleId);

    const t1 = team1.toLowerCase();
    const t2 = team2.toLowerCase();

    const matched = rows.filter(r => {
      if (r.cuota == null) return false;
      const ev = (r.evento || '').toLowerCase();
      return (ev.includes(t1) || ev.includes(t2));
    });

    const casasFinal = {};
    for (const r of matched) {
      if (!casasFinal[r.casa]) casasFinal[r.casa] = [];
      const mMap = new Map(casasFinal[r.casa].map(m => [m.mercado, m]));
      const mk = r.mercado || '';
      if (!mMap.has(mk)) mMap.set(mk, { mercado: mk, selections: [] });
      mMap.get(mk).selections.push({ seleccion: r.seleccion, cuota: parseFloat(r.cuota) || 0 });
      casasFinal[r.casa] = Array.from(mMap.values());
    }

    const keywordMap = {
      'goles': ['goles'],
      'corners': ['corners', 'esquinas', 'tiros de esquina'],
      'tarjetas': ['tarjetas', 'yellow', 'red'],
      'faltas': ['faltas', 'fouls'],
      'offsides': ['offsides', 'fueras'],
      'remates': ['remates', 'shots', 'tiros'],
      'remates_puerta': ['remates a puerta', 'shots on', 'remates puerta', 'tiros a puerta']
    };

    for (const bet of bets) {
      const keywords = keywordMap[bet.tipo] || [bet.tipo];
      const casaOdds = [];

      for (const [casa, mercados] of Object.entries(casasFinal)) {
        for (const m of mercados) {
          const mk = m.mercado.toLowerCase();
          if (!keywords.some(kw => mk.includes(kw))) continue;

          if (mk.includes('1er tiempo') || mk.includes('2do tiempo') || mk.includes('primer tiempo') || mk.includes('primer') || mk.includes('1°')) {
            continue;
          }

          for (const sel of m.selections) {
            const sl = sel.seleccion.toLowerCase();
            if (sl.includes('mas') || sl.includes('más') || sl.includes('over')) {
              if (sl.includes(bet.line)) {
                casaOdds.push({ casa, cuota: sel.cuota });
              }
            }
          }
        }
      }

      casaOdds.sort((a, b) => b.cuota - a.cuota);
      bet.bestOdds = casaOdds;

      if (casaOdds.length > 0) {
        const bestCuota = casaOdds[0].cuota;
        const probDecimal = bet.prob / 100;
        bet.ev = probDecimal * bestCuota - 1;
      } else {
        bet.ev = null;
      }
    }

    res.json(bets);
  } catch (e) {
    console.error('[MATCH BETS] Error:', e.message);
    res.status(500).json({ error: e.message });
  }
});

// === RECIBIR SUREBETS ===
app.post('/api/surebet-detected', (req, res) => {
  const sb = req.body;
  console.log('SUREBET RECIBIDO:', sb?.evento?.substring(0,30), sb?.casa_a, sb?.casa_b, sb?.roi_porcentaje+'%');
  try {
    // Normalize pair_key: sort casa order so A vs B = B vs A
    const [c1, s1, c2, s2] = [sb.casa_a || '', sb.seleccion_a || '', sb.casa_b || '', sb.seleccion_b || ''];
    const [normCasaA, normSelA, normCasaB, normSelB] = c1 <= c2 ? [c1, s1, c2, s2] : [c2, s2, c1, s1];
    const pairKey = `${sb.evento_key || ''}|${sb.mercado || ''}|${normCasaA}|${normSelA}|${normCasaB}|${normSelB}`;
    const stmt = db.prepare(`
      INSERT OR REPLACE INTO surebets
      (pair_key, evento, evento_key, mercado, casa_a, cuota_a, seleccion_a,
       casa_b, cuota_b, seleccion_b, suma_inversas, roi_porcentaje,
       stake_a, stake_b, alertas, estado, es_pre_live, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `);
    stmt.run(
      pairKey, sb.evento, sb.evento_key, sb.mercado,
      sb.casa_a, sb.cuota_a, sb.seleccion_a,
      sb.casa_b, sb.cuota_b, sb.seleccion_b,
      sb.suma_inversas, sb.roi_porcentaje,
      sb.stake_a || null, sb.stake_b || null,
      sb.alertas ? JSON.stringify(sb.alertas) : null,
      sb.roi_porcentaje >= -20.0 ? 'activo' : 'bajo-roi',
      sb.es_pre_live != null ? (sb.es_pre_live ? 1 : 0) : 1
    );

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
    let rows;
    if (preLive === '1') {
      rows = db.prepare(
        'SELECT * FROM surebets WHERE roi_porcentaje >= ? AND es_pre_live = 1 ORDER BY timestamp DESC LIMIT 20'
      ).all(minRoi);
    } else if (preLive === '0') {
      rows = db.prepare(
        'SELECT * FROM surebets WHERE roi_porcentaje >= ? AND es_pre_live = 0 ORDER BY timestamp DESC LIMIT 20'
      ).all(minRoi);
    } else {
      rows = db.prepare(
        'SELECT * FROM surebets WHERE roi_porcentaje >= ? ORDER BY timestamp DESC LIMIT 20'
      ).all(minRoi);
    }
    res.json(rows);
  } catch (e) {
    res.status(500).json([]);
  }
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
      INSERT INTO surebets (evento, mercado, casa_a, cuota_a, seleccion_a, casa_b, cuota_b, seleccion_b, stake_a, stake_b, estado, resultado, roi_porcentaje)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'apostado', 'pendiente', ?)
    `);
    const ca = parseFloat(req.body.cuotaA) || 0;
    const cb = parseFloat(req.body.cuotaB) || 0;
    const stakeA = parseFloat(req.body.stakeA) || 0;
    const stakeB = parseFloat(req.body.stakeB) || 0;
    const totalInv = stakeA + stakeB;
    const roi = totalInv > 0 ? Math.round(((Math.min(stakeA * ca, stakeB * cb) - totalInv) / totalInv) * 10000) / 100 : 0;
    const result = stmt.run(
      req.body.evento || 'Manual',
      req.body.mercado || '',
      req.body.casaA || '', ca, req.body.seleccionA || '',
      req.body.casaB || '', cb, req.body.seleccionB || '',
      stakeA, stakeB, roi
    );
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

app.get('/api/predict/match-odds', (req, res) => {
  try {
    const team1 = (req.query.team1 || '').trim();
    const team2 = (req.query.team2 || '').trim();
    if (!team1 || !team2) return res.status(400).json({ error: 'team1 y team2 names requeridos' });

    const cycleId = getCurrentCycleId();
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

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Backend SQLite corriendo en http://localhost:${PORT}`);
});
