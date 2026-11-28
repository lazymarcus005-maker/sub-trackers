import { z } from 'zod';
import { currencyCodeSchema, localeSchema, timezoneSchema } from './common.js';

export const workspacePreferencesSchema = z
  .object({
    language: localeSchema.optional(),
    reportingCurrency: currencyCodeSchema.optional(),
    timezone: timezoneSchema.optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    onboardingCompleted: z.boolean().optional(),
    remindersEnabled: z.boolean().optional(),
    defaultOffsetsDays: z.array(z.number().int().min(0).max(365)).max(5).optional(),
    reminderLocalTime: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one preference is required');
