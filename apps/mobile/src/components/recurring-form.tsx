import { AppText } from './ui';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { currencyCodes, currencyExponent, parseMajorAmount } from '@subtrackers/domain';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { Button, Card, Field, Page } from './ui';
import { queryClient, useAppContext } from './query-provider';
import { enqueueMutation } from '../storage/outbox';
import { useI18n } from '../i18n/i18n';
import { router } from 'expo-router';

type Definition = Record<string, unknown>;
const types = [
  'subscription',
  'fixed_recurring',
  'variable_recurring',
  'installment',
  'annual_contract',
  'usage_based',
  'trial',
];
const cadenceOptions = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom'];
const dateIsValid = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
function amountMajor(minor: unknown, currency: string) {
  if (minor == null) return '';
  const exponent = currencyExponent(currency);
  const n = BigInt(String(minor));
  const negative = n < 0n;
  const digits = (negative ? -n : n).toString().padStart(exponent + 1, '0');
  return `${negative ? '-' : ''}${exponent ? `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}` : digits}`;
}

export function RecurringForm({ initial, id }: { initial?: Definition; id?: string }) {
  const { t } = useI18n();
  const { online } = useAppContext();
  const [name, setName] = useState('');
  const [type, setType] = useState('subscription');
  const [currency, setCurrency] = useState('THB');
  const [amount, setAmount] = useState('');
  const [unknown, setUnknown] = useState(false);
  const [cadence, setCadence] = useState('monthly');
  const [interval, setInterval] = useState('1');
  const [intervalUnit, setIntervalUnit] = useState('month');
  const [due, setDue] = useState(new Date().toISOString().slice(0, 10));
  const [installments, setInstallments] = useState('');
  const [endDate, setEndDate] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [anchorIsMonthEnd, setAnchorIsMonthEnd] = useState(false);
  const [error, setError] = useState('');
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<{ items?: Definition[] }>('/api/v1/categories'),
  });
  const methods = useQuery({
    queryKey: ['payment-methods'],
    queryFn: () => api<{ items?: Definition[] }>('/api/v1/payment-methods'),
  });
  useEffect(() => {
    if (!initial) return;
    const curr = String(initial.currency ?? 'THB');
    setName(String(initial.name ?? ''));
    setType(String(initial.type ?? 'subscription'));
    setCurrency(curr);
    setAmount(amountMajor(initial.expectedAmountMinor, curr));
    setUnknown(initial.amountMode === 'unknown');
    setCadence(String(initial.cadenceUnit ?? 'monthly'));
    setInterval(String(initial.customIntervalValue ?? 1));
    setIntervalUnit(String(initial.customIntervalUnit ?? 'month'));
    setDue(String(initial.firstDueDate ?? new Date().toISOString().slice(0, 10)).slice(0, 10));
    setInstallments(initial.installmentCount == null ? '' : String(initial.installmentCount));
    setEndDate(initial.contractEndDate == null ? '' : String(initial.contractEndDate).slice(0, 10));
    setCategoryId(String(initial.categoryId ?? ''));
    setPaymentMethodId(String(initial.paymentMethodId ?? ''));
    setAnchorIsMonthEnd(initial.anchorIsMonthEnd === true);
  }, [initial]);
  const choices = (values: readonly string[], current: string, select: (v: string) => void) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {values.map((value) => (
        <Button
          key={value}
          title={t(value)}
          variant={current === value ? 'primary' : 'secondary'}
          onPress={() => select(value)}
        />
      ))}
    </View>
  );
  return (
    <Page title={t(id ? 'Edit recurring' : 'Add recurring')}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Card>
          <Field label="Name" value={name} onChangeText={setName} />
          <Field label="Type" value={t(type)} editable={false} onChangeText={() => undefined} />
          {choices(types, type, setType)}
          <Field
            label="Currency"
            value={currency}
            editable={false}
            onChangeText={() => undefined}
          />
          {choices(currencyCodes, currency, setCurrency)}
          <Field
            label={t(unknown ? 'Estimated amount (optional)' : 'Amount')}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder={currencyExponent(currency) === 0 ? '720' : '720.00'}
          />
          <Button
            title={unknown ? 'Use known amount' : 'Amount unknown'}
            variant="secondary"
            onPress={() => setUnknown(!unknown)}
          />
          <Field
            label="Cadence"
            value={t(cadence)}
            editable={false}
            onChangeText={() => undefined}
          />
          {choices(cadenceOptions, cadence, setCadence)}
          {cadence === 'custom' ? (
            <>
              <Field
                label="Interval value"
                value={interval}
                onChangeText={setInterval}
                keyboardType="number-pad"
              />
              <Field
                label="Interval unit"
                value={t(intervalUnit)}
                editable={false}
                onChangeText={() => undefined}
              />
              {choices(['day', 'week', 'month', 'year'], intervalUnit, setIntervalUnit)}
            </>
          ) : null}
          <Field label="First due date · YYYY-MM-DD" value={due} onChangeText={setDue} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[
              ['Use today', 0],
              ['Use in 7 days', 7],
              ['Use in 30 days', 30],
            ].map(([title, days]) => (
              <Button
                key={String(title)}
                title={String(title)}
                variant="secondary"
                onPress={() =>
                  setDue(new Date(Date.now() + Number(days) * 86400000).toISOString().slice(0, 10))
                }
              />
            ))}
          </View>
          <Button
            title="Anchor to month end"
            variant={anchorIsMonthEnd ? 'primary' : 'secondary'}
            onPress={() => setAnchorIsMonthEnd(!anchorIsMonthEnd)}
          />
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
          <Field
            label="Category (optional)"
            value={String(
              categories.data?.items?.find((x) => x.id === categoryId)?.name ??
                t('No categories available'),
            )}
            editable={false}
            onChangeText={() => undefined}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              title={t('None')}
              variant={!categoryId ? 'primary' : 'secondary'}
              onPress={() => setCategoryId('')}
            />
            {(categories.data?.items ?? [])
              .filter((x) => !x.archivedAt)
              .map((x) => (
                <Button
                  key={String(x.id)}
                  title={String(x.name)}
                  variant={categoryId === String(x.id) ? 'primary' : 'secondary'}
                  onPress={() => setCategoryId(String(x.id))}
                />
              ))}
          </View>
          <Field
            label="Payment method (optional)"
            value={String(
              methods.data?.items?.find((x) => x.id === paymentMethodId)?.nickname ??
                t('No payment methods available'),
            )}
            editable={false}
            onChangeText={() => undefined}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button
              title={t('None')}
              variant={!paymentMethodId ? 'primary' : 'secondary'}
              onPress={() => setPaymentMethodId('')}
            />
            {(methods.data?.items ?? [])
              .filter((x) => !x.archivedAt)
              .map((x) => (
                <Button
                  key={String(x.id)}
                  title={String(x.nickname)}
                  variant={paymentMethodId === String(x.id) ? 'primary' : 'secondary'}
                  onPress={() => setPaymentMethodId(String(x.id))}
                />
              ))}
          </View>
          {error ? <AppText accessibilityRole="alert">{t(error)}</AppText> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Cancel" variant="secondary" onPress={() => router.back()} />
            <Button title={id ? 'Save changes' : 'Save'} onPress={() => void submit()} />
          </View>
        </Card>
      </KeyboardAvoidingView>
    </Page>
  );
  async function submit() {
    try {
      if (!name.trim()) throw new Error('Enter a valid name.');
      if (!dateIsValid(due))
        throw new Error('Date must use YYYY-MM-DD and be a valid calendar date.');
      if (type === 'annual_contract' && (!dateIsValid(endDate) || endDate < due))
        throw new Error('Date must use YYYY-MM-DD and be a valid calendar date.');
      if (
        type === 'installment' &&
        (!Number.isInteger(Number(installments)) || Number(installments) < 1)
      )
        throw new Error('Installment count');
      if (cadence === 'custom' && (!Number.isInteger(Number(interval)) || Number(interval) < 1))
        throw new Error('Select a valid cadence.');
      const minor = unknown ? null : parseMajorAmount(amount, currency).toString();
      const full = {
        name: name.trim(),
        type,
        currency,
        amountMode: unknown ? 'unknown' : 'fixed',
        expectedAmountMinor: minor,
        cadenceUnit: cadence,
        ...(cadence === 'custom'
          ? { customIntervalValue: Number(interval), customIntervalUnit: intervalUnit }
          : {}),
        firstDueDate: due,
        anchorIsMonthEnd,
        ...(type === 'installment' ? { installmentCount: Number(installments) } : {}),
        ...(type === 'annual_contract' ? { contractEndDate: endDate } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(paymentMethodId ? { paymentMethodId } : {}),
      };
      if (id) {
        if (!initial) throw new Error('Recurring item not loaded.');
        await api(`/api/v1/recurring/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            ...full,
            version: Number(initial.version),
            effectiveFromDate: due,
          }),
        });
      } else if (online)
        await api('/api/v1/recurring', { method: 'POST', body: JSON.stringify(full) });
      else
        await enqueueMutation({
          workspaceId: 'current',
          route: '/api/v1/recurring',
          method: 'POST',
          payload: full,
          baseVersion: null,
        });
      await queryClient.invalidateQueries();
      router.back();
    } catch (e) {
      setError((e as Error).message);
    }
  }
}
