const db = require('better-sqlite3')('/app/data/odds.db');
db.exec('DELETE FROM raw_odds; DELETE FROM surebets');
console.log('DB limpiada');
const count = db.prepare("SELECT COUNT(*) as c FROM raw_odds").get();
console.log('raw_odds:', count.c);
const count2 = db.prepare("SELECT COUNT(*) as c FROM surebets").get();
console.log('surebets:', count2.c);
db.close();
