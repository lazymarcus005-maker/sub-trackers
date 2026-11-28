import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildApp } from './app.js';
import { pool } from './db.js';

const app = await buildApp();
try {
  await app.ready();
  const document = app.swagger();
  const path = resolve('openapi/openapi.json');
  await mkdir(resolve('openapi'), { recursive: true });
  await writeFile(path, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`Generated ${path}`);
} finally {
  await app.close();
  await pool.end();
}
