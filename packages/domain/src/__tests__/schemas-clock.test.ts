import { describe, expect, it } from 'vitest';
import { Temporal } from '@js-temporal/polyfill';
import {
  categoryArchiveSchema,
  categoryCreateSchema,
  categoryUpdateSchema,
  currencyCodeSchema,
  civilDateSchema,
  deleteAccountSchema,
  errorEnvelopeSchema,
  exportQuerySchema,
  fixedClock,
  forgotPasswordSchema,
  fxQuerySchema,
  fxQuoteSchema,
  idempotencyHeaderSchema,
  loginSchema,
  logoutSchema,
  minorUnitsSchema,
  occurrenceRangeSchema,
  occurrenceVersionSchema,
  paymentMethodArchiveSchema,
  paymentMethodCreateSchema,
  paymentMethodUpdateSchema,
  recordPaymentSchema,
  recurringCreateSchema,
  recurringLifecycleSchema,
  recurringResumeSchema,
  recurringUpdateSchema,
  refreshSchema,
  registerSchema,
  resendVerifySchema,
  resetPasswordSchema,
  signedMinorUnitsSchema,
  syncMutationsSchema,
  syncPullQuerySchema,
  timezoneSchema,
  transactionCorrectSchema,
  workspacePreferencesSchema,
  transactionListQuerySchema,
  transactionReverseSchema,
  verifyEmailSchema,
} from '../index.js';

