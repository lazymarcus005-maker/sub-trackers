import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { secureAuth } from '../storage/secure-auth';
import { wipeLocalData } from '../storage/sqlite';

jest.mock('expo-sqlite', () => ({ openDatabaseAsync: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

describe('private mobile storage', () => {
  it('stores the refresh token in SecureStore under its dedicated key', async () => {
    await secureAuth.set('refresh-token-example');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'subtrackers.refresh',
      'refresh-token-example',
    );
  });

  it('clears cached data, queued writes and notification records transactionally', async () => {
    const execAsync = jest.fn();
    const withTransactionAsync = jest.fn(async (operation: () => Promise<void>) => operation());
    (SQLite.openDatabaseAsync as jest.Mock).mockResolvedValue({ execAsync, withTransactionAsync });

    await wipeLocalData();

    expect(withTransactionAsync).toHaveBeenCalledTimes(1);
    expect(execAsync).toHaveBeenCalledWith(
      'DELETE FROM cached_entities; DELETE FROM mutation_outbox; DELETE FROM scheduled_notifications; DELETE FROM sync_meta;',
    );
  });
});
