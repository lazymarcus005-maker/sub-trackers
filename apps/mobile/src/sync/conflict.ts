import * as Crypto from 'expo-crypto';
import { getLocalDb } from '../storage/sqlite';
export interface ConflictRow {
  mutation_id: string;
  workspace_id: string;
  route: string;
  payload: string;
  conflict_server_json: string | null;
}
export async function readNextConflict(): Promise<ConflictRow | null> {
  const db = await getLocalDb();
  return (
    (await db.getFirstAsync<ConflictRow>(
      "SELECT mutation_id,workspace_id,route,payload,conflict_server_json FROM mutation_outbox WHERE status='conflict' ORDER BY created_at LIMIT 1",
    )) ?? null
  );
}
export async function resolveConflict(mutationId: string, resolution: 'keep_mine' | 'use_server') {
  const db = await getLocalDb();
  const row = await db.getFirstAsync<ConflictRow>(
    'SELECT mutation_id,workspace_id,route,payload,conflict_server_json FROM mutation_outbox WHERE mutation_id=?',
    [mutationId],
  );
  if (!row) return;
  const conflict = JSON.parse(row.conflict_server_json ?? '{}') as {
    serverVersion?: number;
    serverRecord?: Record<string, unknown> | null;
  };
  if (resolution === 'use_server') {
    if (conflict.serverRecord) {
      const entityType = row.route.includes('/categories/')
        ? 'category'
        : row.route.includes('/payment-methods/')
          ? 'payment_method'
          : 'recurring';
      await db.runAsync(
        "INSERT INTO cached_entities(workspace_id,entity_type,entity_id,version,payload,sync_status,updated_at) VALUES(?,?,?,?,?,'synced',?) ON CONFLICT(workspace_id,entity_type,entity_id) DO UPDATE SET version=excluded.version,payload=excluded.payload,sync_status='synced',updated_at=excluded.updated_at",
        [
          row.workspace_id,
          entityType,
          String(conflict.serverRecord.id ?? row.route.split('/').at(-1)),
          conflict.serverVersion ?? null,
          JSON.stringify(conflict.serverRecord),
          new Date().toISOString(),
        ],
      );
    }
    await db.runAsync('DELETE FROM mutation_outbox WHERE mutation_id=?', [mutationId]);
    return;
  }
  const payload = JSON.parse(row.payload) as Record<string, unknown>;
  if (conflict.serverVersion !== undefined) payload.version = conflict.serverVersion;
  await db.runAsync(
    "UPDATE mutation_outbox SET status='pending',base_version=?,idempotency_key=?,payload=?,attempts=0,conflict_server_json=NULL WHERE mutation_id=?",
    [conflict.serverVersion ?? null, Crypto.randomUUID(), JSON.stringify(payload), mutationId],
  );
}
