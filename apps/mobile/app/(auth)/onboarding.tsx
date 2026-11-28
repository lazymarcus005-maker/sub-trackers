import { router } from 'expo-router';
import { View } from 'react-native';
import { Page, Card, Label, Button } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/i18n';
import { useTheme } from '../../src/theme/theme';
import { api } from '../../src/api/client';
export default function Onboarding() {
  const { setLanguage } = useI18n();
  const { mode, setMode } = useTheme();
  return (
    <Page title="Preferences">
      <Card>
        <Label>Language · Reporting currency · Timezone</Label>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            title="ไทย · THB · Asia/Bangkok"
            variant="secondary"
            onPress={() => {
              setLanguage('th');
              void api('/api/v1/workspace/preferences', {
                method: 'PATCH',
                body: JSON.stringify({
                  language: 'th',
                  reportingCurrency: 'THB',
                  timezone: 'Asia/Bangkok',
                  onboardingCompleted: true,
                }),
              });
            }}
          />
          <Button
            title="English · USD · UTC"
            variant="secondary"
            onPress={() => {
              setLanguage('en');
              void api('/api/v1/workspace/preferences', {
                method: 'PATCH',
                body: JSON.stringify({
                  language: 'en',
                  reportingCurrency: 'USD',
                  timezone: 'UTC',
                  onboardingCompleted: true,
                }),
              });
            }}
          />
        </View>
        <Button
          title={`Theme: ${mode}`}
          variant="secondary"
          onPress={() =>
            setMode(mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system')
          }
        />
        <Button title="Continue" onPress={() => router.replace('/(tabs)/')} />
      </Card>
    </Page>
  );
}
