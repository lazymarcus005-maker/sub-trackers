import { z } from 'zod';
import { currencyCodes } from '../currency.js';

export const uuidSchema = z.uuid();
export const civilDateSchema = z.iso.date();
export const currencyCodeSchema = z
  .string()
  .length(3)
  .toUpperCase()
  .refine((code) => currencyCodes.includes(code), 'Unsupported ISO 4217 currency');
export const minorUnitsSchema = z.string().regex(/^\d{1,18}$/);
export const signedMinorUnitsSchema = z.string().regex(/^-?\d{1,18}$/);
export const localeSchema = z.enum(['en', 'th']);
export const timezoneSchema = z
  .string()
  .min(1)
  .max(100)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Invalid IANA timezone');
