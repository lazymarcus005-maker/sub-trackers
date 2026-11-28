import { currencyExponent, getCurrency } from './currency.js';

export type MinorUnits = bigint;
const unsignedWire = /^\d{1,18}$/;
const signedWire = /^-?\d{1,18}$/;
const integerText = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

export function parseMinorUnits(
  value: string,
  options: { allowNegative?: boolean } = {},
): MinorUnits {
  if (!(options.allowNegative ? signedWire : unsignedWire).test(value) || value === '-0') {
    throw new RangeError(
      'Minor-unit amount must be a base-10 integer string with at most 18 digits',
    );
  }
  return BigInt(value);
}

export function toMinorUnitsWire(value: bigint, options: { allowNegative?: boolean } = {}): string {
  if (!options.allowNegative && value < 0n) throw new RangeError('Amount cannot be negative');
  const result = value.toString();
  if (!(options.allowNegative ? signedWire : unsignedWire).test(result)) {
    throw new RangeError('Minor-unit amount exceeds the 18-digit wire limit');
  }
  return result;
}

export function parseMajorAmount(
  value: string,
  currency: string,
  options: { allowNegative?: boolean } = {},
): bigint {
  if (!integerText.test(value) || value === '-0')
    throw new RangeError('Amount must be a plain decimal string');
  const exponent = currencyExponent(currency);
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole = '', fraction = ''] = unsigned.split('.');
  if (!whole || fraction.length > exponent || (!exponent && fraction.length > 0)) {
    throw new RangeError(`Amount has too many decimal places for ${currency.toUpperCase()}`);
  }
  if (negative && !options.allowNegative) throw new RangeError('Amount cannot be negative');
  const factor = 10n ** BigInt(exponent);
  const paddedFraction = (fraction + '0'.repeat(exponent)).slice(0, exponent);
  const result = BigInt(whole) * factor + BigInt(paddedFraction || '0');
  return validateMinorUnits(negative ? -result : result, {
    allowNegative: options.allowNegative ?? false,
  });
}

export function validateMinorUnits(
  value: bigint,
  options: { allowNegative?: boolean } = {},
): bigint {
  if (!options.allowNegative && value < 0n) throw new RangeError('Amount cannot be negative');
  if (value.toString().replace('-', '').length > 18)
    throw new RangeError('Amount exceeds 18 digits');
  return value;
}

export function addMinorUnits(left: bigint, right: bigint): bigint {
  return validateMinorUnits(left + right, { allowNegative: true });
}

export function subtractMinorUnits(left: bigint, right: bigint): bigint {
  return validateMinorUnits(left - right, { allowNegative: true });
}

function localizeDigits(digits: string, locale: string): string {
  const formatter = new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 0 });
  return [...digits].map((digit) => formatter.format(BigInt(digit))).join('');
}

export function formatMinorMoney(
  value: bigint | string,
  currency: string,
  locale = 'en-US',
): string {
  const amount =
    typeof value === 'string' ? parseMinorUnits(value, { allowNegative: true }) : value;
  const metadata = getCurrency(currency);
  const exponent = metadata.exponent;
  const factor = 10n ** BigInt(exponent);
  const absolute = amount < 0n ? -amount : amount;
  const whole = absolute / factor;
  const fraction = exponent ? (absolute % factor).toString().padStart(exponent, '0') : '';
  const groupedWhole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(whole);
  const pattern = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: metadata.code,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).formatToParts(amount < 0n ? -1n : 1n);
  const decimal = pattern.find((part) => part.type === 'decimal')?.value ?? '.';
  const localizedFraction = exponent ? `${decimal}${localizeDigits(fraction, locale)}` : '';
  let usedInteger = false;
  let usedFraction = false;
  return pattern
    .map((part) => {
      if (part.type === 'integer') {
        if (usedInteger) return '';
        usedInteger = true;
        return groupedWhole;
      }
      if (part.type === 'group') return '';
      if (part.type === 'decimal') {
        if (usedFraction) return '';
        usedFraction = true;
        return localizedFraction;
      }
      if (part.type === 'fraction') return '';
      return part.value;
    })
    .join('');
}
