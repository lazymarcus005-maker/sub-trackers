import { Temporal } from '@js-temporal/polyfill';
import { latestFxQuote, resolveFx, roundRationalHalfEven, type FxQuote } from './fx.js';
import type { RecurrenceDefinition } from './recurrence.js';
import { deriveOccurrenceState, type OccurrenceForStatus } from './occurrence-status.js';

export interface AnalyticsDefinition extends RecurrenceDefinition {
  name: string;
  categoryId: string | null;
  categoryName?: string | null;
  paymentMethodId: string | null;
  paymentMethodName?: string | null;
  currency: string;
  expectedAmountMinor: bigint | null;
  amountMode: 'fixed' | 'estimated' | 'unknown';
  annualFrequency?: { numerator: bigint; denominator: bigint };
}
export interface AnalyticsOccurrence extends Omit<OccurrenceForStatus, 'transactions'> {
  id: string;
  definitionId: string;
  dueDate: string;
  currency: string;
  expectedAmountMinor: bigint | null;
  settledAt: string | null;
  skippedAt: string | null;
  transactions: readonly { signedAmountMinor: bigint }[];
}
export interface AnalyticsTransaction {
  id: string;
  definitionId: string;
  paidDate: string;
  currency: string;
  signedAmountMinor: bigint;
  signedReportingAmountMinor: bigint | null;
  categoryName?: string | null;
  paymentMethodId?: string | null;
  paymentMethodName?: string | null;
}
export interface AnalyticsInput {
  definitions: readonly AnalyticsDefinition[];
  occurrences: readonly AnalyticsOccurrence[];
  transactions: readonly AnalyticsTransaction[];
  quotes: readonly FxQuote[];
  reportingCurrency: string;
  todayLocal: string;
  selectedMonth: string;
}
export interface AnalyticsResult {
  reportingCurrency: string;
  normalizedMonthlyMinor: bigint;
  annualizedMinor: bigint;
  actualPaidMinor: bigint;
  remainingScheduledMinor: bigint;
  olderOverdueMinor: bigint;
  olderOverdueCount: number;
  overdueCount: number;
  upcoming7Days: {
    count: number;
    totalMinor: bigint;
    unknownCount: number;
    missingFxCount: number;
  };
  upcoming30Days: {
    count: number;
    totalMinor: bigint;
    unknownCount: number;
    missingFxCount: number;
  };
  unknownAmountCount: number;
  missingFxCount: number;
  forecastMinor: bigint;
  categoryDistribution: Array<{ category: string; amountMinor: bigint }>;
  paymentMethodTotals: Array<{
    paymentMethodId: string | null;
    paymentMethodName: string;
    amountMinor: bigint;
  }>;
  topExpensesByActual: Array<{ transactionId: string; amountMinor: bigint; name: string }>;
  topExpensesByProjected: Array<{ definitionId: string; amountMinor: bigint; name: string }>;
}

function monthBounds(selectedMonth: string): {
  start: Temporal.PlainDate;
  end: Temporal.PlainDate;
} {
  if (!/^\d{4}-\d{2}$/.test(selectedMonth)) throw new RangeError('selectedMonth must be YYYY-MM');
  const start = Temporal.PlainDate.from(`${selectedMonth}-01`);
  return { start, end: start.add({ months: 1 }).subtract({ days: 1 }) };
}
function annualFrequency(definition: AnalyticsDefinition): {
  numerator: bigint;
  denominator: bigint;
} {
  if (definition.annualFrequency) return definition.annualFrequency;
  switch (definition.cadenceUnit) {
    case 'daily':
      return { numerator: 365n, denominator: 1n };
    case 'weekly':
      return { numerator: 52n, denominator: 1n };
    case 'monthly':
      return { numerator: 12n, denominator: 1n };
    case 'quarterly':
      return { numerator: 4n, denominator: 1n };
    case 'yearly':
      return { numerator: 1n, denominator: 1n };
    case 'custom': {
      const n = BigInt(definition.customIntervalValue ?? 1);
      switch (definition.customIntervalUnit) {
        case 'day':
          return { numerator: 365n, denominator: n };
        case 'week':
          return { numerator: 52n, denominator: n };
        case 'month':
          return { numerator: 12n, denominator: n };
        case 'year':
          return { numerator: 1n, denominator: n };
        default:
          throw new RangeError('Custom cadence interval is incomplete');
      }
    }
  }
}
function convert(
  amount: bigint,
  currency: string,
  reportingCurrency: string,
  quotes: readonly FxQuote[],
  asOf: string,
) {
  const quote = latestFxQuote(quotes, currency, reportingCurrency, asOf);
  return resolveFx(amount, currency, reportingCurrency, quote, asOf);
}
function addTo(map: Map<string, bigint>, key: string, amount: bigint): void {
  map.set(key, (map.get(key) ?? 0n) + amount);
}

