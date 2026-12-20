const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'data', 'odds.db');
const db = new Database(dbPath);

const info = db.prepare(`
  DELETE FROM surebets 
  WHERE mercado = '1X2' 
     OR casa_c IS NOT NULL 
     OR lower(mercado) LIKE '%1x2%' 
     OR lower(mercado) LIKE '%resultado%'
     OR lower(mercado) LIKE '%ganador del partido%'
`).run();

console.log(`[PURGE] Registros 1X2 eliminados de surebets: ${info.changes}`);

const count = db.prepare('SELECT count(*) as total FROM surebets').get();
console.log(`[PURGE] Total surebets 2-Vías restantes en BD: ${count.total}`);
