import { describe, expect, it } from 'vitest';
import {
  addMinorUnits,
  convertMinorWithHalfEven,
  currencyExponent,
  formatMinorMoney,
  getCurrency,
  isFxQuoteStale,
  latestFxQuote,
  parseMajorAmount,
  parseMinorUnits,
  parsePositiveRate,
  resolveFx,
  roundRationalHalfEven,
  subtractMinorUnits,
  toMinorUnitsWire,
} from '../index.js';

describe('currency and integer minor-unit money', () => {
  it('exposes ISO currency exponents and rejects unsupported currencies', () => {
    expect(currencyExponent('JPY')).toBe(0);
    expect(currencyExponent('THB')).toBe(2);
    expect(currencyExponent('KWD')).toBe(3);
    expect(getCurrency('usd').code).toBe('USD');
    expect(() => getCurrency('XXX')).toThrow(RangeError);
  });
  it('parses and emits strict wire strings, including signed reversals', () => {
    expect(parseMinorUnits('72000')).toBe(72000n);
    expect(parseMinorUnits('-72000', { allowNegative: true })).toBe(-72000n);
    expect(toMinorUnitsWire(-72000n, { allowNegative: true })).toBe('-72000');
    expect(() => parseMinorUnits('-1')).toThrow();
    expect(() => parseMinorUnits('1'.repeat(19))).toThrow();
    expect(() => parseMinorUnits('-0', { allowNegative: true })).toThrow();
    expect(() => toMinorUnitsWire(-1n)).toThrow();
  });
  it('parses exact major-unit decimal strings and validates precision/sign', () => {
    expect(parseMajorAmount('720.00', 'THB')).toBe(72000n);
    expect(parseMajorAmount('1500', 'JPY')).toBe(1500n);
    expect(parseMajorAmount('12.5', 'KWD')).toBe(12500n);
    expect(parseMajorAmount('-0.25', 'USD', { allowNegative: true })).toBe(-25n);
    expect(() => parseMajorAmount('1.001', 'THB')).toThrow();
    expect(() => parseMajorAmount('-1', 'THB')).toThrow();
    expect(() => parseMajorAmount('1e2', 'USD')).toThrow();
  });
  it('adds/subtracts bigint units and formats without passing through a float', () => {
    expect(addMinorUnits(10n, 15n)).toBe(25n);
    expect(subtractMinorUnits(10n, 15n)).toBe(-5n);
    expect(formatMinorMoney(72000n, 'THB', 'en-US')).toContain('720.00');
    expect(formatMinorMoney(1500n, 'JPY', 'en-US')).toContain('1,500');
    expect(formatMinorMoney(-12500n, 'KWD', 'en-US')).toContain('12.500');
    expect(formatMinorMoney('72000', 'THB', 'th-TH')).toContain('720');
  });
});

describe('rational FX conversion', () => {
  it('uses exact decimal ratios, half-even ties and sign symmetry', () => {
    expect(parsePositiveRate('35.250000')).toEqual({ numerator: 35250000n, denominator: 1000000n });
    expect(roundRationalHalfEven(5n, 2n)).toBe(2n);
    expect(roundRationalHalfEven(7n, 2n)).toBe(4n);
    expect(roundRationalHalfEven(6n, 2n)).toBe(3n);
    expect(convertMinorWithHalfEven(5n, 'USD', 'USD', '35')).toBe(5n);
    expect(convertMinorWithHalfEven(1n, 'JPY', 'THB', '1')).toBe(100n);
    expect(convertMinorWithHalfEven(1n, 'THB', 'JPY', '0.5')).toBe(0n);
    expect(convertMinorWithHalfEven(-7n, 'USD', 'USD', '1')).toBe(-7n);
    expect(() => parsePositiveRate('0')).toThrow();
    expect(() => parsePositiveRate('1.12345678901')).toThrow();
    expect(() => roundRationalHalfEven(-1n, 2n)).toThrow();
  });
  it('marks quotes stale after seven days and returns explicit missing FX', () => {
    const quote = {
      baseCurrency: 'USD',
      quoteCurrency: 'THB',
      rateDecimal: '35.25',
      rateDate: '2026-11-01',
      source: 'manual',
    };
    expect(isFxQuoteStale('2026-11-08', quote.rateDate)).toBe(false);
    expect(isFxQuoteStale('2026-11-09', quote.rateDate)).toBe(true);
    expect(() => isFxQuoteStale('2026-10-31', quote.rateDate)).toThrow();
    expect(latestFxQuote([quote], 'USD', 'THB', '2026-11-10')).toEqual(quote);
    expect(latestFxQuote([quote], 'USD', 'THB', '2026-10-01')).toBeNull();
    expect(resolveFx(100n, 'USD', 'THB', null, '2026-11-10')).toEqual({
      status: 'missing',
      amountMinor: null,
      isStale: false,
    });
    expect(resolveFx(100n, 'THB', 'THB', null, '2026-11-10')).toMatchObject({
      status: 'converted',
      amountMinor: 100n,
      source: 'identity',
    });
    expect(resolveFx(100n, 'USD', 'THB', quote, '2026-11-10')).toMatchObject({
      status: 'converted',
      amountMinor: 3525n,
      isStale: true,
    });
  });
});
