import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { flushOutbox } from '../sync/sync-engine';
import { OfflineBanner } from './ui';

export function AuthenticatedShell({
  children,
  online,
  authenticated,
}: PropsWithChildren<{ online: boolean; authenticated: boolean }>) {
  return (
    <View style={{ flex: 1 }}>
      {authenticated ? (
        <OfflineBanner offline={!online} pending={0} onRetry={() => void flushOutbox('current')} />
      ) : null}
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}
