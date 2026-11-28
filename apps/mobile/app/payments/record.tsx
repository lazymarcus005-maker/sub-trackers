import { AppText } from '../../src/components/ui';
import { useRef, useState } from 'react';
import { useLocalSearchParams, router } from 'expo-router';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { parseMajorAmount } from '@subtrackers/domain';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
import { enqueueMutation } from '../../src/storage/outbox';
import { useAppContext, queryClient } from '../../src/components/query-provider';
export default function RecordPayment() {
  const p = useLocalSearchParams<{ occurrenceId?: string; definitionId?: string }>();
  const { online } = useAppContext();
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('THB');
  const [paidDate, setPaidDate] = useState(new Date().toISOString().slice(0, 10));
  const [unknown, setUnknown] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const attempt = useRef({
    clientMutationId: Crypto.randomUUID(),
    idempotencyKey: Crypto.randomUUID(),
  });
  return (
    <Page title="Record payment">
      <Card>
        <AppText>Record an actual payment. This does not initiate a bank payment.</AppText>
        <Field label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
        <Field label="Currency" value={currency} onChangeText={setCurrency} />
        <Field label="Paid date · YYYY-MM-DD" value={paidDate} onChangeText={setPaidDate} />
        <Field label="Note (optional)" value={note} onChangeText={setNote} />
        <Button
          title={unknown ? 'Unknown settled ✓' : 'Confirm unknown amount settled'}
          variant="secondary"
          onPress={() => setUnknown(!unknown)}
        />
        {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
        <Button title="Save payment" onPress={() => void submit()} />
      </Card>
    </Page>
  );
  async function submit() {
    try {
      if (!p.occurrenceId) throw new Error('Open a payment from a due occurrence.');
      const clientMutationId = attempt.current.clientMutationId;
      const payload = {
        amountMinor: parseMajorAmount(amount, currency).toString(),
        currency: currency.toUpperCase(),
        paidDate,
        ...(note ? { note } : {}),
        ...(unknown ? { settleUnknown: true } : {}),
        clientMutationId,
      };
      if (online)
        await api(`/api/v1/occurrences/${p.occurrenceId}/payments`, {
          method: 'POST',
          idempotencyKey: attempt.current.idempotencyKey,
          body: JSON.stringify(payload),
        });
      else
        await enqueueMutation({
          workspaceId: 'current',
          route: `/api/v1/occurrences/${p.occurrenceId}/payments`,
          method: 'POST',
          payload,
          baseVersion: null,
        });
      await queryClient.invalidateQueries();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e) {
      setError((e as Error).message);
    }
  }
}
