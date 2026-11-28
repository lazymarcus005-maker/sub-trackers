import { z } from 'zod';
import { civilDateSchema, currencyCodeSchema, minorUnitsSchema, uuidSchema } from './common.js';
const idempotencyKeySchema = z.uuid();
export const recordPaymentSchema = z
  .object({
    amountMinor: minorUnitsSchema,
    currency: currencyCodeSchema,
    paidDate: civilDateSchema,
    paymentMethodId: uuidSchema.optional(),
    note: z.string().max(2000).optional(),
    settleUnknown: z.boolean().optional(),
    clientMutationId: uuidSchema.optional(),
  })
  .strict();
export const transactionReverseSchema = z
  .object({
    reason: z.string().max(500).optional(),
    paidDate: civilDateSchema.optional(),
    clientMutationId: uuidSchema.optional(),
  })
  .strict();
export const transactionCorrectSchema = z
  .object({
    amountMinor: minorUnitsSchema,
    paidDate: civilDateSchema,
    paymentMethodId: uuidSchema.optional(),
    note: z.string().max(2000).optional(),
    reason: z.string().max(500).optional(),
    clientMutationId: uuidSchema.optional(),
  })
  .strict();
export const idempotencyHeaderSchema = idempotencyKeySchema;
export const transactionListQuerySchema = z
  .object({
    from: civilDateSchema.optional(),
    to: civilDateSchema.optional(),
    definitionId: uuidSchema.optional(),
    categoryId: uuidSchema.optional(),
    paymentMethodId: uuidSchema.optional(),
    search: z.string().max(120).optional(),
    entryKind: z.enum(['payment', 'reversal', 'replacement']).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().max(256).optional(),
  })
  .strict();
