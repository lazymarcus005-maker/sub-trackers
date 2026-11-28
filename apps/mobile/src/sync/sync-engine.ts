import NetInfo from '@react-native-community/netinfo';
import { api } from '../api/client';
import { getLocalDb } from '../storage/sqlite';
import { pendingMutations } from '../storage/outbox';
import { resolveConflict as resolveOutboxConflict } from './conflict';
let flushInFlight: Promise<void> | null = null;
export async function flushOutbox(workspaceId: string) {
  if (flushInFlight) return flushInFlight;
  flushInFlight = (async () => {
    const state = await NetInfo.fetch();
    if (!state.isConnected) return;
    const db = await getLocalDb();
    for (const mutation of await pendingMutations(workspaceId)) {
      try {
        await api(mutation.route, {
          method: mutation.method,
          idempotencyKey: mutation.idempotencyKey,
          body: mutation.payload as string,
        });
        await db.runAsync('DELETE FROM mutation_outbox WHERE mutation_id=?', [mutation.mutationId]);
      } catch (error) {
        const e = error as { status?: number; code?: string; details?: unknown; message?: string };
        const conflict = e.status === 409 && e.code === 'VERSION_CONFLICT';
        await db.runAsync(
          'UPDATE mutation_outbox SET status=?,attempts=attempts+1,last_error=?,conflict_server_json=? WHERE mutation_id=?',
          [
            conflict ? 'conflict' : 'error',
            e.message ?? 'Sync failed',
            conflict ? JSON.stringify(e.details ?? {}) : null,
            mutation.mutationId,
          ],
        );
        if (conflict) break;
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(30000, 1000 * 2 ** mutation.attempts)),
        );
      }
    }
    try {
      await api('/api/v1/sync/pull');
    } catch {
      /* Keep local cache available; sync retries on reconnect. */
    }
  })();
  try {
    await flushInFlight;
  } finally {
    flushInFlight = null;
  }
}
export function subscribeToConnectivity(workspaceId: string, onStatus: (online: boolean) => void) {
  return NetInfo.addEventListener((state) => {
    const online = Boolean(state.isConnected);
    onStatus(online);
    if (online) void flushOutbox(workspaceId);
  });
}
export const resolveConflict = resolveOutboxConflict;
