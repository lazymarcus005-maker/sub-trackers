import { describe, expect, it } from 'vitest';
import {
  calculateAnalytics,
  type AnalyticsDefinition,
  type AnalyticsOccurrence,
  type AnalyticsTransaction,
} from '../index.js';

const ids = ['chatgpt', 'netflix', 'spotify', 'claude', 'icloud', 'internet'] as const;
const labels = ['ChatGPT', 'Netflix', 'Spotify', 'Claude', 'iCloud', 'Internet'] as const;
const amounts = [72000n, 41900n, 13900n, 72000n, 9900n, 79900n] as const;
const categories = [
  'AI & Software',
  'Entertainment',
  'Entertainment',
  'AI & Software',
  'Cloud Storage',
  'Utilities',
] as const;
function definitions(): AnalyticsDefinition[] {
  return ids.map((id, index) => ({
    id,
    name: labels[index] ?? '',
    status: 'active',
    type: 'subscription',
    firstDueDate: '2026-11-01',
    scheduleOriginDate: '2026-11-01',
    anchorDay: 1,
    anchorIsMonthEnd: false,
    cadenceUnit: 'monthly',
    currency: 'THB',
    amountMode: 'fixed',
    expectedAmountMinor: amounts[index] ?? 0n,
    categoryId: categories[index] ?? null,
    categoryName: categories[index] ?? null,
    paymentMethodId: 'card',
    paymentMethodName: 'Visa',
  }));
}
function occurrences(): AnalyticsOccurrence[] {
  return ids.map((id, index) => ({
    id: `occ-${id}`,
    definitionId: id,
    dueDate: '2026-11-05',
    currency: 'THB',
    expectedAmountMinor: amounts[index] ?? 0n,
    settledAt: index === 0 ? null : '2026-11-05T00:00:00Z',
    skippedAt: null,
    transactions: index === 0 ? [] : [{ signedAmountMinor: amounts[index] ?? 0n }],
  }));
}
function transactions(): AnalyticsTransaction[] {
  return ids.slice(1).map((id, index) => ({
    id: `tx-${id}`,
    definitionId: id,
    paidDate: '2026-11-05',
    currency: 'THB',
    signedAmountMinor: amounts[index + 1] ?? 0n,
    signedReportingAmountMinor: amounts[index + 1] ?? 0n,
    categoryName: categories[index + 1] ?? 'Other',
    paymentMethodId: 'visa',
    paymentMethodName: 'Visa',
  }));
}
const fixture = (overrides: Partial<Parameters<typeof calculateAnalytics>[0]> = {}) =>
  calculateAnalytics({
    definitions: definitions(),
    occurrences: occurrences(),
    transactions: transactions(),
    quotes: [],
    reportingCurrency: 'THB',
    todayLocal: '2026-11-01',
    selectedMonth: '2026-11',
    ...overrides,
  });

