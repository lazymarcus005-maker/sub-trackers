import { useEffect, useState } from 'react';
import { ConflictResolutionModal } from './conflict-dialog';
import { readNextConflict, resolveConflict, type ConflictRow } from '../sync/conflict';
export function SyncConflictWatcher() {
  const [conflict, setConflict] = useState<ConflictRow | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () =>
      void readNextConflict()
        .then((row) => {
          if (alive) setConflict(row);
        })
        .catch(() => undefined);
    check();
    const timer = setInterval(check, 2000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  const details = JSON.parse(conflict?.conflict_server_json ?? '{}') as { serverRecord?: unknown };
  return (
    <ConflictResolutionModal
      visible={Boolean(conflict)}
      localValue={conflict?.payload ?? ''}
      serverValue={JSON.stringify(details.serverRecord ?? 'Unavailable')}
      onReview={() => setConflict(null)}
      onResolve={(choice) => {
        if (!conflict) return;
        void resolveConflict(conflict.mutation_id, choice).then(() => setConflict(null));
      }}
    />
  );
}
