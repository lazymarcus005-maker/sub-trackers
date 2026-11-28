import { Temporal } from '@js-temporal/polyfill';

export type OccurrenceStatus = 'scheduled' | 'partial' | 'paid' | 'overdue' | 'skipped';
export interface PaymentLike {
  signedAmountMinor: bigint;
}
export interface OccurrenceForStatus {
  dueDate: string;
  expectedAmountMinor: bigint | null;
  settledAt: string | null;
  skippedAt: string | null;
  transactions: readonly PaymentLike[];
}
export interface OccurrenceState {
  status: OccurrenceStatus;
  netPaidMinor: bigint;
  outstandingMinor: bigint | null;
  isOverdue: boolean;
}

export function deriveOccurrenceState(
  occurrence: OccurrenceForStatus,
  todayLocal: string,
): OccurrenceState {
  const due = Temporal.PlainDate.from(occurrence.dueDate);
  const overdueDate = Temporal.PlainDate.compare(due, Temporal.PlainDate.from(todayLocal)) < 0;
  const netPaidMinor = occurrence.transactions.reduce(
    (sum, transaction) => sum + transaction.signedAmountMinor,
    0n,
  );
  if (occurrence.skippedAt !== null)
    return { status: 'skipped', netPaidMinor, outstandingMinor: 0n, isOverdue: false };
  if (occurrence.expectedAmountMinor === null) {
    if (occurrence.settledAt !== null && netPaidMinor > 0n)
      return { status: 'paid', netPaidMinor, outstandingMinor: 0n, isOverdue: false };
    if (netPaidMinor > 0n)
      return { status: 'partial', netPaidMinor, outstandingMinor: null, isOverdue: overdueDate };
    return {
      status: overdueDate ? 'overdue' : 'scheduled',
      netPaidMinor,
      outstandingMinor: null,
      isOverdue: overdueDate,
    };
  }
  if (occurrence.expectedAmountMinor < 0n)
    throw new RangeError('Expected amount cannot be negative');
  const outstandingMinor =
    occurrence.expectedAmountMinor > netPaidMinor
      ? occurrence.expectedAmountMinor - netPaidMinor
      : 0n;
  if (
    netPaidMinor >= occurrence.expectedAmountMinor &&
    (occurrence.expectedAmountMinor > 0n || occurrence.settledAt !== null)
  ) {
    return { status: 'paid', netPaidMinor, outstandingMinor: 0n, isOverdue: false };
  }
  if (netPaidMinor > 0n)
    return { status: 'partial', netPaidMinor, outstandingMinor, isOverdue: overdueDate };
  return {
    status: overdueDate ? 'overdue' : 'scheduled',
    netPaidMinor,
    outstandingMinor,
    isOverdue: overdueDate,
  };
}
