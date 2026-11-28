import NetInfo from '@react-native-community/netinfo';
import { api } from '../api/client';
import { getLocalDb } from '../storage/sqlite';
import { pendingMutations } from '../storage/outbox';
import { flushOutbox } from '../sync/sync-engine';

jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { fetch: jest.fn() },
}));
jest.mock('../api/client', () => ({ api: jest.fn() }));
jest.mock('../storage/sqlite', () => ({ getLocalDb: jest.fn() }));
jest.mock('../storage/outbox', () => ({ pendingMutations: jest.fn() }));
jest.mock('../sync/conflict', () => ({ resolveConflict: jest.fn() }));

const mutation = {
  mutationId: 'mutation-1',
  workspaceId: 'workspace-1',
  route: '/api/v1/occurrences/occ-1/payments',
  method: 'POST',
  payload: { amountMinor: '72000' },
  idempotencyKey: 'idempotency-1',
  baseVersion: 4,
  status: 'pending',
  attempts: 0,
};

describe('offline outbox sync', () => {
  const runAsync = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (getLocalDb as jest.Mock).mockResolvedValue({ runAsync });
    (pendingMutations as jest.Mock).mockResolvedValue([mutation]);
  });

  it('does not touch the outbox while offline', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: false });

    await flushOutbox('workspace-1');

    expect(pendingMutations).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });

  it('flushes sequentially and preserves payment idempotency keys', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: true });
    (api as jest.Mock).mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: true });

    await flushOutbox('workspace-1');

    expect(api).toHaveBeenNthCalledWith(1, mutation.route, {
      method: 'POST',
      idempotencyKey: 'idempotency-1',
      body: mutation.payload,
    });
    expect(runAsync).toHaveBeenCalledWith('DELETE FROM mutation_outbox WHERE mutation_id=?', [
      'mutation-1',
    ]);
    expect(api).toHaveBeenNthCalledWith(2, '/api/v1/sync/pull');
  });

  it('marks version conflicts and stops before later queued writes', async () => {
    (NetInfo.fetch as jest.Mock).mockResolvedValue({ isConnected: true });
    const conflict = Object.assign(new Error('Version conflict'), {
      status: 409,
      code: 'VERSION_CONFLICT',
      details: { serverVersion: 5 },
    });
    (api as jest.Mock).mockRejectedValueOnce(conflict).mockResolvedValueOnce({ ok: true });

    await flushOutbox('workspace-1');

    expect(runAsync).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE mutation_outbox SET status=?'),
      ['conflict', 'Version conflict', JSON.stringify({ serverVersion: 5 }), 'mutation-1'],
    );
    expect(api).toHaveBeenCalledTimes(2);
    expect(api).toHaveBeenLastCalledWith('/api/v1/sync/pull');
  });
});
