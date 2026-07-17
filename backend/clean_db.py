import sqlite3, os
db_path = '/app/data/odds.db'
conn = sqlite3.connect(db_path)
c = conn.cursor()
c.execute("DELETE FROM raw_odds")
c.execute("DELETE FROM surebets")
conn.commit()
print(f"DB limpiada: {c.execute('SELECT count(*) FROM raw_odds').fetchone()[0]} raw_odds, {c.execute('SELECT count(*) FROM surebets').fetchone()[0]} surebets")
conn.close()