const uid = '11111111-1111-4111-8111-111111111111';
describe('injected clock and boundary contracts', () => {
  it('returns deterministic PlainDate and Instant in timezone-aware clock interfaces', () => {
    const clock = fixedClock('2026-11-28', '2026-11-28T01:00:00Z');
    expect(clock.todayPlainDate('Asia/Bangkok').toString()).toBe('2026-11-28');
    expect(clock.nowInstant().toString()).toBe('2026-11-28T01:00:00Z');
    expect(civilDateSchema.safeParse('2024-02-29').success).toBe(true);
    expect(civilDateSchema.safeParse('2025-02-29').success).toBe(false);
    expect(timezoneSchema.safeParse('America/New_York').success).toBe(true);
    expect(timezoneSchema.safeParse('No/Zone').success).toBe(false);
    expect(
      workspacePreferencesSchema.safeParse({
        language: 'th',
        remindersEnabled: true,
        defaultOffsetsDays: [3, 0],
        reminderLocalTime: '09:00',
      }).success,
    ).toBe(true);
    expect(workspacePreferencesSchema.safeParse({}).success).toBe(false);
    expect(currencyCodeSchema.safeParse('THB').success).toBe(true);
    expect(minorUnitsSchema.safeParse('72000').success).toBe(true);
    expect(minorUnitsSchema.safeParse('-1').success).toBe(false);
    expect(signedMinorUnitsSchema.safeParse('-72000').success).toBe(true);
    expect(
      Temporal.Instant.compare(clock.nowInstant(), Temporal.Instant.from('2026-11-28T00:00:00Z')),
    ).toBe(1);
  });
  it('validates the complete auth request family strictly', () => {
    expect(
      registerSchema.safeParse({
        email: 'a@example.com',
        password: '1234567890',
        displayName: 'A',
        language: 'th',
        timezone: 'Asia/Bangkok',
        reportingCurrency: 'THB',
      }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({ email: 'no', password: 'short', displayName: 'A', admin: true })
        .success,
    ).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@example.com', password: 'x' }).success).toBe(true);
    expect(verifyEmailSchema.safeParse({ token: 'a'.repeat(16) }).success).toBe(true);
    expect(resendVerifySchema.safeParse({ email: 'a@example.com' }).success).toBe(true);
    expect(refreshSchema.safeParse({ refreshToken: 'r'.repeat(32) }).success).toBe(true);
    expect(logoutSchema.safeParse({}).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: 'a@example.com' }).success).toBe(true);
    expect(
      resetPasswordSchema.safeParse({ token: 't'.repeat(16), newPassword: '1234567890' }).success,
    ).toBe(true);
    expect(
      deleteAccountSchema.safeParse({ password: 'secret', confirmPhrase: 'DELETE' }).success,
    ).toBe(true);
    expect(
      deleteAccountSchema.safeParse({ password: 'secret', confirmPhrase: 'delete' }).success,
    ).toBe(false);
  });
  it('validates workspace, category and payment-method boundaries including no extra PAN data', () => {
    expect(
      categoryCreateSchema.safeParse({ name: 'Utilities', icon: 'bolt', color: '#168575' }).success,
    ).toBe(true);
    expect(categoryCreateSchema.safeParse({ name: ' ' }).success).toBe(false);
    expect(categoryUpdateSchema.safeParse({ name: 'Other', version: 2 }).success).toBe(true);
    expect(categoryArchiveSchema.safeParse({ version: 1 }).success).toBe(true);
    expect(
      paymentMethodCreateSchema.safeParse({
        nickname: 'Visa',
        methodType: 'credit_card',
        last4: '1234',
      }).success,
    ).toBe(true);
    expect(
      paymentMethodCreateSchema.safeParse({
        nickname: 'Visa',
        methodType: 'credit_card',
        pan: '4111111111111111',
      }).success,
    ).toBe(false);
    expect(paymentMethodUpdateSchema.safeParse({ last4: null, version: 2 }).success).toBe(true);
    expect(paymentMethodUpdateSchema.safeParse({ version: 2 }).success).toBe(false);
    expect(paymentMethodArchiveSchema.safeParse({ version: 1 }).success).toBe(true);
  });
  it('validates recurring conditional rules and lifecycle requests', () => {
    const recurring = {
      name: 'Internet',
      type: 'subscription',
      currency: 'THB',
      amountMode: 'fixed',
      expectedAmountMinor: '79900',
      cadenceUnit: 'monthly',
      firstDueDate: '2026-11-01',
    };
    expect(recurringCreateSchema.safeParse(recurring).success).toBe(true);
    expect(
      recurringCreateSchema.safeParse({ ...recurring, expectedAmountMinor: null }).success,
    ).toBe(false);
    expect(recurringCreateSchema.safeParse({ ...recurring, cadenceUnit: 'custom' }).success).toBe(
      false,
    );
    expect(
      recurringCreateSchema.safeParse({
        ...recurring,
        cadenceUnit: 'monthly',
        customIntervalValue: 2,
      }).success,
    ).toBe(false);
    expect(recurringCreateSchema.safeParse({ ...recurring, type: 'installment' }).success).toBe(
      false,
    );
    expect(
      recurringCreateSchema.safeParse({ ...recurring, type: 'installment', installmentCount: 3 })
        .success,
    ).toBe(true);
    expect(recurringCreateSchema.safeParse({ ...recurring, type: 'annual_contract' }).success).toBe(
      false,
    );
    expect(
      recurringCreateSchema.safeParse({
        ...recurring,
        type: 'annual_contract',
        contractEndDate: '2026-12-01',
      }).success,
    ).toBe(true);
    expect(
      recurringCreateSchema.safeParse({
        ...recurring,
        type: 'variable_recurring',
        amountMode: 'unknown',
        expectedAmountMinor: null,
      }).success,
    ).toBe(true);
    expect(recurringUpdateSchema.safeParse({ version: 1, name: 'Renamed' }).success).toBe(true);
    expect(recurringUpdateSchema.safeParse({ name: 'Renamed' }).success).toBe(false);
    expect(
      recurringLifecycleSchema.safeParse({ effectiveDate: '2026-11-01', version: 1 }).success,
    ).toBe(true);
    expect(recurringResumeSchema.safeParse({ nextDueDate: '2026-12-01', version: 1 }).success).toBe(
      true,
    );
  });
  it('validates occurrence, payment, FX, sync, export and error contracts', () => {
    expect(occurrenceRangeSchema.safeParse({ from: '2026-01-01', to: '2026-12-31' }).success).toBe(
      true,
    );
    expect(occurrenceRangeSchema.safeParse({ from: '2026-01-01', to: '2030-01-02' }).success).toBe(
      false,
    );
    expect(occurrenceRangeSchema.safeParse({ from: '2026-02-01', to: '2026-01-01' }).success).toBe(
      false,
    );
    expect(occurrenceVersionSchema.safeParse({ version: 1 }).success).toBe(true);
    expect(
      recordPaymentSchema.safeParse({
        amountMinor: '100',
        currency: 'THB',
        paidDate: '2026-11-01',
        settleUnknown: true,
      }).success,
    ).toBe(true);
    expect(transactionReverseSchema.safeParse({ reason: 'duplicate' }).success).toBe(true);
    expect(
      transactionCorrectSchema.safeParse({ amountMinor: '100', paidDate: '2026-11-01' }).success,
    ).toBe(true);
    expect(idempotencyHeaderSchema.safeParse(uid).success).toBe(true);
    expect(
      transactionListQuerySchema.safeParse({ limit: '10', entryKind: 'payment' }).success,
    ).toBe(true);
    expect(fxQuerySchema.safeParse({ quoteCurrency: 'THB' }).success).toBe(true);
    expect(
      fxQuoteSchema.safeParse({
        baseCurrency: 'USD',
        quoteCurrency: 'THB',
        rateDecimal: '35.25',
        rateDate: '2026-11-01',
      }).success,
    ).toBe(true);
    expect(
      fxQuoteSchema.safeParse({
        baseCurrency: 'THB',
        quoteCurrency: 'THB',
        rateDecimal: '1',
        rateDate: '2026-11-01',
      }).success,
    ).toBe(false);
    expect(
      syncMutationsSchema.safeParse({
        mutations: [
          {
            mutationId: uid,
            idempotencyKey: uid,
            entity: 'payment',
            operation: 'record',
            payload: {},
          },
        ],
      }).success,
    ).toBe(true);
    expect(syncMutationsSchema.safeParse({ mutations: [] }).success).toBe(false);
    expect(syncPullQuerySchema.safeParse({ since: '2026-11-01T00:00:00Z' }).success).toBe(true);
    expect(exportQuerySchema.safeParse({ format: 'csv' }).success).toBe(true);
    expect(
      errorEnvelopeSchema.safeParse({
        error: { code: 'VERSION_CONFLICT', message: 'Conflict', details: { version: 2 } },
      }).success,
    ).toBe(true);
  });
});
