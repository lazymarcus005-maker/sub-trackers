import { useState } from 'react';
import { Link, router } from 'expo-router';
import { KeyboardAvoidingView, Platform, Text } from 'react-native';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/i18n';
import { signIn } from '../../src/api/client';
import { useAppContext } from '../../src/components/query-provider';
export default function SignIn() {
  const { t } = useI18n();
  const { setAuthenticated } = useAppContext();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Page title="SubTrackers">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Card>
          <Text accessibilityRole="header" style={{ fontSize: 22, fontWeight: '700' }}>
            Sign in
          </Text>
          <Field
            label={t('email')}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <Field
            label={t('password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            onSubmitEditing={() => void submit()}
          />
          {error ? <Text accessibilityRole="alert">{error}</Text> : null}
          <Button title={busy ? '…' : t('signIn')} disabled={busy} onPress={() => void submit()} />
          <Link href="/(auth)/register">{t('register')}</Link>
          <Link href="/(auth)/reset-password">Forgot password?</Link>
          <Link href="/(auth)/verify-email">Verify email</Link>
        </Card>
      </KeyboardAvoidingView>
    </Page>
  );
  async function submit() {
    setBusy(true);
    setError('');
    try {
      await signIn(email, password);
      setAuthenticated(true);
      router.replace('/(auth)/onboarding');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
}
