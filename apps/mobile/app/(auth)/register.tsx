import { AppText } from '../../src/components/ui';
import { useState } from 'react';
import { Link, router } from 'expo-router';
import { Pressable } from 'react-native';
import { useI18n } from '../../src/i18n/i18n';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
export default function Register() {
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  return (
    <Page title="Create account">
      <Card>
        <Field label="Name" value={name} onChangeText={setName} />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <Field
          label="Password (10+ characters)"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />
        <AppText>{error}</AppText>
        <Button title="Create account" onPress={() => void create()} />
        <Link href="/(auth)/sign-in" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t('Sign in')}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <AppText>Sign in</AppText>
          </Pressable>
        </Link>
      </Card>
    </Page>
  );
  async function create() {
    try {
      await api('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: name,
          email,
          password,
          language: 'th',
          reportingCurrency: 'THB',
          timezone: 'Asia/Bangkok',
        }),
      });
      router.push({ pathname: '/(auth)/verify-email', params: { email } });
    } catch (e) {
      setError((e as Error).message);
    }
  }
}
