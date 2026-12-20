require('dotenv').config();

let Queue, Worker, redisOptions;

try {
  ({ Queue, Worker } = require('bullmq'));
  redisOptions = {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
  };
} catch (e) {
  Queue = null;
  Worker = null;
  console.log('[JOBS] bullmq no disponible, usando ejecucion inline');
}

function buildConnection() {
  if (!Queue) return null;
  return {
    connection: redisOptions,
    defaultJobOptions: { removeOnComplete: true, removeOnFail: false },
  };
}

function createQueue(name) {
  if (!Queue) return null;
  return new Queue(name, buildConnection());
}

function createWorker(name, processor) {
  if (!Worker) return null;
  const worker = new Worker(name, processor, {
    connection: redisOptions,
    concurrency: 2,
  });
  worker.on('failed', (job, err) => {
    console.error(`[JOBS] ${name} job ${job.id} failed:`, err.message);
  });
  return worker;
}

async function addJob(queue, data, opts) {
  if (!queue) {
    throw new Error('Redis/BullMQ no disponible - cola no creada');
  }
  return queue.add('job', data, opts);
}

module.exports = { createQueue, createWorker, addJob };
