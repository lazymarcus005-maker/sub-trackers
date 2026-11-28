import { buildApp } from './app.js';
import { pool } from './db.js';

const app = await buildApp({ logger: true });
const port = Number(process.env.API_PORT ?? 3000);
const host = process.env.API_HOST ?? '0.0.0.0';
try {
  await app.listen({ host, port });
} catch (error) {
  app.log.error(
    { err: { name: error instanceof Error ? error.name : 'Error' } },
    'server failed to start',
  );
  await pool.end();
  process.exitCode = 1;
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void app.close().finally(() => pool.end()));
}
