import { describe, expect, it } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import { calculateReminderInstants, deriveOccurrenceState, fixedClock } from '../index.js';

const occurrence = (overrides: Partial<Parameters<typeof deriveOccurrenceState>[0]> = {}) => ({
  dueDate: '2026-11-20',
  expectedAmountMinor: 10000n,
  settledAt: null,
  skippedAt: null,
  transactions: [],
  ...overrides,
});
describe('occurrence payment state projection', () => {
  it('does not auto-pay when due date passes and distinguishes the due date boundary', () => {
    expect(deriveOccurrenceState(occurrence(), '2026-11-19').status).toBe('scheduled');
    expect(deriveOccurrenceState(occurrence(), '2026-11-20').status).toBe('scheduled');
    expect(deriveOccurrenceState(occurrence(), '2026-11-21')).toMatchObject({
      status: 'overdue',
      outstandingMinor: 10000n,
    });
  });
  it('accounts for partial payments, reversals, and full overpayment', () => {
    expect(
      deriveOccurrenceState(
        occurrence({ transactions: [{ signedAmountMinor: 2500n }] }),
        '2026-11-21',
      ),
    ).toMatchObject({
      status: 'partial',
      netPaidMinor: 2500n,
      outstandingMinor: 7500n,
      isOverdue: true,
    });
    expect(
      deriveOccurrenceState(
        occurrence({ transactions: [{ signedAmountMinor: 2500n }, { signedAmountMinor: -1000n }] }),
        '2026-11-19',
      ).netPaidMinor,
    ).toBe(1500n);
    expect(
      deriveOccurrenceState(
        occurrence({ transactions: [{ signedAmountMinor: 12000n }] }),
        '2026-11-19',
      ),
    ).toMatchObject({ status: 'paid', outstandingMinor: 0n, netPaidMinor: 12000n });
    expect(
      deriveOccurrenceState(occurrence({ expectedAmountMinor: 0n }), '2026-11-19').status,
    ).toBe('scheduled');
    expect(
      deriveOccurrenceState(
        occurrence({ expectedAmountMinor: 0n, settledAt: '2026-11-19T00:00:00Z' }),
        '2026-11-19',
      ).status,
    ).toBe('paid');
    expect(() =>
      deriveOccurrenceState(occurrence({ expectedAmountMinor: -1n }), '2026-11-19'),
    ).toThrow();
  });
  it('requires explicit settlement for unknown amounts and gives skipped precedence', () => {
    expect(
      deriveOccurrenceState(occurrence({ expectedAmountMinor: null }), '2026-11-21'),
    ).toMatchObject({ status: 'overdue', outstandingMinor: null });
    expect(
      deriveOccurrenceState(
        occurrence({ expectedAmountMinor: null, transactions: [{ signedAmountMinor: 2500n }] }),
        '2026-11-21',
      ),
    ).toMatchObject({ status: 'partial', outstandingMinor: null });
    expect(
      deriveOccurrenceState(
        occurrence({
          expectedAmountMinor: null,
          settledAt: '2026-11-20T00:00:00Z',
          transactions: [{ signedAmountMinor: 2500n }],
        }),
        '2026-11-21',
      ).status,
    ).toBe('paid');
    expect(
      deriveOccurrenceState(occurrence({ skippedAt: '2026-11-19T00:00:00Z' }), '2026-11-21'),
    ).toMatchObject({ status: 'skipped', outstandingMinor: 0n });
  });
});

describe('timezone-safe reminder scheduling', () => {
  it('defaults to offsets 3 and 0, skips past instants and deduplicates occurrences', () => {
    const clock = fixedClock('2026-11-01', '2026-10-31T22:00:00Z');
    const occurrenceInput = {
      occurrenceId: 'occ-1',
      definitionId: 'def-1',
      dueDate: '2026-11-04',
      status: 'scheduled',
    };
    const reminders = calculateReminderInstants(
      [occurrenceInput, occurrenceInput],
      {},
      { timezone: 'Asia/Bangkok' },
      clock,
    );
    expect(reminders).toHaveLength(2);
    expect(reminders.map((reminder) => reminder.offsetDays)).toEqual([3, 0]);
    expect(reminders[0]?.fireAt.toString()).toBe('2026-11-01T02:00:00Z');
    expect(reminders[0]?.dedupeKey).toContain('Asia/Bangkok');
  });
  it('handles spring DST gaps with compatible disambiguation and never moves the due date', () => {
    const clock = fixedClock('2026-03-01', '2026-03-01T00:00:00Z');
    const reminders = calculateReminderInstants(
      [{ occurrenceId: 'occ', definitionId: 'def', dueDate: '2026-03-08', status: 'scheduled' }],
      { def: [0] },
      { timezone: 'America/New_York', localTime: '02:30' },
      clock,
    );
    expect(reminders[0]?.fireAt.toString()).toBe('2026-03-08T07:30:00Z');
    expect(reminders[0]?.dueDate).toBe('2026-03-08');
  });
  it('uses IANA zones for distinct reminder instants and respects status, horizon, limit and validation', () => {
    const clock = fixedClock('2026-01-01', '2026-01-01T00:00:00Z');
    const items = [
      { occurrenceId: 'a', definitionId: 'a', dueDate: '2026-01-02', status: 'scheduled' },
      { occurrenceId: 'b', definitionId: 'b', dueDate: '2026-01-02', status: 'paid' },
      { occurrenceId: 'c', definitionId: 'c', dueDate: '2026-02-01', status: 'scheduled' },
    ];
    const Bangkok = calculateReminderInstants(
      items,
      { a: [0] },
      { timezone: 'Asia/Bangkok' },
      clock,
    )[0];
    const Honolulu = calculateReminderInstants(
      items,
      { a: [0] },
      { timezone: 'Pacific/Honolulu' },
      clock,
    )[0];
    expect(Bangkok?.fireAt.epochMilliseconds).not.toBe(Honolulu?.fireAt.epochMilliseconds);
    expect(
      calculateReminderInstants(items, { a: [0] }, { timezone: 'UTC', limit: 0 }, clock),
    ).toEqual([]);
    expect(
      calculateReminderInstants(items, { a: [0] }, { timezone: 'UTC', limit: 1 }, clock),
    ).toHaveLength(1);
    expect(() =>
      calculateReminderInstants(items, { a: [-1] }, { timezone: 'UTC' }, clock),
    ).toThrow();
    expect(() =>
      calculateReminderInstants(items, {}, { timezone: 'UTC', localTime: '25:00' }, clock),
    ).toThrow();
    expect(() => calculateReminderInstants(items, {}, { timezone: 'Not/AZone' }, clock)).toThrow();
    expect(Temporal.PlainDate.from(Bangkok?.dueDate ?? '2026-01-02').toString()).toBe('2026-01-02');
  });
});
