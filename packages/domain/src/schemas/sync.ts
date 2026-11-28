import { z } from 'zod';
import { uuidSchema } from './common.js';
export const syncMutationSchema = z
  .object({
    mutationId: uuidSchema,
    idempotencyKey: uuidSchema,
    entity: z.enum(['definition', 'occurrence', 'payment', 'category', 'payment_method']),
    operation: z.string().trim().min(1).max(80),
    entityId: uuidSchema.optional(),
    baseVersion: z.number().int().min(1).optional(),
    payload: z.record(z.string(), z.unknown()),
  })
  .strict();
export const syncMutationsSchema = z
  .object({ mutations: z.array(syncMutationSchema).min(1).max(50) })
  .strict();
export const syncPullQuerySchema = z
  .object({ since: z.iso.datetime({ offset: true }).optional() })
  .strict();
