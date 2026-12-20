const db=require('better-sqlite3')('/app/data/odds.db');
const r=db.prepare("SELECT mercado, seleccion, COUNT(*) as cnt FROM raw_odds WHERE mercado LIKE '%1X2%' OR mercado LIKE '%1 x 2%' GROUP BY mercado, seleccion ORDER BY cnt DESC LIMIT 30").all();
r.forEach(x=>console.log(x.mercado+' -- '+x.seleccion+' -- '+x.cnt));
console.log('---');
const r2=db.prepare("SELECT DISTINCT mercado FROM raw_odds WHERE lower(mercado) LIKE '%1x2%' OR lower(mercado) LIKE '%1 x 2%' OR lower(mercado) LIKE '%match%' OR lower(mercado) LIKE '%resultado%' LIMIT 20").all();
r2.forEach(x=>console.log('mercado: '+x.mercado));
console.log('---');
const r3=db.prepare("SELECT DISTINCT seleccion FROM raw_odds WHERE lower(seleccion) LIKE '%local%' OR lower(seleccion) LIKE '%empate%' OR lower(seleccion) LIKE '%visitante%' OR seleccion LIKE '%1%' OR seleccion LIKE '%X%' OR seleccion LIKE '%2%' LIMIT 30").all();
r3.forEach(x=>console.log('seleccion: '+x.seleccion));
