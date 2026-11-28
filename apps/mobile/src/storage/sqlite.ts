import * as SQLite from 'expo-sqlite';
let database: Promise<SQLite.SQLiteDatabase> | null = null;
export function getLocalDb() {
  database ??= (async () => {
    const db = await SQLite.openDatabaseAsync('subtrackers.db');
    await db.execAsync(
      "PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS cached_entities (workspace_id TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, version INTEGER, payload TEXT NOT NULL, sync_status TEXT NOT NULL DEFAULT 'synced', updated_at TEXT NOT NULL, PRIMARY KEY(workspace_id, entity_type, entity_id)); CREATE TABLE IF NOT EXISTS mutation_outbox (mutation_id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, route TEXT NOT NULL, method TEXT NOT NULL, payload TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, base_version INTEGER, status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, conflict_server_json TEXT, created_at TEXT NOT NULL, next_retry_at TEXT); CREATE INDEX IF NOT EXISTS idx_outbox_pending ON mutation_outbox(status, created_at); CREATE TABLE IF NOT EXISTS scheduled_notifications (dedupe_key TEXT PRIMARY KEY, occurrence_id TEXT NOT NULL, definition_id TEXT NOT NULL, os_notification_id TEXT NOT NULL, fire_at_iso TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sync_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
    );
    return db;
  })();
  return database;
}
export async function cacheWrite(
  type: string,
  id: string,
  workspaceId: string,
  payload: unknown,
  version?: number,
) {
  const db = await getLocalDb();
  await db.runAsync(
    "INSERT INTO cached_entities(workspace_id,entity_type,entity_id,version,payload,sync_status,updated_at) VALUES(?,?,?,?,?,'synced',?) ON CONFLICT(workspace_id,entity_type,entity_id) DO UPDATE SET version=excluded.version,payload=excluded.payload,sync_status='synced',updated_at=excluded.updated_at",
    [workspaceId, type, id, version ?? null, JSON.stringify(payload), new Date().toISOString()],
  );
}
export async function cacheRead<T>(
  type: string,
  workspaceId: string,
  entityId?: string,
): Promise<T[]> {
  const db = await getLocalDb();
  const rows = entityId
    ? await db.getAllAsync<{ payload: string }>(
        'SELECT payload FROM cached_entities WHERE entity_type=? AND workspace_id=? AND entity_id=? ORDER BY updated_at DESC',
        [type, workspaceId, entityId],
      )
    : await db.getAllAsync<{ payload: string }>(
        'SELECT payload FROM cached_entities WHERE entity_type=? AND workspace_id=? ORDER BY updated_at DESC',
        [type, workspaceId],
      );
  return rows.map((r) => JSON.parse(r.payload) as T);
}
export async function getLocalPreference(key: string): Promise<string | null> {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM sync_meta WHERE key=?', [
    `preference:${key}`,
  ]);
  return row?.value ?? null;
}
export async function setLocalPreference(key: string, value: string): Promise<void> {
  const db = await getLocalDb();
  await db.runAsync(
    'INSERT INTO sync_meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    [`preference:${key}`, value],
  );
}
export async function wipeLocalData() {
  const db = await getLocalDb();
  await db.withTransactionAsync(async () => {
    await db.execAsync(
      'DELETE FROM cached_entities; DELETE FROM mutation_outbox; DELETE FROM scheduled_notifications; DELETE FROM sync_meta;',
    );
  });
}
