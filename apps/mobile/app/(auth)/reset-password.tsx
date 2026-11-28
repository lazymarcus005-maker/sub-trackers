import { AppText } from '../../src/components/ui';
import { useState } from 'react';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
export default function ResetPassword() {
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
          title="Send reset link"
          onPress={() =>
            void api('/api/v1/auth/forgot-password', {
              method: 'POST',
              body: JSON.stringify({ email }),
            })
              .then(() => setMessage('If the account exists, a reset link was sent.'))
              .catch((e) => setMessage((e as Error).message))
          }
        />
        <Field label="Reset token" value={token} onChangeText={setToken} />
        <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry />
        <Button
          title="Save new password"
          onPress={() =>
            void api('/api/v1/auth/reset-password', {
              method: 'POST',
              body: JSON.stringify({ token, newPassword: password }),
            })
              .then(() => setMessage('Password updated.'))
              .catch((e) => setMessage((e as Error).message))
          }
        />
        <AppText>{message}</AppText>
      </Card>
    </Page>
  );
}
