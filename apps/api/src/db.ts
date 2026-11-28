import pg from 'pg';
import type { PoolClient, QueryResult, QueryResultRow } from 'pg';

const { Pool } = pg;
pg.types.setTypeParser(1082, (value) => value);
export const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    'postgres://subtrackers_app:subtrackers_runtime_local_only@127.0.0.1:55432/subtrackers',
  max: Number(process.env.PG_POOL_MAX ?? 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});
export type AuthContext = { userId: string; workspaceId: string; email: string; familyId?: string };
export async function withWorkspaceTransaction<T>(
  workspaceId: string,
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.workspace_id', $1, true)", [workspaceId]);
    const owner = await client.query('SELECT owner_user_id FROM workspaces WHERE id=$1', [
      workspaceId,
    ]);
    if (owner.rows[0]?.owner_user_id)
      await client.query("SELECT set_config('app.user_id', $1, true)", [
        owner.rows[0].owner_user_id,
      ]);
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export async function withTransaction<T>(callback: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values: readonly unknown[] = [],
): Promise<QueryResult<T>> {
  return pool.query<T>(text, [...values]);
}
