import { Redirect, Tabs } from 'expo-router';
import { useAppContext } from '../../src/components/query-provider';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/theme';
import { useI18n } from '../../src/i18n/i18n';
import { useWindowDimensions } from 'react-native';
import { OfflineBanner } from '../../src/components/ui';
import { flushOutbox } from '../../src/sync/sync-engine';
const names = {
  index: 'home',
  recurring: 'repeat',
  calendar: 'calendar',
  insights: 'stats-chart',
  more: 'menu',
} as const;
export default function TabLayout() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { authenticated, authReady, online } = useAppContext();
  if (!authReady) return null;
  if (!authenticated) return <Redirect href="/(auth)/sign-in" />;
  const { t } = useI18n();
  return (
    <>
      <OfflineBanner offline={!online} pending={0} onRetry={() => void flushOutbox('current')} />
      <Tabs
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarPosition: width >= 768 ? 'left' : 'bottom',
          tabBarActiveTintColor: colors.accentText,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: {
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
            minHeight: 60,
            ...(width >= 768 ? { width: 96 } : {}),
          },
          tabBarIcon: ({ color, size }) => (
            <Ionicons
              name={names[route.name as keyof typeof names] ?? 'ellipse'}
              color={String(color ?? colors.muted)}
              size={size}
            />
          ),
          tabBarLabel: t(
            route.name === 'index'
              ? 'home'
              : (route.name as 'recurring' | 'calendar' | 'insights' | 'more'),
          ),
        })}
      >
        <Tabs.Screen name="index" options={{ title: t('home') }} />
        <Tabs.Screen name="recurring" options={{ title: t('recurring') }} />
        <Tabs.Screen name="calendar" options={{ title: t('calendar') }} />
        <Tabs.Screen name="insights" options={{ title: t('insights') }} />
        <Tabs.Screen name="more" options={{ title: t('more') }} />
      </Tabs>
    </>
  );
}
