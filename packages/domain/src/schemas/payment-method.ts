import { z } from 'zod';
const paymentMethodFields = {
  nickname: z.string().trim().min(1).max(80),
  methodType: z.enum(['credit_card', 'debit_card', 'bank_transfer', 'ewallet', 'cash', 'other']),
  last4: z
    .string()
    .regex(/^\d{4}$/)
    .nullable()
    .optional(),
};
export const paymentMethodCreateSchema = z.object(paymentMethodFields).strict();
export const paymentMethodUpdateSchema = z
  .object({
    nickname: paymentMethodFields.nickname.optional(),
    methodType: paymentMethodFields.methodType.optional(),
    last4: paymentMethodFields.last4,
    version: z.number().int().min(1),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).some((key) => key !== 'version'),
    'At least one field is required',
  );
export const paymentMethodArchiveSchema = z.object({ version: z.number().int().min(1) }).strict();
