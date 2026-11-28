import { useState } from 'react';
import { Share, Text } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n/i18n';
import { useTheme } from '../theme/theme';
import { api, signOut } from '../api/client';
import { useAppContext, queryClient } from './query-provider';
import { Button, Card, Field, Label, Page } from './ui';
import { notificationPermission } from '../notifications/scheduler';
import { cancelAllReminders } from '../notifications/scheduler';
import { wipeLocalData } from '../storage/sqlite';
export function SettingsPage({ kind }: { kind: string }) {
  const { t, language, setLanguage } = useI18n();
  const { mode, setMode, colors } = useTheme();
  const { setAuthenticated } = useAppContext();
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('card');
  const [reportingCurrency, setReportingCurrency] = useState('THB');
  const [timezone, setTimezone] = useState('Asia/Bangkok');
  const [last4, setLast4] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editName, setEditName] = useState('');
  const [editType, setEditType] = useState('other');
  const [editLast4, setEditLast4] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const path =
    kind === 'categories' ? 'categories' : kind === 'payment-methods' ? 'payment-methods' : '';
  const query = useQuery({
    queryKey: [kind],
    queryFn: () => api<{ items?: Record<string, unknown>[] }>(`/api/v1/${path}`),
    enabled: Boolean(path),
  });
  return (
    <Page title={kindTitle(kind)}>
      {kind === 'preferences' ? (
        <Card>
          <Label>{t('preferences')}</Label>
          <Button
            title={`Theme · ${mode}`}
            variant="secondary"
            onPress={() =>
              setMode(mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system')
            }
          />
          <Button
            title={`Language · ${language.toUpperCase()}`}
            variant="secondary"
            onPress={() => setLanguage(language === 'th' ? 'en' : 'th')}
          />
          <Field
            label="Reporting currency"
            value={reportingCurrency}
            onChangeText={setReportingCurrency}
          />
          <Field label="Timezone" value={timezone} onChangeText={setTimezone} />
          <Button
            title="Save preferences"
            onPress={() =>
              void api('/api/v1/workspace/preferences', {
                method: 'PATCH',
                body: JSON.stringify({
                  theme: mode,
                  language,
                  reportingCurrency: reportingCurrency.toUpperCase(),
                  timezone,
                }),
              })
                .then(() => setMessage('Preferences saved.'))
                .catch((e) => setMessage((e as Error).message))
            }
          />
        </Card>
      ) : null}
      {kind === 'categories' ? (
        <>
          <Card>
            <Field label="New category" value={name} onChangeText={setName} />
            <Button
              title="Add category"
              onPress={() =>
                void api('/api/v1/categories', { method: 'POST', body: JSON.stringify({ name }) })
                  .then(() => {
                    setName('');
                    void query.refetch();
                  })
                  .catch((e) => setMessage((e as Error).message))
              }
            />
          </Card>
          {(query.data?.items ?? []).map((x) => (
            <Card key={String(x.id)}>
              <Label>{String(x.name)}</Label>
              <Text>
                {x.isBuiltin ? 'Built-in' : 'Custom'} · {x.archivedAt ? 'Archived' : 'Active'}
              </Text>
              {editingId === String(x.id) ? (
                <Field label="Category name" value={editName} onChangeText={setEditName} />
              ) : null}
              <Button
                title={editingId === String(x.id) ? 'Save changes' : 'Edit'}
                variant="secondary"
                onPress={() => {
                  if (editingId !== String(x.id)) {
                    setEditingId(String(x.id));
                    setEditName(String(x.name ?? ''));
                    return;
                  }
                  void api(`/api/v1/categories/${x.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ name: editName, version: Number(x.version ?? 1) }),
                  })
                    .then(() => {
                      setEditingId('');
                      void query.refetch();
                    })
                    .catch((e) => setMessage((e as Error).message));
                }}
              />
              <Button
                title="Archive"
                variant="secondary"
                onPress={() =>
                  void api(`/api/v1/categories/${x.id}/archive`, {
                    method: 'POST',
                    body: JSON.stringify({ version: Number(x.version ?? 1) }),
                  })
                    .then(() => void query.refetch())
                    .catch((e) => setMessage((e as Error).message))
                }
              />
            </Card>
          ))}
        </>
      ) : null}
      {kind === 'payment-methods' ? (
        <>
          <Card>
            <Field label="Nickname" value={name} onChangeText={setName} />
            <Field label="Type" value={type} onChangeText={setType} />
            <Field
              label="Last four digits (optional)"
              value={last4}
              onChangeText={setLast4}
              keyboardType="number-pad"
              maxLength={4}
            />
            <Text>
              Only nickname, type, and optional last four digits are stored. Never enter a full card
              number or CVV.
            </Text>
            <Button
              title="Add payment method"
              onPress={() =>
                void api('/api/v1/payment-methods', {
                  method: 'POST',
                  body: JSON.stringify({
                    nickname: name,
                    methodType: type,
                    ...(last4 ? { last4 } : {}),
                  }),
                })
                  .then(() => {
                    setName('');
                    setLast4('');
                    void query.refetch();
                  })
                  .catch((e) => setMessage((e as Error).message))
              }
            />
          </Card>
          {(query.data?.items ?? []).map((x) => (
            <Card key={String(x.id)}>
              <Label>{String(x.nickname)}</Label>
              <Text>
                {String(x.methodType)} · •••• {String(x.last4 ?? '')}
              </Text>
              {editingId === String(x.id) ? (
                <>
                  <Field label="Nickname" value={editName} onChangeText={setEditName} />
                  <Field label="Type" value={editType} onChangeText={setEditType} />
                  <Field
                    label="Last four digits (optional)"
                    value={editLast4}
                    onChangeText={setEditLast4}
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                </>
              ) : null}
              <Button
                title={editingId === String(x.id) ? 'Save changes' : 'Edit'}
                variant="secondary"
                onPress={() => {
                  if (editingId !== String(x.id)) {
                    setEditingId(String(x.id));
                    setEditName(String(x.nickname ?? ''));
                    setEditType(String(x.methodType ?? 'other'));
                    setEditLast4(String(x.last4 ?? ''));
                    return;
                  }
                  void api(`/api/v1/payment-methods/${x.id}`, {
                    method: 'PATCH',
                    body: JSON.stringify({
                      nickname: editName,
                      methodType: editType,
                      last4: editLast4 || null,
                      version: Number(x.version ?? 1),
                    }),
                  })
                    .then(() => {
                      setEditingId('');
                      void query.refetch();
                    })
                    .catch((e) => setMessage((e as Error).message));
                }}
              />
              <Button
                title="Archive"
                variant="secondary"
                onPress={() =>
                  void api(`/api/v1/payment-methods/${x.id}/archive`, {
                    method: 'POST',
                    body: JSON.stringify({ version: Number(x.version ?? 1) }),
                  }).then(() => void query.refetch())
                }
              />
            </Card>
          ))}
        </>
      ) : null}
      {kind === 'notifications' ? (
        <Card>
          <Label>Reminders</Label>
          <Text>
            Default offsets: 3 days before and on the due day. Permission is requested only after
            you enable your first reminder.
          </Text>
          <Button
            title="Enable reminders"
            onPress={() =>
              void notificationPermission().then((v) =>
                setMessage(
                  v === 'granted'
                    ? 'Notifications enabled.'
                    : 'Notifications are disabled in system settings. In-app reminders remain available.',
                ),
              )
            }
          />
          <Button
            title="Disable reminders"
            variant="secondary"
            onPress={() =>
              void api('/api/v1/workspace/preferences', {
                method: 'PATCH',
                body: JSON.stringify({ remindersEnabled: false }),
              }).then(() => setMessage('Reminders disabled.'))
            }
          />
        </Card>
      ) : null}
      {kind === 'export' ? (
        <Card>
          <Text>
            Export your own workspace data. JSON preserves structured values; CSV includes a UTF-8
            BOM.
          </Text>
          <Button title="Share JSON export" onPress={() => void exportData('json')} />
          <Button
            title="Share CSV export"
            variant="secondary"
            onPress={() => void exportData('csv')}
          />
        </Card>
      ) : null}
      {kind === 'privacy-account' ? (
        <Card>
          <Text>
            Account deletion permanently removes your account and workspace data. Re-enter your
            password and type DELETE to confirm.
          </Text>
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          <Field label="Confirmation phrase" value={confirmation} onChangeText={setConfirmation} />
          <Button title="Delete account" variant="danger" onPress={() => void deleteAccount()} />
        </Card>
      ) : null}
      {message ? (
        <Text accessibilityRole="alert" style={{ color: colors.text }}>
          {message}
        </Text>
      ) : null}
    </Page>
  );
  async function exportData(format: 'json' | 'csv') {
    try {
      const result = await api<unknown>(`/api/v1/export?format=${format}`);
      await Share.share({
        title: `SubTrackers ${format} export`,
        message: typeof result === 'string' ? result : JSON.stringify(result, null, 2),
      });
      setMessage('Export ready to share.');
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  async function deleteAccount() {
    if (password.length < 1 || confirmation !== 'DELETE') {
      setMessage('Enter your password and type DELETE to confirm.');
      return;
    }
    try {
      await api('/api/v1/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password, confirmPhrase: confirmation }),
      });
      await signOut().catch(() => undefined);
      await cancelAllReminders();
      await wipeLocalData();
      queryClient.clear();
      setAuthenticated(false);
      setMessage('Account deleted.');
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
}
function kindTitle(kind: string) {
  return (
    (
      {
        categories: 'Categories',
        'payment-methods': 'Payment methods',
        notifications: 'Notifications',
        preferences: 'Preferences',
        export: 'Export data',
        'privacy-account': 'Privacy & account',
      } as Record<string, string>
    )[kind] ?? kind
  );
}
