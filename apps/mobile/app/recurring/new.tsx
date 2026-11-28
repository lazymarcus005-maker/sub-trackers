import { useState } from 'react';
import * as Haptics from 'expo-haptics';
import { parseMajorAmount } from '@subtrackers/domain';
import { router } from 'expo-router';
import { KeyboardAvoidingView, Platform, View, Text } from 'react-native';
import { Page, Card, Field, Button } from '../../src/components/ui';
import { api } from '../../src/api/client';
import { enqueueMutation } from '../../src/storage/outbox';
import { useAppContext } from '../../src/components/query-provider';
import { queryClient } from '../../src/components/query-provider';
export default function NewRecurring() {
  const { online } = useAppContext();
  const [name, setName] = useState('');
  const [type, setType] = useState('subscription');
  const [currency, setCurrency] = useState('THB');
  const [amount, setAmount] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [cadence, setCadence] = useState('monthly');
  const [due, setDue] = useState(new Date().toISOString().slice(0, 10));
  const [installments, setInstallments] = useState('');
  const [endDate, setEndDate] = useState('');
  const [error, setError] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [notes, setNotes] = useState('');
  return (
    <Page title="Add recurring">
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Card>
          <Field label="Name" value={name} onChangeText={setName} autoFocus />
          <Field label="Type" value={type} onChangeText={setType} />
          <Field
            label="Currency"
            value={currency}
            onChangeText={setCurrency}
            autoCapitalize="characters"
          />
          <Field
            label={unknown ? 'Estimated amount (optional)' : 'Amount'}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
          />
          <Button
            title={unknown ? 'Use known amount' : 'Amount unknown'}
            variant="secondary"
            onPress={() => setUnknown(!unknown)}
          />
          <Field
            label="Cadence (daily, weekly, monthly, quarterly, yearly, custom)"
            value={cadence}
            onChangeText={setCadence}
          />
          <Field label="First due date · YYYY-MM-DD" value={due} onChangeText={setDue} />
          {type === 'installment' ? (
            <Field
              label="Installment count"
              value={installments}
              onChangeText={setInstallments}
              keyboardType="number-pad"
            />
          ) : null}
          {type === 'annual_contract' ? (
            <Field
              label="Contract end date · inclusive"
              value={endDate}
              onChangeText={setEndDate}
            />
          ) : null}
          <Button
            title={advanced ? 'Hide advanced' : 'Advanced'}
            variant="secondary"
            onPress={() => setAdvanced(!advanced)}
          />
          {advanced ? (
            <Field label="Notes" value={notes} onChangeText={setNotes} multiline />
          ) : null}
          {error ? <Text accessibilityRole="alert">{error}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
            <Button title="Save" onPress={() => void submit()} />
          </View>
        </Card>
      </KeyboardAvoidingView>
    </Page>
  );
  async function submit() {
    try {
      const minor = amount.trim() ? parseMajorAmount(amount.trim(), currency).toString() : null;
      const payload = {
        name,
        type,
        currency: currency.toUpperCase(),
        amountMode: unknown ? 'unknown' : 'fixed',
        expectedAmountMinor: unknown ? null : minor,
        cadenceUnit: cadence,
        firstDueDate: due,
        ...(type === 'installment' ? { installmentCount: Number(installments) } : {}),
        ...(type === 'annual_contract' ? { contractEndDate: endDate } : {}),
        ...(notes ? { notes } : {}),
      };
      if (online) {
        await api('/api/v1/recurring', { method: 'POST', body: JSON.stringify(payload) });
      } else
        await enqueueMutation({
          workspaceId: 'current',
          route: '/api/v1/recurring',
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
