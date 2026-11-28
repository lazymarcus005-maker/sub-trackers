import { z } from 'zod';
import { civilDateSchema, currencyCodeSchema } from './common.js';
export const fxRateDecimalSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,10})?$/)
  .refine((value) => /[1-9]/.test(value), 'FX rate must be positive');
export const fxQuoteSchema = z
  .object({
    baseCurrency: currencyCodeSchema,
    quoteCurrency: currencyCodeSchema,
    rateDecimal: fxRateDecimalSchema,
    rateDate: civilDateSchema,
    source: z.string().trim().min(1).max(120).optional(),
  })
  .strict()
  .refine(
    (value) => value.baseCurrency !== value.quoteCurrency,
    'Currencies must differ for a stored quote',
  );
export const fxQuerySchema = z.object({ quoteCurrency: currencyCodeSchema.optional() }).strict();
