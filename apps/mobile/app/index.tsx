import { Redirect } from 'expo-router';
import { useAppContext } from '../src/components/query-provider';
export default function Index() {
  const { authenticated, authReady } = useAppContext();
  if (!authReady) return null;
  return <Redirect href={authenticated ? '/(tabs)/' : '/(auth)/sign-in'} />;
}
