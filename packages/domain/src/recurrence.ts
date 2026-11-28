import { Temporal } from '@js-temporal/polyfill';
import type { Clock } from './clock.js';

export type CadenceUnit = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';
export type RecurringType =
  | 'subscription'
  | 'fixed_recurring'
  | 'variable_recurring'
  | 'installment'
  | 'annual_contract'
  | 'usage_based'
  | 'trial';
export type DefinitionStatus = 'active' | 'paused' | 'cancelled' | 'archived';

export interface RecurrenceDefinition {
  id: string;
  type: RecurringType;
  status: DefinitionStatus;
  firstDueDate: string;
  scheduleOriginDate: string;
  anchorDay: number;
  anchorIsMonthEnd: boolean;
  cadenceUnit: CadenceUnit;
  customIntervalValue?: number | null;
  customIntervalUnit?: IntervalUnit | null;
  installmentCount?: number | null;
  contractEndDate?: string | null;
  pausedFromDate?: string | null;
  cancelledFromDate?: string | null;
}
export interface ScheduledOccurrence {
  definitionId: string;
  dueDate: string;
  sequence: number;
  uniquenessKey: string;
}
export interface ScheduleQuery {
  fromDate: string;
  toDate?: string;
  clock: Clock;
  maxRangeMonths?: number;
}

function monthsPerStep(definition: RecurrenceDefinition): number | null {
  if (definition.cadenceUnit === 'monthly') return 1;
  if (definition.cadenceUnit === 'quarterly') return 3;
  if (definition.cadenceUnit === 'yearly') return 12;
  if (
    definition.cadenceUnit === 'custom' &&
    ['month', 'year'].includes(definition.customIntervalUnit ?? '')
  ) {
    return (
      (definition.customIntervalValue ?? 1) * (definition.customIntervalUnit === 'year' ? 12 : 1)
    );
  }
  return null;
}
function stepDay(definition: RecurrenceDefinition, index: number): Temporal.PlainDate {
  const origin = Temporal.PlainDate.from(definition.scheduleOriginDate);
  const cadence = definition.cadenceUnit;
  const customValue = definition.customIntervalValue ?? 1;
  if (cadence === 'daily') return origin.add({ days: index });
  if (cadence === 'weekly') return origin.add({ weeks: index });
  if (cadence === 'custom' && definition.customIntervalUnit === 'day')
    return origin.add({ days: index * customValue });
  if (cadence === 'custom' && definition.customIntervalUnit === 'week')
    return origin.add({ weeks: index * customValue });
  const monthStep = monthsPerStep(definition);
  if (monthStep !== null) {
    const monthAnchor = origin.with({ day: 1 }).add({ months: index * monthStep });
    const anchorDay = definition.anchorIsMonthEnd
      ? monthAnchor.daysInMonth
      : Math.min(definition.anchorDay, monthAnchor.daysInMonth);
    return monthAnchor.with({ day: anchorDay });
  }
  throw new RangeError('Custom recurrence requires a valid interval unit and positive interval');
}

function initialIndex(definition: RecurrenceDefinition, from: Temporal.PlainDate): number {
  const origin = Temporal.PlainDate.from(definition.scheduleOriginDate);
  if (Temporal.PlainDate.compare(from, origin) <= 0) return 0;
  const interval = definition.cadenceUnit === 'custom' ? (definition.customIntervalValue ?? 1) : 1;
  if (
    definition.cadenceUnit === 'daily' ||
    (definition.cadenceUnit === 'custom' && definition.customIntervalUnit === 'day')
  ) {
    return Math.max(0, Math.floor(origin.until(from, { largestUnit: 'days' }).days / interval) - 1);
  }
  if (
    definition.cadenceUnit === 'weekly' ||
    (definition.cadenceUnit === 'custom' && definition.customIntervalUnit === 'week')
  ) {
    return Math.max(
      0,
      Math.floor(origin.until(from, { largestUnit: 'days' }).days / (7 * interval)) - 1,
    );
  }
  const monthStep = monthsPerStep(definition);
  if (monthStep !== null)
    return Math.max(
      0,
      Math.floor(origin.until(from, { largestUnit: 'months' }).months / monthStep) - 1,
    );
  return 0;
}

