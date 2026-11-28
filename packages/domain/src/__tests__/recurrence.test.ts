import { describe, expect, it } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import {
  fixedClock,
  generateOccurrences,
  occurrenceAt,
  rollingHorizon,
  pauseDefinition,
  resumeDefinition,
  cancelDefinition,
  applyFuturePriceChange,
  type RecurrenceDefinition,
} from '../index.js';

const base = (overrides: Partial<RecurrenceDefinition> = {}): RecurrenceDefinition => ({
  id: 'def-1',
  type: 'subscription',
  status: 'active',
  firstDueDate: '2026-01-31',
  scheduleOriginDate: '2026-01-31',
  anchorDay: 31,
  anchorIsMonthEnd: false,
  cadenceUnit: 'monthly',
  ...overrides,
});
const clock = fixedClock('2026-01-01');
const schedule = (definition: RecurrenceDefinition, fromDate: string, toDate: string) =>
  generateOccurrences(definition, { fromDate, toDate, clock });

describe('calendar recurrence from stable origin anchors', () => {
  it('clamps Jan 31 for February but returns to the 31st in March', () => {
    expect(schedule(base(), '2026-01-01', '2026-05-31').map((item) => item.dueDate)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
    expect(
      schedule(
        base({ firstDueDate: '2028-01-31', scheduleOriginDate: '2028-01-31' }),
        '2028-01-01',
        '2028-03-31',
      ).map((item) => item.dueDate),
    ).toEqual(['2028-01-31', '2028-02-29', '2028-03-31']);
  });
  it('preserves explicit month-end anchors and quarter/year intervals', () => {
    expect(
      schedule(base({ anchorIsMonthEnd: true }), '2026-01-01', '2026-05-31').map(
        (item) => item.dueDate,
      ),
    ).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
    expect(
      schedule(base({ cadenceUnit: 'quarterly' }), '2026-01-01', '2026-12-31').map(
        (item) => item.dueDate,
      ),
    ).toEqual(['2026-01-31', '2026-04-30', '2026-07-31', '2026-10-31']);
    const annual = base({
      cadenceUnit: 'yearly',
      firstDueDate: '2024-02-29',
      scheduleOriginDate: '2024-02-29',
      anchorDay: 29,
    });
    expect([
      ...schedule(annual, '2024-01-01', '2026-12-31').map((item) => item.dueDate),
      ...schedule(annual, '2027-01-01', '2027-12-31').map((item) => item.dueDate),
      ...schedule(annual, '2028-01-01', '2028-03-01').map((item) => item.dueDate),
    ]).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  });
  it('supports custom day/week/month/year intervals from the origin', () => {
    expect(
      schedule(
        base({ cadenceUnit: 'custom', customIntervalValue: 2, customIntervalUnit: 'month' }),
        '2026-01-01',
        '2026-07-31',
      ).map((item) => item.dueDate),
    ).toEqual(['2026-01-31', '2026-03-31', '2026-05-31', '2026-07-31']);
    expect(
      schedule(
        base({
          cadenceUnit: 'custom',
          customIntervalValue: 2,
          customIntervalUnit: 'week',
          firstDueDate: '2026-01-01',
          scheduleOriginDate: '2026-01-01',
          anchorDay: 1,
        }),
        '2026-01-01',
        '2026-02-01',
      ).map((item) => item.dueDate),
    ).toEqual(['2026-01-01', '2026-01-15', '2026-01-29']);
    expect(
      schedule(
        base({
          cadenceUnit: 'custom',
          customIntervalValue: 3,
          customIntervalUnit: 'day',
          firstDueDate: '2026-01-01',
          scheduleOriginDate: '2026-01-01',
          anchorDay: 1,
        }),
        '2026-01-01',
        '2026-01-10',
      ).map((item) => item.dueDate),
    ).toEqual(['2026-01-01', '2026-01-04', '2026-01-07', '2026-01-10']);
    expect(
      schedule(
        base({
          cadenceUnit: 'custom',
          customIntervalValue: 1,
          customIntervalUnit: 'year',
          firstDueDate: '2024-02-29',
          scheduleOriginDate: '2024-02-29',
          anchorDay: 29,
        }),
        '2024-01-01',
        '2025-03-01',
      ).map((item) => item.dueDate),
    ).toEqual(['2024-02-29', '2025-02-28']);
  });
  it('bounds installments, honors inclusive contracts, and does not extend skipped installments', () => {
    const installment = base({ type: 'installment', installmentCount: 3 });
    expect(schedule(installment, '2026-01-01', '2026-12-31')).toHaveLength(3);
    expect(occurrenceAt(installment, 3)).toBeNull();
    expect(
      schedule(
        base({
          type: 'annual_contract',
          cadenceUnit: 'yearly',
          firstDueDate: '2024-02-29',
          scheduleOriginDate: '2024-02-29',
          anchorDay: 29,
          contractEndDate: '2026-02-28',
        }),
        '2024-01-01',
        '2026-12-31',
      ).map((item) => item.dueDate),
    ).toEqual(['2024-02-29', '2025-02-28', '2026-02-28']);
  });
  it('suppresses paused/cancelled dates, resumes explicitly without catch-up, and archives visibility separately', () => {
    expect(
      schedule(pauseDefinition(base(), '2026-03-01'), '2026-01-01', '2026-05-31').map(
        (item) => item.dueDate,
      ),
    ).toEqual(['2026-01-31', '2026-02-28']);
    expect(
      schedule(cancelDefinition(base(), '2026-03-01'), '2026-01-01', '2026-05-31').map(
        (item) => item.dueDate,
      ),
    ).toEqual(['2026-01-31', '2026-02-28']);
    const resumed = resumeDefinition(pauseDefinition(base(), '2026-02-01'), '2026-05-15', false);
    expect(schedule(resumed, '2026-05-01', '2026-07-31').map((item) => item.dueDate)).toEqual([
      '2026-05-15',
      '2026-06-15',
      '2026-07-15',
    ]);
    expect(schedule(base({ status: 'archived' }), '2026-01-01', '2026-03-31')).toHaveLength(3);
  });
  it('keeps unique keys, supports on-demand bounded windows and the 18-month horizon', () => {
    const items = schedule(base(), '2026-02-01', '2026-04-30');
    expect(new Set(items.map((item) => item.uniquenessKey)).size).toBe(items.length);
    expect(rollingHorizon(Temporal.PlainDate.from('2026-11-28'))).toEqual({
      fromDate: '2026-11-28',
      toDate: '2028-05-28',
    });
    expect(() => schedule(base(), '2020-01-01', '2024-01-02')).toThrow();
    expect(() => schedule(base(), '2026-04-01', '2026-03-01')).toThrow();
    expect(() => occurrenceAt(base(), -1)).toThrow();
  });
  it('applies price changes only to future unpaid non-skipped occurrences', () => {
    const values = [
      { dueDate: '2026-01-01', expectedAmountMinor: 100n, netPaidMinor: 0n, skipped: false },
      { dueDate: '2026-02-01', expectedAmountMinor: 100n, netPaidMinor: 25n, skipped: false },
      { dueDate: '2026-03-01', expectedAmountMinor: 100n, netPaidMinor: 0n, skipped: true },
      { dueDate: '2026-04-01', expectedAmountMinor: 100n, netPaidMinor: 0n, skipped: false },
    ];
    expect(
      applyFuturePriceChange(values, '2026-03-01', 200n).map((value) => value.expectedAmountMinor),
    ).toEqual([100n, 100n, 100n, 200n]);
    expect(() => applyFuturePriceChange(values, '2026-03-01', -1n)).toThrow();
    expect(() => rollingHorizon(Temporal.PlainDate.from('2026-01-01'), 0)).toThrow();
  });
});
