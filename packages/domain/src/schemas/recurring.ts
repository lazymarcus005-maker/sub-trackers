import { z } from 'zod';
import { currencyCodeSchema, civilDateSchema, minorUnitsSchema, uuidSchema } from './common.js';

export const recurringTypeSchema = z.enum([
  'subscription',
  'fixed_recurring',
  'variable_recurring',
  'installment',
  'annual_contract',
  'usage_based',
  'trial',
]);
export const cadenceUnitSchema = z.enum([
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'custom',
]);
const recurringShape = {
  name: z.string().trim().min(1).max(120),
  type: recurringTypeSchema,
  currency: currencyCodeSchema,
  amountMode: z.enum(['fixed', 'estimated', 'unknown']),
  expectedAmountMinor: minorUnitsSchema.nullable().optional(),
  cadenceUnit: cadenceUnitSchema,
  customIntervalValue: z.number().int().min(1).max(365).nullable().optional(),
  customIntervalUnit: z.enum(['day', 'week', 'month', 'year']).nullable().optional(),
  firstDueDate: civilDateSchema,
  anchorIsMonthEnd: z.boolean().optional(),
  installmentCount: z.number().int().min(1).max(600).nullable().optional(),
  contractEndDate: civilDateSchema.nullable().optional(),
  categoryId: uuidSchema.nullable().optional(),
  paymentMethodId: uuidSchema.nullable().optional(),
  reminderOffsetsDays: z.array(z.number().int().min(0).max(365)).max(5).optional(),
  iconKey: z.string().max(64).optional(),
  notes: z.string().max(2000).optional(),
};
function recurringConsistency(
  value: z.infer<z.ZodObject<typeof recurringShape>>,
  context: z.RefinementCtx,
): void {
  if (value.amountMode === 'unknown' && value.expectedAmountMinor != null)
    context.addIssue({
      code: 'custom',
      path: ['expectedAmountMinor'],
      message: 'Unknown amount must not have an expected amount',
    });
  if (value.amountMode !== 'unknown' && value.expectedAmountMinor == null)
    context.addIssue({
      code: 'custom',
      path: ['expectedAmountMinor'],
      message: 'Known amount requires expectedAmountMinor',
    });
  if (value.cadenceUnit === 'custom' && (!value.customIntervalValue || !value.customIntervalUnit))
    context.addIssue({
      code: 'custom',
      path: ['customIntervalValue'],
      message: 'Custom cadence requires positive interval and unit',
    });
  if (
    value.cadenceUnit !== 'custom' &&
    (value.customIntervalValue != null || value.customIntervalUnit != null)
  )
    context.addIssue({
      code: 'custom',
      path: ['cadenceUnit'],
      message: 'Custom interval is only allowed for custom cadence',
    });
  if (value.type === 'installment' && !value.installmentCount)
    context.addIssue({
      code: 'custom',
      path: ['installmentCount'],
      message: 'Installment count is required',
    });
  if (value.type !== 'installment' && value.installmentCount != null)
    context.addIssue({
      code: 'custom',
      path: ['installmentCount'],
      message: 'Installment count is only valid for installment type',
    });
  if (value.type === 'annual_contract' && !value.contractEndDate)
    context.addIssue({
      code: 'custom',
      path: ['contractEndDate'],
      message: 'Annual contract end date is required',
    });
  if (value.contractEndDate && value.contractEndDate < value.firstDueDate)
    context.addIssue({
      code: 'custom',
      path: ['contractEndDate'],
      message: 'Contract end date must be on or after first due date',
    });
}
export const recurringCreateSchema = z
  .object(recurringShape)
  .strict()
  .superRefine(recurringConsistency);
export const recurringUpdateSchema = z
  .object({
    ...recurringShape,
    version: z.number().int().min(1),
    effectiveFromDate: civilDateSchema.optional(),
  })
  .partial()
  .extend({ version: z.number().int().min(1) })
  .strict();
export const recurringLifecycleSchema = z
  .object({ effectiveDate: civilDateSchema, version: z.number().int().min(1) })
  .strict();
export const recurringResumeSchema = z
  .object({
    nextDueDate: civilDateSchema,
    anchorIsMonthEnd: z.boolean().optional(),
    version: z.number().int().min(1),
  })
  .strict();
