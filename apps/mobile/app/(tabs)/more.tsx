import { AppText } from '../../src/components/ui';
import { router } from 'expo-router';
import { Page, Card, Button, Label } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/i18n';
import { signOut } from '../../src/api/client';
import { useAppContext, queryClient } from '../../src/components/query-provider';
import { wipeLocalData } from '../../src/storage/sqlite';
import { cancelAllReminders } from '../../src/notifications/scheduler';
const settings: readonly (readonly [string, string])[] = [
  ['categories', 'Categories'],
  ['payment-methods', 'Payment methods'],
  ['notifications', 'Notifications'],
  ['preferences', 'Preferences'],
  ['export', 'Export data'],
  ['privacy-account', 'Privacy & account'],
];
export default function More() {
  const { t } = useI18n();
  const { setAuthenticated } = useAppContext();
  return (
    <Page title={t('more')}>
      <Card>
        <Label>SubTrackers</Label>
        <AppText>Personal recurring expenses · Offline-ready</AppText>
      </Card>
      {settings.map(([route, title]) => (
        <Button
          key={route}
          title={title}
          variant="secondary"
          onPress={() => router.push(`/settings/${route}`)}
        />
      ))}
      <Button title="Transactions" variant="secondary" onPress={() => router.push('/payments')} />
      <Button title="Sign out" variant="danger" onPress={() => void logout()} />
    </Page>
  );
  async function logout() {
    try {
      await signOut();
    } finally {
      await cancelAllReminders();
      await wipeLocalData();
      queryClient.clear();
      setAuthenticated(false);
      router.replace('/(auth)/sign-in');
    }
  }
}
