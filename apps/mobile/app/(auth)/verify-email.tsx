import { AppText } from '../../src/components/ui';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
import { useI18n } from '../../src/i18n/i18n';
export default function VerifyEmail() {
  const { t } = useI18n();
  const params = useLocalSearchParams<{ email?: string; token?: string }>();
  const [token, setToken] = useState(params.token ?? '');
  const [message, setMessage] = useState(t('Check your email for a verification link.'));
  return (
    <Page title="Verify email">
      <Card>
        <AppText>{message}</AppText>
        <Field
          label="Verification token"
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
        />
        <Button title={t('I verified')} onPress={() => void verify()} />
        <Button
          title={t('Resend email')}
          variant="secondary"
          onPress={() =>
            void api('/api/v1/auth/resend-verify', {
              method: 'POST',
              body: JSON.stringify({ email: params.email ?? '' }),
            })
              .then(() => setMessage(t('A new verification email was requested.')))
              .catch(() => setMessage(t('Could not request a verification email. Try again.')))
          }
        />
      </Card>
    </Page>
  );
  async function verify() {
    try {
      await api('/api/v1/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
      setMessage(t('Email verified. Sign in to continue.'));
      router.replace('/(auth)/sign-in');
    } catch {
      setMessage(t('Verification failed. Check the link and try again.'));
    }
  }
}
