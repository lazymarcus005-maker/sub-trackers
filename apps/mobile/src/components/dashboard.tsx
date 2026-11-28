import { AppText } from './ui';
import { Link, router } from 'expo-router';
import { TextInput, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';
import { formatMinorMoney } from '@subtrackers/domain';
import { useOverview, useRecurring, useOccurrences, useInsights } from '../api/queries';
import { useTheme } from '../theme/theme';
import { useI18n } from '../i18n/i18n';
import { Badge, Button, Card, EmptyState, Label, Page, ServiceInitialAvatar, Skeleton } from './ui';
function Stat({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Card style={{ flex: 1, minWidth: 140 }}>
      <AppText style={{ color: colors.muted }}>{label}</AppText>
      {onPress ? (
        <AppText
          accessibilityRole="button"
          onPress={onPress}
          style={{
            minHeight: 44,
            color: colors.text,
            fontSize: 20,
            fontWeight: '800',
            textAlignVertical: 'center',
          }}
        >
          {value}
        </AppText>
      ) : (
        <AppText style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>{value}</AppText>
      )}
    </Card>
  );
}
export function HomeScreen() {
  const { colors } = useTheme();
  const { t, language } = useI18n();
  const q = useOverview();
  const [upcomingDays, setUpcomingDays] = useState<7 | 30>(7);
  const todayDate = new Date().toISOString().slice(0, 10);
  const horizon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const upcomingQuery = useOccurrences(todayDate, horizon);
  const upcomingItems = (
    (upcomingQuery.data as { items?: Record<string, unknown>[] } | undefined)?.items ?? []
  )
    .filter(
      (item) =>
        String(item.dueDate ?? '') >= todayDate &&
        String(item.dueDate ?? '') <=
          new Date(Date.now() + upcomingDays * 86_400_000).toISOString().slice(0, 10),
    )
    .filter((item) => !['paid', 'skipped'].includes(String(item.status)));
  const data = q.data as Record<string, unknown> | undefined;
  const currency = String(data?.reportingCurrency ?? 'THB');
  const fmt = (v: unknown) =>
    typeof v === 'string' || typeof v === 'number'
      ? formatMinorMoney(String(v), currency, language === 'th' ? 'th-TH' : 'en-US')
      : '—';
  const upcoming = data?.upcoming7Days as
    { count?: number; totalMinor?: string; unknownCount?: number } | undefined;
  return (
    <Page
      title={t('home')}
      right={
        <Button
          title="⚙"
          accessibilityLabel={t('settings')}
          variant="secondary"
          onPress={() => router.push('/settings/preferences')}
        />
      }
    >
      {q.isError ? (
        <Card>
          <AppText>{t('loadError')}</AppText>
          <Button title={t('retry')} onPress={() => void q.refetch()} />
        </Card>
      ) : null}
      {q.isLoading ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : null}
      <View style={{ backgroundColor: colors.heroSurface, borderRadius: 24, padding: 24, gap: 8 }}>
        <AppText style={{ color: colors.heroText }}>{t('monthly')}</AppText>
        <AppText
          accessibilityLabel={`${t('monthly')} ${fmt(data?.normalizedMonthlyMinor)}`}
          style={{ color: colors.heroText, fontSize: 36, lineHeight: 44, fontWeight: '800' }}
        >
          {fmt(data?.normalizedMonthlyMinor)}
        </AppText>
        <AppText style={{ color: '#FFFFFF' }}>
          {t('annualized')}: {fmt(data?.annualizedMinor)}
        </AppText>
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
      {typeof data?.overdueCount === 'number' && data.overdueCount > 0 ? (
        <Card>
          <Badge label={`${t('overdue')}: ${data?.overdueCount}`} tone="warning" />
          <AppText>{fmt(data?.olderOverdueMinor)}</AppText>
        </Card>
      ) : null}
      <Card>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <Label>{t('upcoming')}</Label>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[7, 30].map((days) => (
              <Button
                key={days}
                title={t(days === 7 ? '7d' : '30d')}
                variant={upcomingDays === days ? 'primary' : 'secondary'}
                onPress={() => setUpcomingDays(days as 7 | 30)}
              />
            ))}
          </View>
        </View>
        {upcomingQuery.isLoading ? (
          <Skeleton />
        ) : upcomingQuery.isError ? (
          <View>
            <AppText>{t('loadError')}</AppText>
            <Button title={t('retry')} onPress={() => void upcomingQuery.refetch()} />
          </View>
        ) : (
          <Badge label={`${upcomingItems.length} ${t('items')}`} />
        )}
        {upcomingItems.map((item) => (
          <Button
            key={String(item.id)}
            variant="secondary"
            title={`${String(item.dueDate)} · ${String(item.definitionName ?? t('recurring'))} · ${item.expectedAmountMinor == null ? t('unknown') : formatMinorMoney(String(item.expectedAmountMinor), String(item.currency ?? currency), language === 'th' ? 'th-TH' : 'en-US')}`}
            onPress={() =>
              router.push({
                pathname: '/recurring/[id]',
                params: { id: String(item.definitionId) },
              })
            }
          />
        ))}
        {!upcomingQuery.isLoading && !upcomingQuery.isError && upcomingItems.length === 0 ? (
          <AppText>{t('noUpcoming')}</AppText>
        ) : null}
        {typeof upcoming?.unknownCount === 'number' && upcoming.unknownCount > 0 ? (
          <AppText>
            {upcoming?.unknownCount} {t('unknownCount')}
          </AppText>
        ) : null}
      </Card>
      <Card>
        <Label>{t('Active items')}</Label>
        <AppText style={{ fontSize: 24, fontWeight: '700' }}>
          {String(data?.activeDefinitionCount ?? '—')}
        </AppText>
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
  const [sortBy, setSortBy] = useState<'due' | 'name' | 'amount'>('due');
  const data = q.data as
    { items?: Record<string, unknown>[]; reportingCurrency?: string } | undefined;
  const visibleItems = [...(data?.items ?? [])]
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
    .sort((a, b) =>
      sortBy === 'name'
        ? String(a.name ?? '').localeCompare(String(b.name ?? ''))
        : sortBy === 'amount'
          ? BigInt(String(a.normalizedMonthlyMinor ?? '-1')) <
            BigInt(String(b.normalizedMonthlyMinor ?? '-1'))
            ? -1
            : BigInt(String(a.normalizedMonthlyMinor ?? '-1')) >
                BigInt(String(b.normalizedMonthlyMinor ?? '-1'))
              ? 1
              : 0
          : String(a.nextDueDate ?? a.firstDueDate ?? '').localeCompare(
              String(b.nextDueDate ?? b.firstDueDate ?? ''),
            ),
    );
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
          accessibilityLabel={t('Filter by category')}
          placeholder={t('Category')}
          value={categoryFilter}
          onChangeText={setCategoryFilter}
          style={{ ...filterStyle(colors), flex: 1, minWidth: 140 }}
        />
        <TextInput
          accessibilityLabel={t('Filter by payment method')}
          placeholder={t('Payment method')}
          value={methodFilter}
          onChangeText={setMethodFilter}
          style={{ ...filterStyle(colors), flex: 1, minWidth: 140 }}
        />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Label>{t('Sort by')}</Label>
        {(
          [
            ['due', 'Next due'],
            ['name', 'Name'],
            ['amount', 'Normalized amount'],
          ] as const
        ).map(([value, title]) => (
          <Button
            key={value}
            title={t(title)}
            variant={sortBy === value ? 'primary' : 'secondary'}
            onPress={() => setSortBy(value)}
          />
        ))}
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
      {q.isError ? (
        <Card>
          <AppText>{t('loadError')}</AppText>
          <Button title={t('retry')} onPress={() => void q.refetch()} />
        </Card>
      ) : null}
      {width >= 768 ? (
        <View accessibilityRole="table" accessibilityLabel={t('Recurring items')}>
          <View
            accessibilityRole="row"
            accessibilityLabel={t('Recurring table headers')}
            style={{ flexDirection: 'row', gap: 4, padding: 10 }}
          >
            {['Name', 'Type', 'Amount', 'Cadence', 'Next due', 'Status', 'Action'].map((column) => (
              <AppText
                key={column}
                accessibilityRole="columnheader"
                style={{ flex: 1, fontWeight: '700' }}
              >
                {t(column)}
              </AppText>
            ))}
          </View>
          {visibleItems.map((item) => {
            const values = [
              String(item.name ?? '—'),
              t(String(item.type ?? '—')),
              item.expectedAmountMinor == null
                ? t('unknown')
                : formatMinorMoney(
                    String(item.expectedAmountMinor),
                    String(item.currency ?? data?.reportingCurrency ?? 'THB'),
                  ),
              t(String(item.cadenceUnit ?? '—')),
              String(item.nextDueDate ?? item.firstDueDate ?? '—'),
              t(String(item.status ?? '—')),
              t('Open'),
            ];
            const openDetail = () =>
              router.push({ pathname: '/recurring/[id]', params: { id: String(item.id) } });
            return (
              <View
                key={String(item.id)}
                accessibilityRole="row"
                accessibilityLabel={values.join(' · ')}
                style={{
                  flexDirection: 'row',
                  gap: 4,
                  alignItems: 'center',
                  padding: 10,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
              >
                {values.map((value, index) => (
                  <View
                    key={index}
                    accessibilityRole="cell"
                    accessibilityLabel={`${t(['Name', 'Type', 'Amount', 'Cadence', 'Next due', 'Status', 'Action'][index] ?? 'Action')}: ${value}`}
                    style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}
                  >
                    {index === 6 ? (
                      <Button title={value} variant="secondary" onPress={openDetail} />
                    ) : (
                      <AppText>{value}</AppText>
                    )}
                  </View>
                ))}
              </View>
            );
          })}
        </View>
      ) : (
        visibleItems.map((item) => (
          <Link
            key={String(item.id)}
            href={{ pathname: '/recurring/[id]', params: { id: String(item.id) } }}
            asChild
          >
            <Card
              accessibilityRole="button"
              accessibilityLabel={`${t('Name')}: ${String(item.name ?? '')}; ${t('Type')}: ${String(item.type ?? '')}; ${t('Amount')}: ${item.expectedAmountMinor == null ? t('unknown') : formatMinorMoney(String(item.expectedAmountMinor), String(item.currency ?? 'THB'))}; ${t('Next due')}: ${String(item.nextDueDate ?? item.firstDueDate ?? '—')}; ${t('Status')}: ${t(String(item.status ?? ''))}`}
              onPress={() =>
                router.push({ pathname: '/recurring/[id]', params: { id: String(item.id) } })
              }
            >
              <View
                style={{
                  flexDirection: listView ? 'column' : 'row',
                  alignItems: listView ? 'stretch' : 'center',
                  gap: 12,
                }}
              >
                <ServiceInitialAvatar name={String(item.name ?? '?')} />
                <View style={{ flex: 1 }}>
                  <Label>{String(item.name ?? '')}</Label>
                  <AppText style={{ color: colors.muted }}>
                    {String(item.type ?? '')} · {String(item.cadenceUnit ?? '')}
                  </AppText>
                </View>
                <AppText style={{ fontWeight: '700' }}>
                  {item.expectedAmountMinor
                    ? formatMinorMoney(
                        String(item.expectedAmountMinor),
                        String(item.currency ?? data?.reportingCurrency ?? 'THB'),
                      )
                    : t('unknown')}
                </AppText>
                {listView ? (
                  <AppText style={{ color: colors.muted }}>
                    {String(item.cadenceUnit ?? '')} ·{' '}
                    {String(item.nextDueDate ?? item.firstDueDate ?? '—')} ·{' '}
                    {String(item.categoryName ?? '—')} · {String(item.paymentMethodName ?? '—')}
                  </AppText>
                ) : null}
              </View>
              <AppText>
                {t('dueDate')}: {String(item.nextDueDate ?? item.firstDueDate ?? '—')}
              </AppText>
              <Badge label={String(item.status ?? t('scheduled'))} />
            </Card>
          </Link>
        ))
      )}
      {!q.isLoading && !q.isError && !data?.items?.length ? (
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
function categoryShare(items: Record<string, unknown>[], amount: unknown, unknownLabel: string) {
  const amounts = items.map((item) => item.amountMinor);
  if (amount == null || amounts.some((value) => value == null)) return unknownLabel;
  const total = amounts.reduce<bigint>((sum, value) => sum + BigInt(String(value)), 0n);
  if (total === 0n) return '—';
  const numerator = (BigInt(String(amount)) * 10000n) / total;
  return `${numerator / 100n}.${String(numerator % 100n).padStart(2, '0')}%`;
}
export function CalendarScreen() {
  const { t, language } = useI18n();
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
  const dateFor = (day: number) =>
    `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const agenda = items.filter((item) => String(item.dueDate).slice(0, 10) === selected);
  const countFor = (date: string) =>
    items.filter((item) => String(item.dueDate).slice(0, 10) === date);
  const statusCountFor = (date: string) =>
    countFor(date)
      .map((item) => String(item.status ?? 'scheduled'))
      .reduce<Record<string, number>>((counts, status) => {
        counts[status] = (counts[status] ?? 0) + 1;
        return counts;
      }, {});
  const monthLabel = new Intl.DateTimeFormat(language === 'th' ? 'th-TH' : 'en-US', {
    month: 'long',
    year: 'numeric',
  }).format(month);
  return (
    <Page title={t('calendar')}>
      <View style={{ flexDirection: width >= 768 ? 'row' : 'column', gap: 16 }}>
        {q.isError ? (
          <Card>
            <AppText>{t('loadError')}</AppText>
            <Button title={t('retry')} onPress={() => void q.refetch()} />
          </Card>
        ) : null}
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
              <AppText
                key={`${day}-${index}`}
                accessibilityRole="header"
                style={{ width: '14.28%', textAlign: 'center', paddingVertical: 8 }}
              >
                {day}
              </AppText>
            ))}
            {dayCells.map((day, index) =>
              day === null ? (
                <View key={`blank-${index}`} style={{ width: '14.28%', minHeight: 48 }} />
              ) : (
                <Button
                  key={day}
                  title={`${day}${countFor(dateFor(day)).length ? ` · ${countFor(dateFor(day)).length}` : ''}`}
                  accessibilityLabel={`${dateFor(day)}, ${countFor(dateFor(day)).length} items, ${Object.entries(
                    statusCountFor(dateFor(day)),
                  )
                    .map(([status, count]) => `${status} ${count}`)
                    .join(', ')}`}
                  variant={selected === dateFor(day) ? 'primary' : 'secondary'}
                  onPress={() => setSelected(dateFor(day))}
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
          {!q.isError && agenda.length ? (
            agenda.map((item) => (
              <Button
                key={String(item.id)}
                variant="secondary"
                accessibilityLabel={`${String(item.definitionName ?? t('recurring'))}, ${String(item.status ?? t('scheduled'))}`}
                title={`${String(item.definitionName ?? t('recurring'))} · ${t(String(item.status ?? 'scheduled'))} · ${item.expectedAmountMinor == null ? t('unknown') : formatMinorMoney(String(item.expectedAmountMinor), String(item.currency ?? 'THB'), language === 'th' ? 'th-TH' : 'en-US')}`}
                onPress={() =>
                  router.push({
                    pathname: '/recurring/[id]',
                    params: { id: String(item.definitionId) },
                  })
                }
              />
            ))
          ) : !q.isError ? (
            <EmptyState title={t('empty')} />
          ) : null}
          <AppText accessibilityLabel={t('Calendar agenda list alternative')}>
            {t('All dates and statuses are also listed here.')}
          </AppText>
        </Card>
      </View>
    </Page>
  );
}
export function InsightsScreen() {
  const { t, language } = useI18n();
  const { colors } = useTheme();
  const [showCategoryTable, setShowCategoryTable] = useState(false);
  const [showMonthlyTable, setShowMonthlyTable] = useState(false);
  const month = new Date().toISOString().slice(0, 7);
  const q = useInsights(`${month}`, month);
  const data = q.data as Record<string, unknown> | undefined;
  const currency = String(data?.reportingCurrency ?? 'THB');
  const money = (value: unknown) =>
    value == null
      ? t('unknown')
      : formatMinorMoney(String(value), currency, language === 'th' ? 'th-TH' : 'en-US');
  const categories = (data?.categoryDistribution as Record<string, unknown>[] | undefined) ?? [];
  const months = (data?.monthlyActualVsProjected as Record<string, unknown>[] | undefined) ?? [];
  const paymentMethods = (data?.paymentMethodTotals as Record<string, unknown>[] | undefined) ?? [];
  return (
    <Page title={t('insights')}>
      {q.isError ? (
        <Card>
          <AppText>{t('loadError')}</AppText>
          <Button title={t('retry')} onPress={() => void q.refetch()} />
        </Card>
      ) : null}
      <Card>
        <Label>
          {t('Category distribution')} · {currency}
        </Label>
        {categories.map((x, i) => (
          <View key={i} style={{ paddingVertical: 8 }}>
            <AppText style={{ color: colors.text }}>
              {String(x.category ?? t('unknown'))} · {money(x.amountMinor)}
            </AppText>
          </View>
        ))}
        <Button
          title={showCategoryTable ? t('hideTable') : t('viewTable')}
          variant="secondary"
          onPress={() => setShowCategoryTable(!showCategoryTable)}
        />
        {showCategoryTable ? (
          <View accessibilityRole="table">
            <View accessibilityRole="row">
              {['Category', 'Amount', 'Share'].map((x) => (
                <AppText key={x} accessibilityRole="columnheader" style={{ flex: 1 }}>
                  {t(x)}
                </AppText>
              ))}
            </View>
            {categories.map((x, i) => (
              <View key={i} accessibilityRole="row">
                <AppText accessibilityRole="cell" style={{ flex: 1 }}>
                  {String(x.category ?? t('unknown'))}
                </AppText>
                <AppText accessibilityRole="cell" style={{ flex: 1 }}>
                  {money(x.amountMinor)}
                </AppText>
                <AppText accessibilityRole="cell" style={{ flex: 1 }}>
                  {categoryShare(categories, x.amountMinor, t('unknown'))}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Card>
      <Card>
        <Label>{t('Actual vs Projected by month')}</Label>
        {months.map((x) => (
          <AppText key={String(x.month)}>
            {String(x.month)} · {t('actual')}: {money(x.actualMinor)} · {t('projected')}:{' '}
            {money(x.projectedMinor)}
          </AppText>
        ))}
        <Button
          title={showMonthlyTable ? t('hideTable') : t('viewTable')}
          variant="secondary"
          onPress={() => setShowMonthlyTable(!showMonthlyTable)}
        />
        {showMonthlyTable ? (
          <View accessibilityRole="table">
            <View accessibilityRole="row">
              {['Month', 'Actual', 'Projected'].map((x) => (
                <AppText key={x} accessibilityRole="columnheader" style={{ flex: 1 }}>
                  {t(x)}
                </AppText>
              ))}
            </View>
            {months.map((x) => (
              <View key={String(x.month)} accessibilityRole="row">
                <AppText accessibilityRole="cell" style={{ flex: 1 }}>
                  {String(x.month)}
                </AppText>
                <AppText accessibilityRole="cell" style={{ flex: 1 }}>
                  {money(x.actualMinor)}
                </AppText>
                <AppText accessibilityRole="cell" style={{ flex: 1 }}>
                  {money(x.projectedMinor)}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
      </Card>
      <Card>
        <Label>{t('Top expenses · projected')}</Label>
        {((data?.topExpensesByProjected as Record<string, unknown>[] | undefined) ?? []).map(
          (x) => (
            <AppText key={String(x.definitionId)}>
              {String(x.name)} · {money(x.amountMinor)}
            </AppText>
          ),
        )}
      </Card>
      <Card>
        <Label>{t('Payment method totals')}</Label>
        {paymentMethods.map((x, i) => (
          <AppText key={i}>
            {String(x.paymentMethodName ?? x.methodName ?? t('unknown'))} · {money(x.amountMinor)}
          </AppText>
        ))}
      </Card>
      <Card>
        <AppText>{t('noFx')}</AppText>
        <AppText>
          {data?.missingFxItems == null ? t('unknown') : String(data.missingFxItems)}{' '}
          {t('missingFx')} ·{' '}
          {data?.excludedUnknownItems == null ? t('unknown') : String(data.excludedUnknownItems)}{' '}
          {t('unknownCount')}
        </AppText>
        <AppText>
          {t('fxAsOf')}:{' '}
          {String((data?.fxMetadata as Record<string, unknown> | undefined)?.asOf ?? t('unknown'))}{' '}
          ·{' '}
          {String(
            (data?.fxMetadata as Record<string, unknown> | undefined)?.source ?? t('unknown'),
          )}
        </AppText>
      </Card>
    </Page>
  );
}
