const Database = require('better-sqlite3');
const db = new Database('/app/data/odds.db');
db.prepare("DELETE FROM surebets").run();
console.log('Cleared surebets');
db.prepare("SELECT casa, COUNT(*) as c FROM raw_odds GROUP BY casa ORDER BY casa").all().forEach(r => console.log('  ' + r.casa + ': ' + r.c));
db.close();
