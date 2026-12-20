const Database = require('better-sqlite3');
const db = new Database('/app/data/odds.db', { readonly: true });
const r = db.prepare(`
  SELECT casa, mercado, COUNT(*) AS n, MIN(cuota) AS mn, MAX(cuota) AS mx
  FROM raw_odds WHERE casa IN ('RushBet') AND cycle_id=62
  GROUP BY mercado ORDER BY n DESC LIMIT 25
`).all();
r.forEach(x => console.log(x.casa, '|', x.mercado, '| n:'+x.n, 'min:'+x.mn, 'max:'+x.mx));
const evs = db.prepare(`
  SELECT DISTINCT evento FROM raw_odds WHERE casa='OlimpoBet' AND cycle_id=62 AND mercado LIKE '%(%'
  LIMIT 8
`).all();
console.log('--- EVENTOS con paren (OlimpoBet) ---');
evs.forEach(e => console.log(e.evento));
