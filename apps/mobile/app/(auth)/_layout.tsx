import { Stack, Redirect, usePathname } from 'expo-router';
import { useAppContext } from '../../src/components/query-provider';
export default function AuthLayout() {
  const { authenticated, authReady } = useAppContext();
  const pathname = usePathname();
  if (!authReady) return null;
  if (authenticated && !pathname.endsWith('/onboarding')) return <Redirect href="/(tabs)/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
