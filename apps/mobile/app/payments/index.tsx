import { AppText } from '../../src/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../src/api/client';
import * as Crypto from 'expo-crypto';
import { parseMajorAmount } from '@subtrackers/domain';
import { formatMinorMoney } from '@subtrackers/domain';
import { Alert, View } from 'react-native';
import { Button, Card, Field, Label, Page } from '../../src/components/ui';
import { useI18n } from '../../src/i18n/i18n';
export default function Transactions() {
  const { t } = useI18n();
  const [correctionId, setCorrectionId] = useState('');
  const [amount, setAmount] = useState('');
  const [paidDate, setPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const q = useQuery({
    queryKey: ['transactions'],
    queryFn: () => api<{ items?: Record<string, unknown>[] }>('/api/v1/transactions?limit=100'),
  });
  return (
    <Page title="Transactions">
      {q.isError ? (
        <Card>
          <AppText>Could not load transactions.</AppText>
          <Button title="Retry" onPress={() => void q.refetch()} />
        </Card>
      ) : null}
      <Card>
        <Label>Date paid · Service · Actual · Currency · Method · Audit</Label>
        {!q.isError &&
          (q.data?.items ?? []).map((x) => (
            <View key={String(x.id)} style={{ gap: 6, paddingVertical: 8 }}>
              <AppText>
                {String(x.paidDate)} · {String(x.definitionName ?? 'Recurring')} ·{' '}
                {formatMinorMoney(String(x.amountMinor), String(x.currency))} ·{' '}
                {String(x.entryKind)}
              </AppText>
              {x.entryKind === 'payment' && !x.reversedTransactionId ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button title="Reverse" variant="danger" onPress={() => reverse(x)} />
                  <Button
                    title="Correct"
                    variant="secondary"
                    onPress={() => {
                      setCorrectionId(String(x.id));
                      setAmount('');
                      setPaidDate(String(x.paidDate ?? new Date().toISOString().slice(0, 10)));
                      setReason('');
                    }}
                  />
                </View>
              ) : null}
              {correctionId === String(x.id) ? (
                <Card>
                  <Label>Correct payment</Label>
                  <Field label="Corrected amount" value={amount} onChangeText={setAmount} />
                  <Field
                    label="Paid date · YYYY-MM-DD"
                    value={paidDate}
                    onChangeText={setPaidDate}
                  />
                  <Field label="Reason" value={reason} onChangeText={setReason} />
                  {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
                  <Button title="Save correction" onPress={() => void correct(x)} />
                  <Button title="Cancel" variant="secondary" onPress={() => setCorrectionId('')} />
                </Card>
              ) : null}
            </View>
          ))}
      </Card>
    </Page>
  );
  function reverse(transaction: Record<string, unknown>) {
    Alert.alert(t('Reverse payment?'), t('A reversal is recorded as an audit entry.'), [
      { text: t('Keep payment'), style: 'cancel' },
      {
        text: t('Reverse'),
        style: 'destructive',
        onPress: () =>
          void api(`/api/v1/transactions/${transaction.id}/reverse`, {
            method: 'POST',
            idempotencyKey: Crypto.randomUUID(),
            body: JSON.stringify({ reason: t('User requested reversal') }),
          }).then(() => q.refetch()),
      },
    ]);
  }
  async function correct(transaction: Record<string, unknown>) {
    try {
      const amountMinor = parseMajorAmount(
        amount,
        String(transaction.currency ?? 'THB'),
      ).toString();
      await api(`/api/v1/transactions/${transaction.id}/correct`, {
        method: 'POST',
        idempotencyKey: Crypto.randomUUID(),
        body: JSON.stringify({ amountMinor, paidDate, reason }),
      });
      setCorrectionId('');
      await q.refetch();
    } catch (e) {
      setError((e as Error).message);
    }
  }
}
