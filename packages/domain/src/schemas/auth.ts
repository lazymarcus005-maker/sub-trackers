import { z } from 'zod';
import { currencyCodeSchema, localeSchema, timezoneSchema } from './common.js';

export const registerSchema = z
  .object({
    email: z.email().max(254),
    password: z.string().min(10).max(128),
    displayName: z.string().trim().min(1).max(120),
    language: localeSchema.optional(),
    timezone: timezoneSchema.optional(),
    reportingCurrency: currencyCodeSchema.optional(),
  })
  .strict();
export const loginSchema = z
  .object({ email: z.email().max(254), password: z.string().min(1).max(128) })
  .strict();
export const verifyEmailSchema = z.object({ token: z.string().min(16).max(512) }).strict();
export const resendVerifySchema = z.object({ email: z.email().max(254) }).strict();
export const refreshSchema = z.object({ refreshToken: z.string().min(32).max(256) }).strict();
export const logoutSchema = z
  .object({ refreshToken: z.string().min(32).max(256).optional() })
  .strict();
export const forgotPasswordSchema = resendVerifySchema;
export const resetPasswordSchema = z
  .object({ token: z.string().min(16).max(512), newPassword: z.string().min(10).max(128) })
  .strict();
export const deleteAccountSchema = z
  .object({ password: z.string().min(1).max(128), confirmPhrase: z.literal('DELETE') })
  .strict();
