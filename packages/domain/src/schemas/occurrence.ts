import { Temporal } from '@js-temporal/polyfill';
import { z } from 'zod';
import { civilDateSchema, uuidSchema } from './common.js';
export const occurrenceRangeSchema = z
  .object({
    from: civilDateSchema,
    to: civilDateSchema,
    status: z.enum(['scheduled', 'partial', 'paid', 'overdue', 'skipped']).optional(),
    definitionId: uuidSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (Temporal.PlainDate.compare(value.to, value.from) < 0)
      context.addIssue({ code: 'custom', path: ['to'], message: 'to must not precede from' });
    else if (
      Temporal.PlainDate.from(value.from).until(value.to, { largestUnit: 'months' }).months > 36
    )
      context.addIssue({
        code: 'custom',
        path: ['to'],
        message: 'Occurrence range cannot exceed 36 months',
      });
  });
export const occurrenceVersionSchema = z.object({ version: z.number().int().min(1) }).strict();
