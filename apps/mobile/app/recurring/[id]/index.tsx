import { AppText } from '../../../src/components/ui';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, router } from 'expo-router';
import { Alert, View } from 'react-native';
import { useState } from 'react';
import { formatMinorMoney } from '@subtrackers/domain';
import { api } from '../../../src/api/client';
import { Page, Card, Label, Button, Badge, Field, Skeleton } from '../../../src/components/ui';
import { useI18n } from '../../../src/i18n/i18n';
export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, language } = useI18n();
  const [resumeDate, setResumeDate] = useState('');
  const q = useQuery({
    queryKey: ['recurring', id],
    queryFn: () => api<Record<string, unknown>>(`/api/v1/recurring/${id}`),
  });
  const fxQuery = useQuery({
    queryKey: ['fx-rates', String(id)],
    queryFn: () => api<{ items?: Record<string, unknown>[] }>('/api/v1/fx-rates'),
  });
  const def = q.data?.definition as Record<string, unknown> | undefined;
  if (q.isLoading)
    return (
      <Page title={t('Recurring detail')}>
        <Skeleton />
        <Skeleton />
      </Page>
    );
  if (q.error || !def)
    return (
      <Page title={t('Recurring detail')}>
        <Card>
          <AppText>{t('loadError')}</AppText>
          <Button title={t('retry')} onPress={() => void q.refetch()} />
        </Card>
      </Page>
    );
  const currency = String(def.currency ?? 'THB');
  const fxQuote =
    fxQuery.data?.items?.find((quote) => quote.quoteCurrency === currency) ??
    fxQuery.data?.items?.[0];
  const money = (value: unknown, moneyCurrency = currency) =>
    value == null
      ? t('unknown')
      : formatMinorMoney(String(value), moneyCurrency, language === 'th' ? 'th-TH' : 'en-US');
  return (
    <Page title={String(def?.name ?? t('Recurring item'))}>
      <Card>
        <Label>{String(def?.type ?? '')}</Label>
        <AppText>
          {money(def.expectedAmountMinor)} · {currency} · {String(def?.cadenceUnit ?? '')}
        </AppText>
        <AppText>
          {t('Next due')} ·{' '}
          {String(
            (q.data?.nextOccurrence as Record<string, unknown> | undefined)?.dueDate ??
              def?.firstDueDate ??
              t('unknown'),
          )}
        </AppText>
        <Badge label={String(def?.status ?? 'active')} />
        <Button
          title={t('Record payment')}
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
          <Button
            title={t('Edit')}
            variant="secondary"
            onPress={() =>
              router.push({ pathname: '/recurring/[id]/edit', params: { id: String(id) } })
            }
          />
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
        <Label>{t('Future schedule · projected')}</Label>
        {((q.data?.futureSchedule as Record<string, unknown>[] | undefined) ?? []).map((x) => (
          <AppText key={String(x.id)}>
            {String(x.dueDate)} · {money(x.expectedAmountMinor)}
          </AppText>
        ))}
      </Card>
      <Card>
        <Label>{t('Actual history')}</Label>
        {((q.data?.history as Record<string, unknown>[] | undefined) ?? []).map((x) => (
          <AppText key={String(x.id)}>
            {String(x.paidDate)} · {money(x.amountMinor, String(x.currency ?? currency))} ·{' '}
            {String(x.entryKind)}
          </AppText>
        ))}
      </Card>
      <Card>
        <AppText>
          {t('fxAsOf')}: {String(fxQuote?.rateDate ?? t('unknown'))} · {t('fxSource')}:{' '}
          {String(fxQuote?.source ?? t('unknown'))}
        </AppText>
      </Card>
      {resumeDate ? (
        <Card>
          <Field
            label="Next due date · YYYY-MM-DD"
            value={resumeDate}
            onChangeText={setResumeDate}
          />
          <Button title={t('Resume')} onPress={() => void lifecycle('resume')} />
        </Card>
      ) : null}
    </Page>
  );
  function confirmAction(action: string) {
    const itemName = String(def?.name ?? 'this item');
    Alert.alert(
      action === 'pause'
        ? t('Pause tracking?')
        : action === 'resume'
          ? t('Resume tracking?')
          : action === 'cancel'
            ? t('Cancel tracking?')
            : t('Archive tracking?'),
      action === 'pause'
        ? `${itemName}: ${t('Pause impact')}`
        : action === 'resume'
          ? `${itemName}: ${t('Resume impact')}`
          : action === 'cancel'
            ? `${itemName}: ${t('Cancel impact')}`
            : `${itemName}: ${t('Archive impact')}`,
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: action === 'cancel' || action === 'archive' ? t('Continue') : t('Confirm'),
          style: action === 'cancel' || action === 'archive' ? 'destructive' : 'default',
          onPress: () => (action === 'resume' ? setResumeDate('') : void lifecycle(action)),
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
          ? { nextDueDate: resumeDate, version }
          : action === 'archive'
            ? { version }
            : { effectiveDate: new Date().toISOString().slice(0, 10), version },
      ),
    });
    await q.refetch();
  }
}