export function occurrenceAt(
  definition: RecurrenceDefinition,
  sequence: number,
): ScheduledOccurrence | null {
  if (!Number.isInteger(sequence) || sequence < 0)
    throw new RangeError('Sequence must be a nonnegative integer');
  if (
    !Number.isInteger(definition.anchorDay) ||
    definition.anchorDay < 1 ||
    definition.anchorDay > 31
  )
    throw new RangeError('Anchor day must be between 1 and 31');
  if (
    definition.cadenceUnit === 'custom' &&
    (!Number.isInteger(definition.customIntervalValue) ||
      (definition.customIntervalValue ?? 0) < 1 ||
      !definition.customIntervalUnit)
  )
    throw new RangeError('Custom cadence requires a positive interval and unit');
  if (definition.type === 'installment' && sequence >= (definition.installmentCount ?? 0))
    return null;
  const date = stepDay(definition, sequence);
  if (
    definition.contractEndDate &&
    Temporal.PlainDate.compare(date, definition.contractEndDate) > 0
  )
    return null;
  if (definition.pausedFromDate && Temporal.PlainDate.compare(date, definition.pausedFromDate) >= 0)
    return null;
  if (
    definition.cancelledFromDate &&
    Temporal.PlainDate.compare(date, definition.cancelledFromDate) >= 0
  )
    return null;
  const dueDate = date.toString();
  return {
    definitionId: definition.id,
    dueDate,
    sequence,
    uniquenessKey: `${definition.id}:${dueDate}`,
  };
}

export function generateOccurrences(
  definition: RecurrenceDefinition,
  query: ScheduleQuery,
): ScheduledOccurrence[] {
  const from = Temporal.PlainDate.from(query.fromDate);
  const to = query.toDate
    ? Temporal.PlainDate.from(query.toDate)
    : query.clock.todayPlainDate('UTC').add({ months: 18 });
  const maxMonths = query.maxRangeMonths ?? 36;
  if (Temporal.PlainDate.compare(to, from) < 0)
    throw new RangeError('toDate must not precede fromDate');
  if (Temporal.PlainDate.compare(to, from.add({ months: maxMonths })) > 0)
    throw new RangeError(`Occurrence query cannot exceed ${maxMonths} months`);
  const result: ScheduledOccurrence[] = [];
  const seen = new Set<string>();
  let sequence = initialIndex(definition, from);
  // A hard safety limit protects callers from malformed/unbounded schedules.
  for (let scanned = 0; scanned < 5000; scanned++, sequence++) {
    const occurrence = occurrenceAt(definition, sequence);
    if (occurrence === null) break;
    const dueDate = Temporal.PlainDate.from(occurrence.dueDate);
    if (Temporal.PlainDate.compare(dueDate, to) > 0) break;
    if (Temporal.PlainDate.compare(dueDate, from) >= 0 && !seen.has(occurrence.uniquenessKey)) {
      seen.add(occurrence.uniquenessKey);
      result.push(occurrence);
    }
  }
  return result;
}

export function rollingHorizon(
  today: Temporal.PlainDate,
  months = 18,
): { fromDate: string; toDate: string } {
  if (!Number.isInteger(months) || months < 1 || months > 36)
    throw new RangeError('Horizon must be 1–36 months');
  return { fromDate: today.toString(), toDate: today.add({ months }).toString() };
}

export function pauseDefinition(
  definition: RecurrenceDefinition,
  effectiveDate: string,
): RecurrenceDefinition {
  Temporal.PlainDate.from(effectiveDate);
  return { ...definition, status: 'paused', pausedFromDate: effectiveDate };
}
export function resumeDefinition(
  definition: RecurrenceDefinition,
  nextDueDate: string,
  anchorIsMonthEnd = false,
): RecurrenceDefinition {
  const next = Temporal.PlainDate.from(nextDueDate);
  return {
    ...definition,
    status: 'active',
    scheduleOriginDate: nextDueDate,
    anchorDay: next.day,
    anchorIsMonthEnd,
    pausedFromDate: null,
    cancelledFromDate: null,
  };
}
export function cancelDefinition(
  definition: RecurrenceDefinition,
  effectiveDate: string,
): RecurrenceDefinition {
  Temporal.PlainDate.from(effectiveDate);
  return { ...definition, status: 'cancelled', cancelledFromDate: effectiveDate };
}

export interface EditableOccurrence {
  dueDate: string;
  expectedAmountMinor: bigint | null;
  netPaidMinor: bigint;
  skipped: boolean;
}
export function applyFuturePriceChange<T extends EditableOccurrence>(
  items: readonly T[],
  effectiveDate: string,
  newAmountMinor: bigint | null,
): T[] {
  Temporal.PlainDate.from(effectiveDate);
  if (newAmountMinor !== null && newAmountMinor < 0n)
    throw new RangeError('Expected amount cannot be negative');
  return items.map((item) =>
    Temporal.PlainDate.compare(item.dueDate, effectiveDate) >= 0 &&
    item.netPaidMinor === 0n &&
    !item.skipped
      ? { ...item, expectedAmountMinor: newAmountMinor }
      : item,
  );
}