describe('normalized analytics and the canonical THB fixture', () => {
  it('matches monthly, annualized, categories, actual and remaining November totals exactly', () => {
    const result = fixture();
    expect(result.normalizedMonthlyMinor).toBe(289600n);
    expect(result.annualizedMinor).toBe(3475200n);
    expect(result.actualPaidMinor).toBe(217600n);
    expect(result.remainingScheduledMinor).toBe(72000n);
    expect(
      Object.fromEntries(
        result.categoryDistribution.map((item) => [item.category, item.amountMinor]),
      ),
    ).toEqual({
      'AI & Software': 144000n,
      Entertainment: 55800n,
      'Cloud Storage': 9900n,
      Utilities: 79900n,
    });
    expect(result.upcoming7Days).toMatchObject({ count: 1, totalMinor: 72000n });
    expect(result.forecastMinor).toBe(72000n);
  });
  it('excludes paused, cancelled, trial, unknown and exhausted finite obligations from run-rate', () => {
    const items = definitions();
    items[0] = { ...items[0]!, status: 'paused' };
    items[1] = { ...items[1]!, status: 'cancelled' };
    items[2] = { ...items[2]!, type: 'trial' };
    items[3] = { ...items[3]!, amountMode: 'unknown', expectedAmountMinor: null };
    items[4] = { ...items[4]!, type: 'installment', installmentCount: 2 };
    const none = occurrences().filter((item) => item.definitionId !== 'icloud');
    expect(fixture({ definitions: items, occurrences: none }).normalizedMonthlyMinor).toBe(79900n);
  });
  it('reports unknown and missing-FX separately while never treating missing rates as zero', () => {
    const defs = [
      { ...definitions()[0]!, currency: 'USD' },
      { ...definitions()[1]!, amountMode: 'unknown' as const, expectedAmountMinor: null },
    ];
    const occs: AnalyticsOccurrence[] = [
      { ...occurrences()[0]!, currency: 'USD' },
      { ...occurrences()[1]!, expectedAmountMinor: null, settledAt: null, transactions: [] },
    ];
    const result = fixture({
      definitions: defs,
      occurrences: occs,
      transactions: [],
      reportingCurrency: 'THB',
    });
    expect(result.normalizedMonthlyMinor).toBe(0n);
    expect(result.missingFxCount).toBeGreaterThan(0);
    expect(result.unknownAmountCount).toBe(1);
    expect(result.upcoming7Days).toMatchObject({
      unknownCount: 1,
      missingFxCount: 1,
      totalMinor: 0n,
    });
  });
  it('uses paidDate for net actuals and computes older overdue separately', () => {
    const defs = definitions().slice(0, 1);
    const occs: AnalyticsOccurrence[] = [
      {
        ...occurrences()[0]!,
        dueDate: '2026-10-01',
        transactions: [{ signedAmountMinor: 25000n }],
      },
      {
        ...occurrences()[1]!,
        dueDate: '2026-11-05',
        definitionId: 'chatgpt',
        expectedAmountMinor: 72000n,
        transactions: [],
      },
    ];
    const txs: AnalyticsTransaction[] = [
      {
        id: 't1',
        definitionId: 'chatgpt',
        paidDate: '2026-11-02',
        currency: 'THB',
        signedAmountMinor: 500n,
        signedReportingAmountMinor: 500n,
        paymentMethodId: null,
      },
      {
        id: 't2',
        definitionId: 'chatgpt',
        paidDate: '2026-10-30',
        currency: 'THB',
        signedAmountMinor: 1000n,
        signedReportingAmountMinor: 1000n,
        paymentMethodId: null,
      },
    ];
    const result = fixture({ definitions: defs, occurrences: occs, transactions: txs });
    expect(result.actualPaidMinor).toBe(500n);
    expect(result.olderOverdueMinor).toBe(47000n);
    expect(result.olderOverdueCount).toBe(1);
    expect(result.overdueCount).toBe(1);
    expect(result.paymentMethodTotals[0]?.amountMinor).toBe(500n);
    expect(result.topExpensesByActual[0]?.amountMinor).toBe(500n);
  });
  it('normalizes daily, weekly, quarterly, yearly, and custom cadence exactly with half-even division', () => {
    const set = definitions().slice(0, 1);
    const candidates: Array<Pick<AnalyticsDefinition, 'cadenceUnit'>> = [
      { cadenceUnit: 'daily' },
      { cadenceUnit: 'weekly' },
      { cadenceUnit: 'quarterly' },
      { cadenceUnit: 'yearly' },
    ];
    const values = candidates.map((cadence, i) => ({ ...set[0]!, id: `cadence-${i}`, ...cadence }));
    values.push({
      ...set[0]!,
      id: 'custom-day',
      cadenceUnit: 'custom',
      customIntervalValue: 2,
      customIntervalUnit: 'day',
    });
    const expected = [2190000n, 312000n, 24000n, 6000n, 1095000n];
    values.forEach((definition, index) =>
      expect(fixture({ definitions: [definition], occurrences: [] }).normalizedMonthlyMinor).toBe(
        expected[index],
      ),
    );
  });
});
