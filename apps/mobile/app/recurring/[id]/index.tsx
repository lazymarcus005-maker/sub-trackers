import { useQuery } from '@tanstack/react-query';
import { Link, useLocalSearchParams, router } from 'expo-router';
import { Alert, Text, View } from 'react-native';
import { api } from '../../../src/api/client';
import { Page, Card, Label, Button, Badge } from '../../../src/components/ui';
export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({
    queryKey: ['recurring', id],
    queryFn: () => api<Record<string, unknown>>(`/api/v1/recurring/${id}`),
  });
  const def = q.data?.definition as Record<string, unknown> | undefined;
  return (
    <Page title={String(def?.name ?? 'Recurring item')}>
      <Card>
        <Label>{String(def?.type ?? '')}</Label>
        <Text>
          {def?.expectedAmountMinor
            ? `${String(def.expectedAmountMinor)} ${String(def.currency)}`
            : 'Unknown amount'}{' '}
          · {String(def?.cadenceUnit ?? '')}
        </Text>
        <Text>
          Next due ·{' '}
          {String(
            (q.data?.nextOccurrence as Record<string, unknown> | undefined)?.dueDate ??
              def?.firstDueDate ??
              '—',
          )}
        </Text>
        <Badge label={String(def?.status ?? 'active')} />
        <Button
          title="Record payment"
          onPress={() =>
            router.push({
              pathname: '/payments/record',
              params: {
                definitionId: String(id),
                occurrenceId: String(
                  (q.data?.nextOccurrence as Record<string, unknown> | undefined)?.id ?? '',
                ),
              },
            })
          }
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Link href={{ pathname: '/recurring/[id]/edit', params: { id: String(id) } }}>Edit</Link>
          <Button title="Pause" variant="secondary" onPress={() => confirmAction('pause')} />
          <Button title="Resume" variant="secondary" onPress={() => confirmAction('resume')} />
          <Button
            title="Cancel tracking"
            variant="danger"
            onPress={() => confirmAction('cancel')}
          />
          <Button title="Archive" variant="danger" onPress={() => confirmAction('archive')} />
        </View>
      </Card>
      <Card>
        <Label>Future schedule · projected</Label>
        {((q.data?.futureSchedule as Record<string, unknown>[] | undefined) ?? []).map((x) => (
          <Text key={String(x.id)}>
            {String(x.dueDate)} · {String(x.expectedAmountMinor ?? 'Unknown')}
          </Text>
        ))}
      </Card>
      <Card>
        <Label>Actual history</Label>
        {((q.data?.history as Record<string, unknown>[] | undefined) ?? []).map((x) => (
          <Text key={String(x.id)}>
            {String(x.paidDate)} · {String(x.amountMinor)} · {String(x.entryKind)}
          </Text>
        ))}
      </Card>
    </Page>
  );
  function confirmAction(action: string) {
    const itemName = String(def?.name ?? 'this item');
    Alert.alert(
      `${action.charAt(0).toUpperCase()}${action.slice(1)} tracking?`,
      `${itemName}: future reminders and schedule may change. Existing payment history remains.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: action === 'cancel' || action === 'archive' ? 'Continue' : 'Confirm',
          style: action === 'cancel' || action === 'archive' ? 'destructive' : 'default',
          onPress: () => void lifecycle(action),
        },
      ],
    );
  }
  async function lifecycle(action: string) {
    const version = Number(def?.version ?? 1);
    await api(`/api/v1/recurring/${id}/${action}`, {
      method: 'POST',
      body: JSON.stringify(
        action === 'resume'
          ? { nextDueDate: new Date().toISOString().slice(0, 10), version }
          : action === 'archive'
            ? { version }
            : { effectiveDate: new Date().toISOString().slice(0, 10), version },
      ),
    });
    await q.refetch();
  }
}
