import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildApp } from './app.js';
import { pool } from './db.js';

const path = resolve('openapi/openapi.json');
const app = await buildApp();
try {
  await app.ready();
  const current = app.swagger() as Record<string, unknown>;
  const snapshot = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  if (snapshot.openapi !== '3.1.0' || current.openapi !== '3.1.0')
    throw new Error('OpenAPI snapshot must declare version 3.1.0');
  if (JSON.stringify(snapshot) !== JSON.stringify(current))
    throw new Error(
      'OpenAPI snapshot is out of sync; run npm run openapi:generate --workspace=@subtrackers/api',
    );
  const paths = snapshot.paths as Record<string, unknown>;
  if (
    !paths ||
    !Object.keys(paths).includes('/health') ||
    !Object.keys(paths).includes('/api/v1/auth/login')
  )
    throw new Error('OpenAPI paths are incomplete');
  console.log(`OpenAPI 3.1 snapshot is synchronized (${Object.keys(paths).length} paths).`);
} finally {
  await app.close();
  await pool.end();
}
