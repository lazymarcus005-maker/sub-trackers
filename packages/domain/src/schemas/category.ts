import { z } from 'zod';
export const categoryCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    icon: z.string().max(64).optional(),
    color: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
  })
  .strict();
export const categoryUpdateSchema = categoryCreateSchema
  .partial()
  .extend({ version: z.number().int().min(1) })
  .strict();
export const categoryArchiveSchema = z.object({ version: z.number().int().min(1) }).strict();