export function calculateAnalytics(input: AnalyticsInput): AnalyticsResult {
  const today = Temporal.PlainDate.from(input.todayLocal);
  const { start, end } = monthBounds(input.selectedMonth);
  let normalizedMonthlyMinor = 0n,
    actualPaidMinor = 0n,
    remainingScheduledMinor = 0n,
    olderOverdueMinor = 0n;
  let olderOverdueCount = 0,
    overdueCount = 0,
    unknownAmountCount = 0,
    forecastMinor = 0n;
  const missingFxIds = new Set<string>();
  const projectedByCategory = new Map<string, bigint>();
  const projectedByDefinition: AnalyticsResult['topExpensesByProjected'] = [];
  for (const definition of input.definitions) {
    if (
      definition.status !== 'active' ||
      definition.type === 'trial' ||
      definition.amountMode === 'unknown' ||
      definition.expectedAmountMinor === null
    )
      continue;
    const finite =
      definition.type === 'installment' ||
      definition.type === 'annual_contract' ||
      definition.installmentCount != null ||
      definition.contractEndDate != null;
    const hasFuture = input.occurrences.some((occurrence) => {
      if (
        occurrence.definitionId !== definition.id ||
        occurrence.skippedAt !== null ||
        occurrence.dueDate < input.todayLocal
      )
        return false;
      const state = deriveOccurrenceState(occurrence, input.todayLocal);
      return state.status !== 'paid' && state.status !== 'skipped';
    });
    if (finite && !hasFuture) continue;
    const converted = convert(
      definition.expectedAmountMinor,
      definition.currency,
      input.reportingCurrency,
      input.quotes,
      input.todayLocal,
    );
    if (converted.status === 'missing') {
      missingFxIds.add(`definition:${definition.id}`);
      continue;
    }
    const frequency = annualFrequency(definition);
    const monthly = roundRationalHalfEven(
      converted.amountMinor * frequency.numerator,
      12n * frequency.denominator,
    );
    normalizedMonthlyMinor += monthly;
    const category = definition.categoryName ?? 'Uncategorized';
    addTo(projectedByCategory, category, monthly);
    projectedByDefinition.push({
      definitionId: definition.id,
      amountMinor: monthly,
      name: definition.name,
    });
  }
  for (const transaction of input.transactions) {
    if (transaction.paidDate >= start.toString() && transaction.paidDate <= end.toString()) {
      if (transaction.signedReportingAmountMinor !== null)
        actualPaidMinor += transaction.signedReportingAmountMinor;
      else {
        const converted = convert(
          transaction.signedAmountMinor,
          transaction.currency,
          input.reportingCurrency,
          input.quotes,
          transaction.paidDate,
        );
        if (converted.status === 'converted') actualPaidMinor += converted.amountMinor;
        else missingFxIds.add(`transaction:${transaction.id}`);
      }
    }
  }
  const upcoming = (days: number) => {
    const last = today.add({ days });
    let count = 0,
      totalMinor = 0n,
      unknownCount = 0,
      missingCount = 0;
    for (const occurrence of input.occurrences) {
      const due = Temporal.PlainDate.from(occurrence.dueDate);
      if (
        Temporal.PlainDate.compare(due, today) < 0 ||
        Temporal.PlainDate.compare(due, last) > 0 ||
        occurrence.skippedAt !== null
      )
        continue;
      const state = deriveOccurrenceState(occurrence, input.todayLocal);
      if (!['scheduled', 'partial'].includes(state.status)) continue;
      count++;
      if (occurrence.expectedAmountMinor === null || state.outstandingMinor === null) {
        unknownCount++;
        continue;
      }
      const converted = convert(
        state.outstandingMinor,
        occurrence.currency,
        input.reportingCurrency,
        input.quotes,
        input.todayLocal,
      );
      if (converted.status === 'missing') {
        missingCount++;
        missingFxIds.add(`occurrence:${occurrence.id}`);
        continue;
      }
      totalMinor += converted.amountMinor;
    }
    return { count, totalMinor, unknownCount, missingFxCount: missingCount };
  };
  for (const occurrence of input.occurrences) {
    const state = deriveOccurrenceState(occurrence, input.todayLocal);
    if (state.status === 'overdue' || (state.status === 'partial' && state.isOverdue))
      overdueCount++;
    const due = Temporal.PlainDate.from(occurrence.dueDate);
    if (occurrence.expectedAmountMinor === null) {
      if (
        state.status !== 'paid' &&
        state.status !== 'skipped' &&
        Temporal.PlainDate.compare(due, start) >= 0 &&
        Temporal.PlainDate.compare(due, end) <= 0
      )
        unknownAmountCount++;
      continue;
    }
    if (
      state.outstandingMinor === null ||
      state.outstandingMinor <= 0n ||
      state.status === 'skipped' ||
      state.status === 'paid'
    )
      continue;
    if (Temporal.PlainDate.compare(due, start) >= 0 && Temporal.PlainDate.compare(due, end) <= 0) {
      const forecast = convert(
        state.outstandingMinor,
        occurrence.currency,
        input.reportingCurrency,
        input.quotes,
        input.todayLocal,
      );
      if (forecast.status === 'converted') forecastMinor += forecast.amountMinor;
      else missingFxIds.add(`occurrence:${occurrence.id}`);
    }
    if (Temporal.PlainDate.compare(due, start) >= 0 && Temporal.PlainDate.compare(due, end) <= 0) {
      const converted = convert(
        state.outstandingMinor,
        occurrence.currency,
        input.reportingCurrency,
        input.quotes,
        input.todayLocal,
      );
      if (converted.status === 'missing') missingFxIds.add(`occurrence:${occurrence.id}`);
      else remainingScheduledMinor += converted.amountMinor;
    } else if (
      Temporal.PlainDate.compare(due, start) < 0 &&
      Temporal.PlainDate.compare(due, today) < 0
    ) {
      const converted = convert(
        state.outstandingMinor,
        occurrence.currency,
        input.reportingCurrency,
        input.quotes,
        input.todayLocal,
      );
      if (converted.status === 'missing') missingFxIds.add(`occurrence:${occurrence.id}`);
      else {
        olderOverdueMinor += converted.amountMinor;
        olderOverdueCount++;
      }
    }
  }
  const upcoming7Days = upcoming(7),
    upcoming30Days = upcoming(30);
  const methods = new Map<string, { name: string; total: bigint }>();
  for (const transaction of input.transactions) {
    if (transaction.paidDate < start.toString() || transaction.paidDate > end.toString()) continue;
    const key = transaction.paymentMethodId ?? 'none';
    const item = methods.get(key) ?? {
      name: transaction.paymentMethodName ?? 'Unspecified',
      total: 0n,
    };
    if (transaction.signedReportingAmountMinor !== null)
      item.total += transaction.signedReportingAmountMinor;
    else {
      const converted = convert(
        transaction.signedAmountMinor,
        transaction.currency,
        input.reportingCurrency,
        input.quotes,
        transaction.paidDate,
      );
      if (converted.status === 'converted') item.total += converted.amountMinor;
    }
    methods.set(key, item);
  }
  const topExpensesByActual = input.transactions
    .filter(
      (transaction) =>
        transaction.paidDate >= start.toString() && transaction.paidDate <= end.toString(),
    )
    .flatMap((transaction) => {
      const converted =
        transaction.signedReportingAmountMinor === null
          ? convert(
              transaction.signedAmountMinor,
              transaction.currency,
              input.reportingCurrency,
              input.quotes,
              transaction.paidDate,
            )
          : null;
      const amountMinor =
        transaction.signedReportingAmountMinor ??
        (converted?.status === 'converted' ? converted.amountMinor : null);
      return amountMinor === null
        ? []
        : [
            {
              transactionId: transaction.id,
              amountMinor,
              name: transaction.categoryName ?? 'Transaction',
            },
          ];
    })
    .sort((left, right) =>
      left.amountMinor === right.amountMinor ? 0 : left.amountMinor > right.amountMinor ? -1 : 1,
    )
    .slice(0, 5);
  projectedByDefinition.sort((left, right) =>
    left.amountMinor === right.amountMinor ? 0 : left.amountMinor > right.amountMinor ? -1 : 1,
  );
  return {
    reportingCurrency: input.reportingCurrency,
    normalizedMonthlyMinor,
    annualizedMinor: normalizedMonthlyMinor * 12n,
    actualPaidMinor,
    remainingScheduledMinor,
    olderOverdueMinor,
    olderOverdueCount,
    overdueCount,
    upcoming7Days,
    upcoming30Days,
    unknownAmountCount,
    missingFxCount: missingFxIds.size,
    forecastMinor,
    categoryDistribution: [...projectedByCategory].map(([category, amountMinor]) => ({
      category,
      amountMinor,
    })),
    paymentMethodTotals: [...methods].map(([key, value]) => ({
      paymentMethodId: key === 'none' ? null : key,
      paymentMethodName: value.name,
      amountMinor: value.total,
    })),
    topExpensesByActual,
    topExpensesByProjected: projectedByDefinition.slice(0, 5),
  };
}
