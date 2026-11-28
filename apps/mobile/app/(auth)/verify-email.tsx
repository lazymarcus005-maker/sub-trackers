import { AppText } from '../../src/components/ui';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
export default function VerifyEmail() {
  const params = useLocalSearchParams<{ email?: string; token?: string }>();
  const [token, setToken] = useState(params.token ?? '');
  const [message, setMessage] = useState('Check your email for a verification link.');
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
        <Button title="I verified" onPress={() => void verify()} />
        <Button
          title="Resend email"
          variant="secondary"
          onPress={() =>
            void api('/api/v1/auth/resend-verify', {
              method: 'POST',
              body: JSON.stringify({ email: params.email ?? '' }),
            })
              .then(() => setMessage('A new verification email was requested.'))
              .catch((e) => setMessage((e as Error).message))
          }
        />
      </Card>
    </Page>
  );
  async function verify() {
    try {
      await api('/api/v1/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
      setMessage('Email verified. Sign in to continue.');
      router.replace('/(auth)/sign-in');
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
}
