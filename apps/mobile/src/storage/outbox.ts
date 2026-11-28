import * as Crypto from 'expo-crypto';
import { getLocalDb } from './sqlite';
export interface OutboxMutation {
  mutationId: string;
  workspaceId: string;
  route: string;
  method: string;
  payload: unknown;
  idempotencyKey: string;
  baseVersion: number | null;
  status: string;
  attempts: number;
}
export async function enqueueMutation(
  input: Omit<OutboxMutation, 'mutationId' | 'idempotencyKey' | 'status' | 'attempts'>,
) {
  const db = await getLocalDb();
  const mutationId = Crypto.randomUUID();
  const idempotencyKey = Crypto.randomUUID();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT INTO mutation_outbox(mutation_id,workspace_id,route,method,payload,idempotency_key,base_version,status,attempts,created_at) VALUES(?,?,?,?,?,?,?,'pending',0,?)",
      [
        mutationId,
        input.workspaceId,
        input.route,
        input.method,
        JSON.stringify(input.payload),
        idempotencyKey,
        input.baseVersion,
        new Date().toISOString(),
      ],
    );
  });
  return { mutationId, idempotencyKey };
}
export async function pendingMutations(workspaceId: string): Promise<OutboxMutation[]> {
  const db = await getLocalDb();
  return db.getAllAsync<OutboxMutation>(
    "SELECT mutation_id AS mutationId,workspace_id AS workspaceId,route,method,payload,idempotency_key AS idempotencyKey,base_version AS baseVersion,status,attempts FROM mutation_outbox WHERE workspace_id=? AND status IN ('pending','error') ORDER BY created_at ASC",
    [workspaceId],
  );
}
