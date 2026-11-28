import { AppText } from './ui';
import { useEffect, useState } from 'react';
import { Alert, Linking, Share, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n/i18n';
import { useTheme } from '../theme/theme';
import { api, signOut } from '../api/client';
import { useAppContext, queryClient } from './query-provider';
import { Button, Card, Field, Label, Page } from './ui';
import {
  cancelAllReminders,
  notificationPermission,
  scheduleReminders,
} from '../notifications/scheduler';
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
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [reminderOffsets, setReminderOffsets] = useState<number[]>([3, 0]);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const workspaceQuery = useQuery({
    queryKey: ['workspace-preferences'],
    queryFn: () => api<Record<string, unknown>>('/api/v1/workspace'),
    enabled: kind === 'notifications' || kind === 'preferences',
  });
  const occurrencesQuery = useQuery({
    queryKey: ['notification-occurrences', today, in30Days],
    queryFn: () =>
      api<{ items?: Record<string, unknown>[] }>(
        `/api/v1/occurrences?from=${today}&to=${in30Days}`,
      ),
    enabled: kind === 'notifications',
  });
  useEffect(() => {
    if (!workspaceQuery.data) return;
    const prefs = workspaceQuery.data.notificationPreferences as
      Record<string, unknown> | undefined;
    if (prefs) {
      setRemindersEnabled(prefs.remindersEnabled === true);
      const saved = prefs.defaultOffsetsDays;
      if (Array.isArray(saved))
        setReminderOffsets(saved.filter((x): x is number => typeof x === 'number'));
    }
    const ws = workspaceQuery.data.workspace as Record<string, unknown> | undefined;
    if (typeof ws?.reportingCurrency === 'string') setReportingCurrency(ws.reportingCurrency);
    if (typeof ws?.timezone === 'string') setTimezone(ws.timezone);
    if (kind === 'preferences') {
      if (ws?.theme === 'light' || ws?.theme === 'dark' || ws?.theme === 'system')
        setMode(ws.theme);
      if (ws?.language === 'en' || ws?.language === 'th') setLanguage(ws.language);
    }
  }, [workspaceQuery.data, kind, setMode, setLanguage]);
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
              <AppText>
                {x.isBuiltin ? 'Built-in' : 'Custom'} · {x.archivedAt ? 'Archived' : 'Active'}
              </AppText>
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
                  Alert.alert(
                    t('Archive category?'),
                    `${String(x.name)} · ${t('Archive category impact')}`,
                    [
                      { text: t('cancel'), style: 'cancel' },
                      {
                        text: t('Archive'),
                        style: 'destructive',
                        onPress: () =>
                          void api(`/api/v1/categories/${x.id}/archive`, {
                            method: 'POST',
                            body: JSON.stringify({ version: Number(x.version ?? 1) }),
                          })
                            .then(() => void query.refetch())
                            .catch((e) => setMessage((e as Error).message)),
                      },
                    ],
                  )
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
            <AppText>
              Only nickname, type, and optional last four digits are stored. Never enter a full card
              number or CVV.
            </AppText>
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
              <AppText>
                {String(x.methodType)} · •••• {String(x.last4 ?? '')}
              </AppText>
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
                  Alert.alert(
                    t('Archive payment method?'),
                    `${String(x.nickname)} · ${t('Archive payment method impact')}`,
                    [
                      { text: t('cancel'), style: 'cancel' },
                      {
                        text: t('Archive'),
                        style: 'destructive',
                        onPress: () =>
                          void api(`/api/v1/payment-methods/${x.id}/archive`, {
                            method: 'POST',
                            body: JSON.stringify({ version: Number(x.version ?? 1) }),
                          })
                            .then(() => void query.refetch())
                            .catch((e) => setMessage((e as Error).message)),
                      },
                    ],
                  )
                }
              />
            </Card>
          ))}
        </>
      ) : null}
      {kind === 'notifications' ? (
        <Card>
          <Label>Reminders</Label>
          <AppText>
            Default offsets: 3 days before and on the due day. Permission is requested only after
            you enable your first reminder.
          </AppText>
          <Button
            title={remindersEnabled ? 'Disable reminders' : 'Enable reminders'}
            variant={remindersEnabled ? 'secondary' : 'primary'}
            onPress={() => void updateReminders(!remindersEnabled, reminderOffsets)}
          />
          <Label>Days before due</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[7, 3, 1, 0].map((offset) => (
              <Button
                key={offset}
                title={`${offset}d`}
                variant={reminderOffsets.includes(offset) ? 'primary' : 'secondary'}
                accessibilityLabel={`${offset} days before due`}
                onPress={() => {
                  const next = reminderOffsets.includes(offset)
                    ? reminderOffsets.filter((value) => value !== offset)
                    : [...reminderOffsets, offset].sort((a, b) => b - a);
                  if (remindersEnabled) void updateReminders(true, next);
                  else {
                    void api('/api/v1/workspace/preferences', {
                      method: 'PATCH',
                      body: JSON.stringify({ defaultOffsetsDays: next }),
                    })
                      .then(() => setReminderOffsets(next))
                      .catch((e) => setMessage((e as Error).message));
                  }
                }}
              />
            ))}
          </View>
          {permissionDenied ? (
            <Button
              title="Open Settings"
              variant="secondary"
              onPress={() => void Linking.openSettings()}
            />
          ) : null}
          {occurrencesQuery.isLoading ? <AppText>Loading upcoming reminders…</AppText> : null}
          {occurrencesQuery.error ? (
            <Button
              title="Retry"
              variant="secondary"
              onPress={() => void occurrencesQuery.refetch()}
            />
          ) : null}
        </Card>
      ) : null}
      {kind === 'export' ? (
        <Card>
          <AppText>
            Export your own workspace data. JSON preserves structured values; CSV includes a UTF-8
            BOM.
          </AppText>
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
          <AppText>
            Account deletion permanently removes your account and workspace data. Re-enter your
            password and type DELETE to confirm.
          </AppText>
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
          <Field label="Confirmation phrase" value={confirmation} onChangeText={setConfirmation} />
          <Button title="Delete account" variant="danger" onPress={() => void deleteAccount()} />
        </Card>
      ) : null}
      {message ? (
        <AppText accessibilityRole="alert" style={{ color: colors.text }}>
          {message}
        </AppText>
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
  async function updateReminders(enabled: boolean, offsets: number[]) {
    try {
      if (!enabled) {
        await api('/api/v1/workspace/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ remindersEnabled: false, defaultOffsetsDays: offsets }),
        });
        await cancelAllReminders();
        setRemindersEnabled(false);
        setPermissionDenied(false);
        setMessage('Reminders disabled.');
        await workspaceQuery.refetch();
        return;
      }
      const permission = await notificationPermission();
      if (permission !== 'granted') {
        setPermissionDenied(true);
        setMessage(
          'Notifications are disabled in system settings. Open Settings to allow reminders.',
        );
        return;
      }
      await api('/api/v1/workspace/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ remindersEnabled: true, defaultOffsetsDays: offsets }),
      });
      const result = await occurrencesQuery.refetch();
      const list = (result.data?.items ?? []) as Record<string, unknown>[];
      const ws = workspaceQuery.data?.workspace as Record<string, unknown> | undefined;
      await cancelAllReminders();
      let scheduled = 0;
      for (const item of list) {
        if (
          !item.definitionId ||
          !item.id ||
          !item.dueDate ||
          item.status === 'paid' ||
          item.status === 'skipped'
        )
          continue;
        const ids = await scheduleReminders(
          String(item.definitionId),
          String(item.id),
          String(item.dueDate).slice(0, 10),
          String(ws?.timezone ?? 'Asia/Bangkok'),
          offsets,
          String(
            (workspaceQuery.data?.notificationPreferences as Record<string, unknown> | undefined)
              ?.reminderLocalTime ?? '09:00',
          ),
        );
        scheduled += ids.length;
      }
      setRemindersEnabled(true);
      setReminderOffsets(offsets);
      setPermissionDenied(false);
      setMessage(
        scheduled ? 'Notifications enabled and scheduled.' : 'No upcoming reminder dates found.',
      );
      await workspaceQuery.refetch();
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
