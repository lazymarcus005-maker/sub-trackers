import { AppText } from '../../src/components/ui';
import { useState } from 'react';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
import { useI18n } from '../../src/i18n/i18n';
export default function ResetPassword() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  return (
    <Page title="Reset password">
      <Card>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <Button
          title={t('Send reset link')}
          onPress={() =>
            void api('/api/v1/auth/forgot-password', {
              method: 'POST',
              body: JSON.stringify({ email }),
            })
              .then(() => setMessage(t('If the account exists, a reset link was sent.')))
              .catch(() => setMessage(t('Could not request a reset link. Try again.')))
          }
        />
        <Field label="Reset token" value={token} onChangeText={setToken} />
        <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry />
        <Button
          title={t('Save new password')}
          onPress={() =>
            void api('/api/v1/auth/reset-password', {
              method: 'POST',
              body: JSON.stringify({ token, newPassword: password }),
            })
              .then(() => setMessage(t('Password updated.')))
              .catch(() =>
                setMessage(t('Could not reset password. Check the token and try again.')),
              )
          }
        />
        <AppText>{message}</AppText>
      </Card>
    </Page>
  );
}
