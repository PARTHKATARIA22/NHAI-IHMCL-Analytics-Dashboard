import { createApp } from './app.js';
import { env } from './config/env.js';
import { closeMongo } from './db/mongo.js';
import { closePool } from './db/pool.js';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`Server listening on http://localhost:${env.port}`);
  if (!env.databaseUrl) {
    console.warn('Warning: DATABASE_URL is not set in server/.env. /api/health will report disconnected.');
  }
});

const shutdown = async (signal: string) => {
  console.log(`Received ${signal}, shutting down...`);
  server.close(async () => {
    await Promise.allSettled([closePool(), closeMongo()]);
    process.exit(0);
  });
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
