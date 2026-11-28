import { Link, router } from 'expo-router';
import { Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';
import { formatMinorMoney } from '@subtrackers/domain';
import { useOverview, useRecurring, useOccurrences, useInsights } from '../api/queries';
import { useTheme } from '../theme/theme';
import { useI18n } from '../i18n/i18n';
import { useAppContext } from './query-provider';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  OfflineBanner,
  Page,
  ServiceInitialAvatar,
  Skeleton,
} from './ui';
function Stat({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Card style={{ flex: 1, minWidth: 140 }}>
      <Text style={{ color: colors.muted }}>{label}</Text>
      <Text onPress={onPress} style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>
        {value}
      </Text>
    </Card>
  );
}
export function HomeScreen() {
  const { colors } = useTheme();
  const { t, language } = useI18n();
  const { online } = useAppContext();
  const q = useOverview();
  const data = q.data as Record<string, unknown> | undefined;
  const currency = String(data?.reportingCurrency ?? 'THB');
  const fmt = (v: unknown) =>
    typeof v === 'string' || typeof v === 'number'
      ? formatMinorMoney(String(v), currency, language === 'th' ? 'th-TH' : 'en-US')
      : '—';
  const upcoming = data?.upcoming7Days as
    { count?: number; totalMinor?: string; unknownCount?: number } | undefined;
  return (
    <Page title={t('home')} right={<Link href="/settings/preferences">⚙</Link>}>
      <OfflineBanner offline={!online} pending={0} />
      {q.isLoading ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      <View style={{ backgroundColor: colors.heroSurface, borderRadius: 24, padding: 24, gap: 8 }}>
        <Text style={{ color: colors.heroText }}>{t('monthly')}</Text>
        <Text
          accessibilityLabel={`${t('monthly')} ${fmt(data?.normalizedMonthlyMinor)}`}
          style={{ color: colors.heroText, fontSize: 36, lineHeight: 44, fontWeight: '800' }}
        >
          {fmt(data?.normalizedMonthlyMinor)}
        </Text>
        <Text style={{ color: '#FFFFFF' }}>
          {t('annualized')}: {fmt(data?.annualizedMinor)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Stat
          label={t('actual')}
          value={fmt(data?.actualPaidMinor)}
          onPress={() => router.push('/payments')}
        />
        <Stat
          label={t('remaining')}
          value={fmt(data?.remainingScheduledMinor)}
          onPress={() => router.push('/(tabs)/recurring')}
        />
      </View>
      {Number(data?.overdueCount ?? 0) > 0 ? (
        <Card>
          <Badge label={`${t('overdue')}: ${data?.overdueCount}`} tone="warning" />
          <Text>{fmt(data?.olderOverdueMinor)}</Text>
        </Card>
      ) : null}
      <Card>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Label>{t('upcoming')} · 7 days</Label>
          <Badge label={`${upcoming?.count ?? 0} items`} />
        </View>
        <Text style={{ fontSize: 24, fontWeight: '700' }}>{fmt(upcoming?.totalMinor)}</Text>
        {Number(upcoming?.unknownCount ?? 0) > 0 ? (
          <Text>
            {upcoming?.unknownCount} {t('unknownCount')}
          </Text>
        ) : null}
      </Card>
      <Card>
        <Label>Active items</Label>
        <Text style={{ fontSize: 24, fontWeight: '700' }}>
          {String(data?.activeDefinitionCount ?? '—')}
        </Text>
      </Card>
      <Button title={t('quickAdd')} onPress={() => router.push('/recurring/new')} />
      <Button
        title={t('transactions')}
        variant="secondary"
        onPress={() => router.push('/payments')}
      />
    </Page>
  );
}
export function RecurringScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const q = useRecurring();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [listView, setListView] = useState(false);
  const data = q.data as
    { items?: Record<string, unknown>[]; reportingCurrency?: string } | undefined;
  return (
    <Page
      title={t('recurring')}
      right={<Button title="+ Add" onPress={() => router.push('/recurring/new')} />}
    >
      <TextInput
        accessibilityLabel={t('search')}
        placeholder={t('search')}
        value={search}
        onChangeText={setSearch}
        style={{
          minHeight: 48,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: 12,
          paddingHorizontal: 12,
          color: colors.text,
          backgroundColor: colors.surface,
        }}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <TextInput
          accessibilityLabel="Filter by category"
          placeholder="Category"
          value={categoryFilter}
          onChangeText={setCategoryFilter}
          style={{ ...filterStyle(colors), flex: 1, minWidth: 140 }}
        />
        <TextInput
          accessibilityLabel="Filter by payment method"
          placeholder="Payment method"
          value={methodFilter}
          onChangeText={setMethodFilter}
          style={{ ...filterStyle(colors), flex: 1, minWidth: 140 }}
        />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {['all', 'active', 'paused', 'cancelled'].map((value) => (
          <Button
            key={value}
            title={value}
            variant={statusFilter === value ? 'primary' : 'secondary'}
            onPress={() => setStatusFilter(value)}
          />
        ))}
        {['all', 'subscription', 'installment', 'variable_recurring', 'trial'].map((value) => (
          <Button
            key={value}
            title={value}
            variant={typeFilter === value ? 'primary' : 'secondary'}
            onPress={() => setTypeFilter(value)}
          />
        ))}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          title="Cards"
          variant={!listView ? 'primary' : 'secondary'}
          onPress={() => setListView(false)}
        />
        <Button
          title="List"
          variant={listView ? 'primary' : 'secondary'}
          onPress={() => setListView(true)}
        />
      </View>
      {width >= 768 ? (
        <Card>
          <Text accessibilityRole="header" style={{ fontWeight: '700' }}>
            Name · Type · Amount · Cadence · Next due · Status · Category · Method
          </Text>
        </Card>
      ) : null}
      {(data?.items ?? [])
        .filter(
          (item) =>
            String(item.name ?? '')
              .toLocaleLowerCase()
              .includes(search.toLocaleLowerCase()) &&
            (statusFilter === 'all' || item.status === statusFilter) &&
            (typeFilter === 'all' || item.type === typeFilter) &&
            String(item.categoryName ?? '')
              .toLocaleLowerCase()
              .includes(categoryFilter.toLocaleLowerCase()) &&
            String(item.paymentMethodName ?? '')
              .toLocaleLowerCase()
              .includes(methodFilter.toLocaleLowerCase()),
        )
        .map((item) => (
          <Link
            key={String(item.id)}
            href={{ pathname: '/recurring/[id]', params: { id: String(item.id) } }}
            asChild
          >
            <Card>
              <View
                style={{
                  flexDirection: listView || width >= 768 ? 'column' : 'row',
                  alignItems: listView || width >= 768 ? 'stretch' : 'center',
                  gap: 12,
                }}
              >
                <ServiceInitialAvatar name={String(item.name ?? '?')} />
                <View style={{ flex: 1 }}>
                  <Label>{String(item.name ?? '')}</Label>
                  <Text style={{ color: colors.muted }}>
                    {String(item.type ?? '')} · {String(item.cadenceUnit ?? '')}
                  </Text>
                </View>
                <Text style={{ fontWeight: '700' }}>
                  {item.expectedAmountMinor
                    ? formatMinorMoney(
                        String(item.expectedAmountMinor),
                        String(item.currency ?? data?.reportingCurrency ?? 'THB'),
                      )
                    : t('unknown')}
                </Text>
                {width >= 768 || listView ? (
                  <Text style={{ color: colors.muted }}>
                    {String(item.cadenceUnit ?? '')} ·{' '}
                    {String(item.nextDueDate ?? item.firstDueDate ?? '—')} ·{' '}
                    {String(item.categoryName ?? '—')} · {String(item.paymentMethodName ?? '—')}
                  </Text>
                ) : null}
              </View>
              <Text>
                {t('dueDate')}: {String(item.nextDueDate ?? item.firstDueDate ?? '—')}
              </Text>
              <Badge label={String(item.status ?? t('scheduled'))} />
            </Card>
          </Link>
        ))}
      {!q.isLoading && !data?.items?.length ? (
        <EmptyState title={t('empty')} action={() => router.push('/recurring/new')} />
      ) : null}
    </Page>
  );
}
function filterStyle(colors: ReturnType<typeof useTheme>['colors']) {
  return {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    color: colors.text,
    backgroundColor: colors.surface,
  } as const;
}
export function CalendarScreen() {
  const { t, language } = useI18n();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [month, setMonth] = useState(() => new Date());
  const [selected, setSelected] = useState(() => new Date().toISOString().slice(0, 10));
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const first = new Date(Date.UTC(year, monthIndex, 1)).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).toISOString().slice(0, 10);
  const q = useOccurrences(first, last);
  const items = (q.data as { items?: Record<string, unknown>[] } | undefined)?.items ?? [];
  const dayCells = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ];
  const agenda = items.filter((item) => String(item.dueDate).slice(0, 10) === selected);
  const monthLabel = new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', {
    month: 'long',
    year: 'numeric',
  }).format(month);
  return (
    <Page title={t('calendar')}>
      <View style={{ flexDirection: width >= 768 ? 'row' : 'column', gap: 16 }}>
        <Card style={{ flex: 1 }}>
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <Button
              title="‹"
              variant="secondary"
              accessibilityLabel="Previous month"
              onPress={() => setMonth(new Date(year, monthIndex - 1, 1))}
            />
            <Label>{monthLabel}</Label>
            <Button
              title="›"
              variant="secondary"
              accessibilityLabel="Next month"
              onPress={() => setMonth(new Date(year, monthIndex + 1, 1))}
            />
          </View>
          <Button
            title="Today"
            variant="secondary"
            onPress={() => {
              const today = new Date();
              setMonth(today);
              setSelected(today.toISOString().slice(0, 10));
            }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => (
              <Text
                key={`${day}-${index}`}
                accessibilityRole="header"
                style={{ width: '14.28%', textAlign: 'center', paddingVertical: 8 }}
              >
                {day}
              </Text>
            ))}
            {dayCells.map((day, index) =>
              day === null ? (
                <View key={`blank-${index}`} style={{ width: '14.28%', minHeight: 48 }} />
              ) : (
                <Button
                  key={day}
                  title={String(day)}
                  accessibilityLabel={`${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`}
                  variant={
                    selected ===
                    `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                      ? 'primary'
                      : 'secondary'
                  }
                  onPress={() =>
                    setSelected(
                      `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
                    )
                  }
                />
              ),
            )}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Badge label="Overdue" tone="warning" />
            <Badge label="Due" />
            <Badge label="Paid" tone="success" />
            <Badge label="Skipped" />
          </View>
        </Card>
        <Card style={{ flex: 1 }}>
          <Label>Agenda · {selected}</Label>
          {agenda.length ? (
            agenda.map((item) => (
              <Text key={String(item.id)} style={{ color: colors.text, paddingVertical: 10 }}>
                {String(item.definitionName ?? 'Recurring')} ·{' '}
                {String(item.status ?? t('scheduled'))} ·{' '}
                {String(item.expectedAmountMinor ?? t('unknown'))}
              </Text>
            ))
          ) : (
            <EmptyState title={t('empty')} />
          )}
          <Text accessibilityLabel="Calendar agenda list alternative">
            All dates and statuses are also listed here.
          </Text>
        </Card>
      </View>
    </Page>
  );
}
export function InsightsScreen() {
  const { t } = useI18n();
  const month = new Date().toISOString().slice(0, 7);
  const q = useInsights(`${month}`, month);
  const data = q.data as Record<string, unknown> | undefined;
  return (
    <Page title={t('insights')}>
      <Card>
        <Label>Category distribution · {String(data?.reportingCurrency ?? 'THB')}</Label>
        {((data?.categoryDistribution as Record<string, unknown>[] | undefined) ?? []).map(
          (x, i) => (
            <View key={i} style={{ paddingVertical: 8 }}>
              <Text>
                {String(x.category ?? 'Other')} · {String(x.amountMinor ?? '0')}
              </Text>
            </View>
          ),
        )}
        <Button title={t('viewTable')} variant="secondary" onPress={() => undefined} />
      </Card>
      <Card>
        <Label>Actual vs Projected by month</Label>
        {((data?.monthlyActualVsProjected as Record<string, unknown>[] | undefined) ?? []).map(
          (x) => (
            <Text key={String(x.month)}>
              {String(x.month)} · actual {String(x.actualMinor)} · projected{' '}
              {String(x.projectedMinor)}
            </Text>
          ),
        )}
        <Button title={t('viewTable')} variant="secondary" onPress={() => undefined} />
      </Card>
      <Card>
        <Label>Top expenses · projected</Label>
        {((data?.topExpensesByProjected as Record<string, unknown>[] | undefined) ?? []).map(
          (x) => (
            <Text key={String(x.definitionId)}>
              {String(x.name)} · {String(x.amountMinor)}
            </Text>
          ),
        )}
      </Card>
      <Card>
        <Text>{t('noFx')}</Text>
        <Text>
          {String(data?.missingFxItems ?? 0)} missing FX · {String(data?.excludedUnknownItems ?? 0)}{' '}
          {t('unknownCount')}
        </Text>
      </Card>
    </Page>
  );
}
