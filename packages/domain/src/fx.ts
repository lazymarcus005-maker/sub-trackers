import { Temporal } from '@js-temporal/polyfill';
import { currencyExponent } from './currency.js';

export interface FxQuote {
  baseCurrency: string;
  quoteCurrency: string;
  rateDecimal: string;
  rateDate: string;
  source: string;
}
export type FxResolution =
  | {
      status: 'converted';
      amountMinor: bigint;
      rateDecimal: string;
      rateDate: string;
      source: string;
      isStale: boolean;
    }
  | { status: 'missing'; amountMinor: null; isStale: false };

const ratePattern = /^(?:0|[1-9]\d*)(?:\.\d{1,10})?$/;

export function parsePositiveRate(rateDecimal: string): { numerator: bigint; denominator: bigint } {
  if (!ratePattern.test(rateDecimal))
    throw new RangeError('FX rate must be a positive decimal with up to 10 places');
  const [whole = '0', fraction = ''] = rateDecimal.split('.');
  const denominator = 10n ** BigInt(fraction.length);
  const numerator = BigInt(whole) * denominator + BigInt(fraction || '0');
  if (numerator <= 0n) throw new RangeError('FX rate must be greater than zero');
  return { numerator, denominator };
}

export function roundRationalHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n || numerator < 0n)
    throw new RangeError(
      'Rational rounding expects nonnegative numerator and positive denominator',
    );
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  const twiceRemainder = remainder * 2n;
  if (twiceRemainder < denominator) return quotient;
  if (twiceRemainder > denominator) return quotient + 1n;
  return quotient % 2n === 0n ? quotient : quotient + 1n;
}

export function convertMinorWithHalfEven(
  amountMinor: bigint,
  baseCurrency: string,
  quoteCurrency: string,
  rateDecimal: string,
): bigint {
  if (baseCurrency.toUpperCase() === quoteCurrency.toUpperCase()) return amountMinor;
  const { numerator: rateNum, denominator: rateDen } = parsePositiveRate(rateDecimal);
  const exponentDelta = currencyExponent(quoteCurrency) - currencyExponent(baseCurrency);
  const absolute = amountMinor < 0n ? -amountMinor : amountMinor;
  const scaledNumerator =
    exponentDelta >= 0 ? absolute * rateNum * 10n ** BigInt(exponentDelta) : absolute * rateNum;
  const denominator = exponentDelta < 0 ? rateDen * 10n ** BigInt(-exponentDelta) : rateDen;
  const rounded = roundRationalHalfEven(scaledNumerator, denominator);
  return amountMinor < 0n ? -rounded : rounded;
}

export function isFxQuoteStale(asOfDate: string, rateDate: string, staleAfterDays = 7): boolean {
  const asOf = Temporal.PlainDate.from(asOfDate);
  const quoted = Temporal.PlainDate.from(rateDate);
  if (Temporal.PlainDate.compare(quoted, asOf) > 0)
    throw new RangeError('FX quote date cannot be after the as-of date');
  return asOf.since(quoted, { largestUnit: 'days' }).days > staleAfterDays;
}

export function resolveFx(
  amountMinor: bigint,
  baseCurrency: string,
  quoteCurrency: string,
  quote: FxQuote | null,
  asOfDate: string,
): FxResolution {
  const base = baseCurrency.toUpperCase(),
    target = quoteCurrency.toUpperCase();
  if (base === target)
    return {
      status: 'converted',
      amountMinor,
      rateDecimal: '1',
      rateDate: asOfDate,
      source: 'identity',
      isStale: false,
    };
  if (
    !quote ||
    quote.baseCurrency.toUpperCase() !== base ||
    quote.quoteCurrency.toUpperCase() !== target
  ) {
    return { status: 'missing', amountMinor: null, isStale: false };
  }
  return {
    status: 'converted',
    amountMinor: convertMinorWithHalfEven(amountMinor, base, target, quote.rateDecimal),
    rateDecimal: quote.rateDecimal,
    rateDate: quote.rateDate,
    source: quote.source,
    isStale: isFxQuoteStale(asOfDate, quote.rateDate),
  };
}

export function latestFxQuote(
  quotes: readonly FxQuote[],
  baseCurrency: string,
  quoteCurrency: string,
  asOfDate: string,
): FxQuote | null {
  return (
    quotes
      .filter(
        (quote) =>
          quote.baseCurrency.toUpperCase() === baseCurrency.toUpperCase() &&
          quote.quoteCurrency.toUpperCase() === quoteCurrency.toUpperCase() &&
          Temporal.PlainDate.compare(quote.rateDate, asOfDate) <= 0,
      )
      .sort((left, right) => Temporal.PlainDate.compare(right.rateDate, left.rateDate))[0] ?? null
  );
}
