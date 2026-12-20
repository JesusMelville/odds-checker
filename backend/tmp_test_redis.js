const Redis = require('ioredis');
const r = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: 6379, lazyConnect: true });
r.on('connect', async () => {
  try {
    const keys = await r.keys('scraper:metrics:*');
    console.log('KEYS:', JSON.stringify(keys));
    if (keys.length) {
      const d = await r.hgetall(keys[0]);
      console.log('DATA:', JSON.stringify(d));
    }
    process.exit(0);
  } catch (e) {
    console.log('ERR', e.message);
    process.exit(1);
  }
});
r.connect().catch(e => { console.log('CONN ERR', e.message); process.exit(1); });
