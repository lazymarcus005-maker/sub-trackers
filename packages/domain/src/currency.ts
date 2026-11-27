export interface CurrencyMetadata {
  code: string;
  exponent: 0 | 2 | 3;
  name: string;
}

const rows: readonly CurrencyMetadata[] = [
  { code: 'BHD', exponent: 3, name: 'Bahraini dinar' },
  { code: 'CAD', exponent: 2, name: 'Canadian dollar' },
  { code: 'CHF', exponent: 2, name: 'Swiss franc' },
  { code: 'CLP', exponent: 0, name: 'Chilean peso' },
  { code: 'CNY', exponent: 2, name: 'Chinese yuan' },
  { code: 'EUR', exponent: 2, name: 'Euro' },
  { code: 'GBP', exponent: 2, name: 'Pound sterling' },
  { code: 'HKD', exponent: 2, name: 'Hong Kong dollar' },
  { code: 'IDR', exponent: 2, name: 'Indonesian rupiah' },
  { code: 'INR', exponent: 2, name: 'Indian rupee' },
  { code: 'JOD', exponent: 3, name: 'Jordanian dinar' },
  { code: 'JPY', exponent: 0, name: 'Japanese yen' },
  { code: 'KRW', exponent: 0, name: 'South Korean won' },
  { code: 'KWD', exponent: 3, name: 'Kuwaiti dinar' },
  { code: 'MYR', exponent: 2, name: 'Malaysian ringgit' },
  { code: 'NZD', exponent: 2, name: 'New Zealand dollar' },
  { code: 'OMR', exponent: 3, name: 'Omani rial' },
  { code: 'PHP', exponent: 2, name: 'Philippine peso' },
  { code: 'SGD', exponent: 2, name: 'Singapore dollar' },
  { code: 'THB', exponent: 2, name: 'Thai baht' },
  { code: 'TWD', exponent: 2, name: 'New Taiwan dollar' },
  { code: 'USD', exponent: 2, name: 'US dollar' },
  { code: 'VND', exponent: 0, name: 'Vietnamese dong' },
];

export const currencies: Readonly<Record<string, CurrencyMetadata>> = Object.freeze(
  Object.fromEntries(rows.map((currency) => [currency.code, Object.freeze(currency)])),
);
export const currencyCodes: readonly string[] = Object.freeze(rows.map(({ code }) => code));

export function getCurrency(code: string): CurrencyMetadata {
  const currency = currencies[code.toUpperCase()];
  if (!currency) throw new RangeError(`Unsupported currency code: ${code}`);
  return currency;
}

export function currencyExponent(code: string): 0 | 2 | 3 {
  return getCurrency(code).exponent;
}
