import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { restoreSession } from '../api/client';
import { flushOutbox } from '../sync/sync-engine';
import { SyncConflictWatcher } from './sync-conflict-watcher';
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
});
type AppContextValue = {
  online: boolean;
  setOnline: (value: boolean) => void;
  authenticated: boolean;
  setAuthenticated: (value: boolean) => void;
  authReady: boolean;
};
const AppContext = createContext<AppContextValue>({
  online: true,
  setOnline: () => {},
  authenticated: false,
  setAuthenticated: () => {},
  authReady: false,
});
export const useAppContext = () => useContext(AppContext);
export function Providers({ children }: PropsWithChildren) {
  const [online, setOnline] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    void restoreSession()
      .then(setAuthenticated)
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthReady(true));
  }, []);
  useEffect(
    () =>
      NetInfo.addEventListener((state) => {
        const connected = Boolean(state.isConnected);
        setOnline(connected);
        if (connected && authenticated) void flushOutbox('current');
      }),
    [authenticated],
  );
  const value = useMemo(
    () => ({ online, setOnline, authenticated, setAuthenticated, authReady }),
    [online, authenticated, authReady],
  );
  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider value={value}>
        {children}
        <SyncConflictWatcher />
      </AppContext.Provider>
    </QueryClientProvider>
  );
}
