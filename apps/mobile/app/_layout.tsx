import { Redirect, Stack, usePathname, useSegments } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { openNotificationUrl } from '../src/notifications/scheduler';
import { useAppContext } from '../src/components/query-provider';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, useTheme } from '../src/theme/theme';
import { I18nProvider } from '../src/i18n/i18n';
import { Providers } from '../src/components/query-provider';
import { AuthenticatedShell } from '../src/components/authenticated-shell';
function RootStack() {
  const { colors, resolvedScheme } = useTheme();
  const { authenticated, authReady, online } = useAppContext();
  const segments = useSegments();
  const pathname = usePathname();
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      const url = data?.url;
      if (typeof url === 'string') openNotificationUrl(url);
    });
    return () => subscription.remove();
  }, []);
  if (!authReady) return null;
  if (!authenticated && segments[0] !== '(auth)' && segments[0] !== 'index')
    return <Redirect href="/(auth)/sign-in" />;
  if (authenticated && segments[0] === '(auth)' && !pathname.endsWith('/onboarding'))
    return <Redirect href="/(tabs)/" />;
  return (
    <AuthenticatedShell online={online} authenticated={authenticated}>
      <StatusBar style={resolvedScheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="recurring/new"
          options={{ title: 'Add recurring', presentation: 'modal' }}
        />
        <Stack.Screen name="recurring/[id]" options={{ title: 'Recurring detail' }} />
        <Stack.Screen
          name="recurring/[id]/edit"
          options={{ title: 'Edit recurring', presentation: 'modal' }}
        />
        <Stack.Screen
          name="payments/record"
          options={{ title: 'Record payment', presentation: 'modal' }}
        />
        <Stack.Screen name="payments/index" options={{ title: 'Transactions' }} />
        <Stack.Screen name="settings/categories" options={{ title: 'Categories' }} />
        <Stack.Screen name="settings/payment-methods" options={{ title: 'Payment methods' }} />
        <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="settings/preferences" options={{ title: 'Preferences' }} />
        <Stack.Screen name="settings/export" options={{ title: 'Export data' }} />
        <Stack.Screen name="settings/privacy-account" options={{ title: 'Privacy & account' }} />
      </Stack>
    </AuthenticatedShell>
  );
}
export default function Layout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <I18nProvider>
          <Providers>
            <RootStack />
          </Providers>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
