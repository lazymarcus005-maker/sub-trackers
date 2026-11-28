import 'dotenv/config';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import pg from 'pg';

const { Pool } = pg;
const migrationUrl = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
if (!migrationUrl) throw new Error('DATABASE_MIGRATION_URL or DATABASE_URL is required');
const pool = new Pool({ connectionString: migrationUrl, max: 1 });
const root = dirname(fileURLToPath(import.meta.url));
const migrationDirectory = resolve(root, '../migrations');
try {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [741205281]);
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
    );
    const migrations = (await readdir(migrationDirectory))
      .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
      .sort();
    for (const name of migrations) {
      const version = name.replace(/\.sql$/, '');
      const applied = await client.query('SELECT 1 FROM schema_migrations WHERE version = $1', [
        version,
      ]);
      if (applied.rowCount !== 0) continue;
      await client.query('BEGIN');
      try {
        await client.query(await readFile(resolve(migrationDirectory, name), 'utf8'));
        await client.query('INSERT INTO schema_migrations(version) VALUES ($1)', [version]);
        await client.query('COMMIT');
        console.log(`Applied ${version}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
    console.log('Migrations are up to date');
    await client.query('SELECT pg_advisory_unlock($1)', [741205281]);
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
