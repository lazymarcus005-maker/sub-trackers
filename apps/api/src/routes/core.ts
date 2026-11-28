import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { Temporal } from '@js-temporal/polyfill';
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  categoryArchiveSchema,
  paymentMethodCreateSchema,
  paymentMethodUpdateSchema,
  paymentMethodArchiveSchema,
  workspacePreferencesSchema,
  recurringCreateSchema,
  recurringUpdateSchema,
  recurringLifecycleSchema,
  recurringResumeSchema,
  generateOccurrences,
  rollingHorizon,
  fixedClock,
  type RecurrenceDefinition,
} from '@subtrackers/domain';
import { withWorkspaceTransaction } from '../db.js';
import { fail } from '../app.js';
import { requireAuth } from './auth.js';

const uuid = z.uuid();
const pathId = z.object({ id: uuid }).strict();
const versionSchema = z.object({ version: z.number().int().min(1) }).strict();
const occurrenceQuery = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    status: z.enum(['scheduled', 'partial', 'paid', 'overdue', 'skipped']).optional(),
    definitionId: uuid.optional(),
  })
  .strict();
const recurringQuery = z
  .object({
    search: z.string().max(120).optional(),
    type: z
      .enum([
        'subscription',
        'fixed_recurring',
        'variable_recurring',
        'installment',
        'annual_contract',
        'usage_based',
        'trial',
      ])
      .optional(),
    status: z.enum(['active', 'paused', 'cancelled', 'archived']).optional(),
    categoryId: uuid.optional(),
    paymentMethodId: uuid.optional(),
    sort: z.enum(['due_date', 'name', 'normalized_amount']).default('due_date'),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .strict();
const updateWorkspaceSchema = workspacePreferencesSchema;
async function assertOwnedReference(
  client: {
    query: (text: string, values?: readonly unknown[]) => Promise<{ rowCount: number | null }>;
  },
  table: 'categories' | 'payment_methods',
  id: string | null | undefined,
  workspaceId: string,
  label: string,
) {
  if (!id) return;
  const result = await client.query(
    `SELECT 1 FROM ${table} WHERE id=$1 AND workspace_id=$2 AND archived_at IS NULL`,
    [id, workspaceId],
  );
  if (!result.rowCount) fail(422, 'VALIDATION_ERROR', `${label} is unavailable in this workspace`);
}
function camel(row: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const parts = key.split('_');
    const name = parts[0] ?? key;
    result[
      name +
        parts
          .slice(1)
          .map((part) => (part ? part[0]?.toUpperCase() + part.slice(1) : ''))
          .join('')
    ] =
      value instanceof Date
        ? key.endsWith('_date')
          ? value.toISOString().slice(0, 10)
          : value.toISOString()
        : value;
  }
  return result;
}
function civilDate(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}
function versionConflict(row: Record<string, unknown>) {
  fail(
    409,
    'VERSION_CONFLICT',
    'This item was updated on another device. Review changes to resolve.',
    { serverVersion: row.version, serverRecord: camel(row) },
  );
}
async function updateVersioned(
  client: {
    query: (
      text: string,
      values?: readonly unknown[],
    ) => Promise<{ rows: Record<string, unknown>[] }>;
  },
  table: string,
  id: string,
  workspaceId: string,
  version: number,
  updates: Record<string, unknown>,
) {
  const fields = Object.entries(updates).filter(([, value]) => value !== undefined);
  if (!fields.length) fail(400, 'BAD_REQUEST', 'No fields to update');
  const setters = fields.map(([key], index) => `${key}=$${index + 4}`);
  const values = fields.map(([, value]) => value);
  const result = await client.query(
    `UPDATE ${table} SET ${setters.join(',')},version=version+1,updated_at=now() WHERE id=$1 AND workspace_id=$2 AND version=$3 RETURNING *`,
    [id, workspaceId, version, ...values],
  );
  if (!result.rows[0]) {
    const current = await client.query(`SELECT * FROM ${table} WHERE id=$1 AND workspace_id=$2`, [
      id,
      workspaceId,
    ]);
    if (current.rows[0]) versionConflict(current.rows[0]);
    fail(404, 'NOT_FOUND', 'Record not found');
  }
  return camel(result.rows[0]);
}
const insertCategorySchema = categoryCreateSchema;
export async function registerCoreRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/v1/workspace',
    { schema: { tags: ['workspace'], security: [{ bearerAuth: [] }] } },
    async (request) => {
      const auth = await requireAuth(request);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const rows = await client.query(
          'SELECT w.*,np.reminders_enabled,np.default_offsets_days,np.reminder_local_time FROM workspaces w JOIN notification_preferences np ON np.workspace_id=w.id WHERE w.id=$1',
          [auth.workspaceId],
        );
        return {
          workspace: camel(rows.rows[0] ?? {}),
          notificationPreferences: {
            remindersEnabled: rows.rows[0]?.reminders_enabled,
            defaultOffsetsDays: rows.rows[0]?.default_offsets_days,
            reminderLocalTime: rows.rows[0]?.reminder_local_time,
          },
        };
      });
    },
  );
  app.get(
    '/api/v1/workspace/preferences',
    { schema: { tags: ['workspace'], security: [{ bearerAuth: [] }] } },
    async (request) => {
      const auth = await requireAuth(request);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const rows = await client.query(
          'SELECT w.*,np.reminders_enabled,np.default_offsets_days,np.reminder_local_time FROM workspaces w JOIN notification_preferences np ON np.workspace_id=w.id WHERE w.id=$1',
          [auth.workspaceId],
        );
        return {
          workspace: camel(rows.rows[0] ?? {}),
          notificationPreferences: {
            remindersEnabled: rows.rows[0]?.reminders_enabled,
            defaultOffsetsDays: rows.rows[0]?.default_offsets_days,
            reminderLocalTime: rows.rows[0]?.reminder_local_time,
          },
        };
      });
    },
  );
  app.patch(
    '/api/v1/workspace/preferences',
    {
      schema: { tags: ['workspace'], security: [{ bearerAuth: [] }], body: updateWorkspaceSchema },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const input = updateWorkspaceSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const wfields: Record<string, unknown> = {
          language: input.language,
          reporting_currency: input.reportingCurrency?.toUpperCase(),
          timezone: input.timezone,
          theme: input.theme,
          onboarding_completed_at: input.onboardingCompleted ? new Date() : undefined,
        };
        const fields = Object.entries(wfields).filter(([, v]) => v !== undefined);
        if (fields.length) {
          const assignments = fields.map(([key], i) => `${key}=$${i + 2}`).join(',');
          await client.query(`UPDATE workspaces SET ${assignments},updated_at=now() WHERE id=$1`, [
            auth.workspaceId,
            ...fields.map(([, v]) => v),
          ]);
        }
        const nfields: Record<string, unknown> = {
          reminders_enabled: input.remindersEnabled,
          default_offsets_days: input.defaultOffsetsDays,
          reminder_local_time: input.reminderLocalTime,
        };
        const nf = Object.entries(nfields).filter(([, v]) => v !== undefined);
        if (nf.length) {
          await client.query(
            `UPDATE notification_preferences SET ${nf.map(([k], i) => `${k}=$${i + 2}`).join(',')},updated_at=now() WHERE workspace_id=$1`,
            [auth.workspaceId, ...nf.map(([, v]) => v)],
          );
        }
        const rows = await client.query(
          'SELECT w.*,np.reminders_enabled,np.default_offsets_days,np.reminder_local_time FROM workspaces w JOIN notification_preferences np ON np.workspace_id=w.id WHERE w.id=$1',
          [auth.workspaceId],
        );
        return {
          workspace: camel(rows.rows[0] ?? {}),
          notificationPreferences: {
            remindersEnabled: rows.rows[0]?.reminders_enabled,
            defaultOffsetsDays: rows.rows[0]?.default_offsets_days,
            reminderLocalTime: rows.rows[0]?.reminder_local_time,
          },
        };
      });
    },
  );
  app.get(
    '/api/v1/categories',
    {
      schema: {
        tags: ['categories'],
        security: [{ bearerAuth: [] }],
        querystring: z.object({ includeArchived: z.coerce.boolean().default(false) }).strict(),
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { includeArchived } = request.query as { includeArchived: boolean };
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const rows = await client.query(
          `SELECT * FROM categories WHERE workspace_id=$1 ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY is_builtin DESC,name`,
          [auth.workspaceId],
        );
        return { items: rows.rows.map(camel) };
      });
    },
  );
  app.post(
    '/api/v1/categories',
    {
      schema: { tags: ['categories'], security: [{ bearerAuth: [] }], body: insertCategorySchema },
    },
    async (request, reply) => {
      const auth = await requireAuth(request);
      const input = insertCategorySchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const row = await client.query(
          'INSERT INTO categories(workspace_id,name,icon,color) VALUES($1,$2,$3,$4) RETURNING *',
          [auth.workspaceId, input.name, input.icon ?? 'tag', input.color ?? '#168575'],
        );
        reply.code(201);
        return { item: camel(row.rows[0] ?? {}) };
      });
    },
  );
  app.patch(
    '/api/v1/categories/:id',
    {
      schema: {
        tags: ['categories'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: categoryUpdateSchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const input = categoryUpdateSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => ({
        item: await updateVersioned(client, 'categories', id, auth.workspaceId, input.version, {
          name: input.name,
          icon: input.icon,
          color: input.color,
        }),
      }));
    },
  );
  app.post(
    '/api/v1/categories/:id/archive',
    {
      schema: {
        tags: ['categories'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: categoryArchiveSchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const { version } = categoryArchiveSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => ({
        item: await updateVersioned(client, 'categories', id, auth.workspaceId, version, {
          archived_at: new Date(),
        }),
      }));
    },
  );
  app.get(
    '/api/v1/payment-methods',
    {
      schema: {
        tags: ['paymentMethods'],
        security: [{ bearerAuth: [] }],
        querystring: z.object({ includeArchived: z.coerce.boolean().default(false) }).strict(),
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { includeArchived } = request.query as { includeArchived: boolean };
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const rows = await client.query(
          `SELECT * FROM payment_methods WHERE workspace_id=$1 ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY nickname`,
          [auth.workspaceId],
        );
        return { items: rows.rows.map(camel) };
      });
    },
  );
  app.post(
    '/api/v1/payment-methods',
    {
      schema: {
        tags: ['paymentMethods'],
        security: [{ bearerAuth: [] }],
        body: paymentMethodCreateSchema,
      },
    },
    async (request, reply) => {
      const auth = await requireAuth(request);
      const input = paymentMethodCreateSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const row = await client.query(
          'INSERT INTO payment_methods(workspace_id,nickname,method_type,last4) VALUES($1,$2,$3,$4) RETURNING *',
          [auth.workspaceId, input.nickname, input.methodType, input.last4 ?? null],
        );
        reply.code(201);
        return { item: camel(row.rows[0] ?? {}) };
      });
    },
  );
  app.patch(
    '/api/v1/payment-methods/:id',
    {
      schema: {
        tags: ['paymentMethods'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: paymentMethodUpdateSchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const input = paymentMethodUpdateSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => ({
        item: await updateVersioned(
          client,
          'payment_methods',
          id,
          auth.workspaceId,
          input.version,
          { nickname: input.nickname, method_type: input.methodType, last4: input.last4 },
        ),
      }));
    },
  );
  app.post(
    '/api/v1/payment-methods/:id/archive',
    {
      schema: {
        tags: ['paymentMethods'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: paymentMethodArchiveSchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const { version } = paymentMethodArchiveSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => ({
        item: await updateVersioned(client, 'payment_methods', id, auth.workspaceId, version, {
          archived_at: new Date(),
        }),
      }));
    },
  );
  app.get(
    '/api/v1/recurring',
    {
      schema: { tags: ['recurring'], security: [{ bearerAuth: [] }], querystring: recurringQuery },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const input = recurringQuery.parse(request.query);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const terms = ['d.workspace_id=$1'],
          values: unknown[] = [auth.workspaceId];
        const add = (clause: string, value: unknown) => {
          values.push(value);
          terms.push(clause.replace('?', `$${values.length}`));
        };
        if (input.status) add('d.status=?', input.status);
        else terms.push("d.status <> 'archived'");
        if (input.type) add('d.type=?', input.type);
        if (input.categoryId) add('d.category_id=?', input.categoryId);
        if (input.paymentMethodId) add('d.payment_method_id=?', input.paymentMethodId);
        if (input.search) {
          values.push(`%${input.search}%`, `%${input.search}%`);
          terms.push(`(d.name ILIKE $${values.length - 1} OR d.notes ILIKE $${values.length})`);
        }
        const order = input.order === 'desc' ? 'DESC' : 'ASC';
        const sort =
          input.sort === 'name'
            ? 'd.name'
            : input.sort === 'normalized_amount'
              ? 'd.expected_amount_minor'
              : 'd.first_due_date';
        const rows = await client.query(
          `SELECT d.*,c.name AS category_name,pm.nickname AS payment_method_name,(SELECT min(o.due_date) FROM payment_occurrences o WHERE o.definition_id=d.id AND o.due_date>=CURRENT_DATE AND o.skipped_at IS NULL AND o.settled_at IS NULL) AS next_due_date FROM recurring_definitions d LEFT JOIN categories c ON c.id=d.category_id AND c.workspace_id=d.workspace_id LEFT JOIN payment_methods pm ON pm.id=d.payment_method_id AND pm.workspace_id=d.workspace_id WHERE ${terms.join(' AND ')} ORDER BY ${sort} ${order},d.id`,
          values,
        );
        const ws = await client.query('SELECT reporting_currency FROM workspaces WHERE id=$1', [
          auth.workspaceId,
        ]);
        return { items: rows.rows.map(camel), reportingCurrency: ws.rows[0]?.reporting_currency };
      });
    },
  );
  app.post(
    '/api/v1/recurring',
    {
      schema: { tags: ['recurring'], security: [{ bearerAuth: [] }], body: recurringCreateSchema },
    },
    async (request, reply) => {
      const auth = await requireAuth(request);
      const input = recurringCreateSchema.parse(request.body);
      const id = crypto.randomUUID();
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        await assertOwnedReference(
          client,
          'categories',
          input.categoryId,
          auth.workspaceId,
          'Category',
        );
        await assertOwnedReference(
          client,
          'payment_methods',
          input.paymentMethodId,
          auth.workspaceId,
          'Payment method',
        );
        const def = await client.query(
          `INSERT INTO recurring_definitions(id,workspace_id,name,type,currency,amount_mode,expected_amount_minor,cadence_unit,custom_interval_value,custom_interval_unit,first_due_date,schedule_origin_date,anchor_day,anchor_is_month_end,installment_count,contract_end_date,category_id,payment_method_id,reminder_offsets_days,icon_key,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *`,
          [
            id,
            auth.workspaceId,
            input.name,
            input.type,
            input.currency,
            input.amountMode,
            input.expectedAmountMinor ?? null,
            input.cadenceUnit,
            input.customIntervalValue ?? null,
            input.customIntervalUnit ?? null,
            input.firstDueDate,
            Number(input.firstDueDate.slice(-2)),
            input.anchorIsMonthEnd ?? false,
            input.installmentCount ?? null,
            input.contractEndDate ?? null,
            input.categoryId ?? null,
            input.paymentMethodId ?? null,
            input.reminderOffsetsDays ?? null,
            input.iconKey ?? null,
            input.notes ?? '',
          ],
        );
        const clock = fixedClock(new Date().toISOString().slice(0, 10));
        const definition = mapDefinition(def.rows[0] ?? {});
        const horizon = rollingHorizon(
          Temporal.PlainDate.from(new Date().toISOString().slice(0, 10)),
          18,
        );
        const occurrences = generateOccurrences(definition, {
          fromDate: input.firstDueDate,
          toDate: horizon.toDate,
          clock,
        });
        for (const occurrence of occurrences)
          await client.query(
            'INSERT INTO payment_occurrences(workspace_id,definition_id,sequence_number,due_date,currency,expected_amount_minor) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(definition_id,due_date) DO NOTHING',
            [
              auth.workspaceId,
              id,
              occurrence.sequence + 1,
              occurrence.dueDate,
              input.currency,
              input.expectedAmountMinor ?? null,
            ],
          );
        reply.code(201);
        return { definition: camel(def.rows[0] ?? {}) };
      });
    },
  );
  app.get(
    '/api/v1/recurring/:id',
    { schema: { tags: ['recurring'], security: [{ bearerAuth: [] }], params: pathId } },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const result = await client.query(
          'SELECT * FROM recurring_definitions WHERE id=$1 AND workspace_id=$2',
          [id, auth.workspaceId],
        );
        if (!result.rows[0]) fail(404, 'NOT_FOUND', 'Recurring item not found');
        const workspace = await client.query('SELECT timezone FROM workspaces WHERE id=$1', [
          auth.workspaceId,
        ]);
        const today = Temporal.Now.zonedDateTimeISO(String(workspace.rows[0]?.timezone ?? 'UTC'))
          .toPlainDate()
          .toString();
        const occ = await client.query(
          'SELECT o.*,COALESCE(sum(t.signed_amount_minor),0)::text AS net_paid_minor FROM payment_occurrences o LEFT JOIN payment_transactions t ON t.occurrence_id=o.id AND t.workspace_id=o.workspace_id WHERE o.definition_id=$1 AND o.workspace_id=$2 AND o.due_date >= $3::date GROUP BY o.id ORDER BY o.due_date LIMIT 12',
          [id, auth.workspaceId, today],
        );
        const history = await client.query(
          'SELECT * FROM payment_transactions WHERE definition_id=$1 AND workspace_id=$2 ORDER BY paid_date DESC,created_at DESC LIMIT 20',
          [id, auth.workspaceId],
        );
        return {
          definition: camel(result.rows[0]),
          nextOccurrence: camel(occ.rows[0] ?? {}),
          futureSchedule: occ.rows.map(camel),
          history: history.rows.map(camel),
        };
      });
    },
  );
  app.patch(
    '/api/v1/recurring/:id',
    {
      schema: {
        tags: ['recurring'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: recurringUpdateSchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const input = recurringUpdateSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        await assertOwnedReference(
          client,
          'categories',
          input.categoryId,
          auth.workspaceId,
          'Category',
        );
        await assertOwnedReference(
          client,
          'payment_methods',
          input.paymentMethodId,
          auth.workspaceId,
          'Payment method',
        );
        const fields: Record<string, unknown> = {
          name: input.name,
          type: input.type,
          currency: input.currency,
          amount_mode: input.amountMode,
          expected_amount_minor: input.expectedAmountMinor,
          cadence_unit: input.cadenceUnit,
          custom_interval_value: input.customIntervalValue,
          custom_interval_unit: input.customIntervalUnit,
          first_due_date: input.firstDueDate,
          anchor_is_month_end: input.anchorIsMonthEnd,
          installment_count: input.installmentCount,
          contract_end_date: input.contractEndDate,
          category_id: input.categoryId,
          payment_method_id: input.paymentMethodId,
          reminder_offsets_days: input.reminderOffsetsDays,
          icon_key: input.iconKey,
          notes: input.notes,
        };
        const result = await client.query(
          `UPDATE recurring_definitions SET ${Object.entries(fields)
            .filter(([, v]) => v !== undefined)
            .map(([k], i) => `${k}=$${i + 4}`)
            .join(
              ',',
            )},version=version+1,updated_at=now() WHERE id=$1 AND workspace_id=$2 AND version=$3 RETURNING *`,
          [
            id,
            auth.workspaceId,
            input.version,
            ...Object.entries(fields)
              .filter(([, v]) => v !== undefined)
              .map(([, v]) => v),
          ],
        );
        if (!result.rows[0]) {
          const current = await client.query(
            'SELECT * FROM recurring_definitions WHERE id=$1 AND workspace_id=$2',
            [id, auth.workspaceId],
          );
          if (current.rows[0]) versionConflict(current.rows[0]);
          fail(404, 'NOT_FOUND', 'Recurring item not found');
        }
        const effective = input.effectiveFromDate ?? new Date().toISOString().slice(0, 10);
        if (input.expectedAmountMinor !== undefined || input.amountMode === 'unknown') {
          await client.query(
            'UPDATE payment_occurrences SET expected_amount_minor=$3,version=version+1,updated_at=now() WHERE definition_id=$1 AND workspace_id=$2 AND due_date >= $4 AND skipped_at IS NULL AND NOT EXISTS(SELECT 1 FROM payment_transactions t WHERE t.occurrence_id=payment_occurrences.id AND t.workspace_id=$2 AND t.signed_amount_minor<>0)',
            [id, auth.workspaceId, input.expectedAmountMinor ?? null, effective],
          );
        }
        return { definition: camel(result.rows[0]) };
      });
    },
  );
  app.post(
    '/api/v1/recurring/:id/duplicate',
    {
      schema: {
        tags: ['recurring'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: z
          .object({
            name: z.string().trim().min(1).max(120).optional(),
            firstDueDate: z.iso.date().optional(),
          })
          .strict()
          .optional(),
      },
    },
    async (request, reply) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const input = (request.body ?? {}) as { name?: string; firstDueDate?: string };
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const source = await client.query(
          'SELECT * FROM recurring_definitions WHERE id=$1 AND workspace_id=$2',
          [id, auth.workspaceId],
        );
        if (!source.rows[0]) fail(404, 'NOT_FOUND', 'Recurring item not found');
        const s = source.rows[0];
        const newid = crypto.randomUUID();
        const first = input.firstDueDate ?? String(s.first_due_date).slice(0, 10);
        const duplicate = await client.query(
          'INSERT INTO recurring_definitions(id,workspace_id,name,type,currency,amount_mode,expected_amount_minor,cadence_unit,custom_interval_value,custom_interval_unit,first_due_date,schedule_origin_date,anchor_day,anchor_is_month_end,installment_count,contract_end_date,category_id,payment_method_id,reminder_offsets_days,icon_key,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING *',
          [
            newid,
            auth.workspaceId,
            input.name ?? s.name,
            s.type,
            s.currency,
            s.amount_mode,
            s.expected_amount_minor,
            s.cadence_unit,
            s.custom_interval_value,
            s.custom_interval_unit,
            first,
            Number(first.slice(-2)),
            s.anchor_is_month_end,
            s.installment_count,
            s.contract_end_date,
            s.category_id,
            s.payment_method_id,
            s.reminder_offsets_days,
            s.icon_key,
            s.notes,
          ],
        );
        reply.code(201);
        return { definition: camel(duplicate.rows[0] ?? {}) };
      });
    },
  );
  app.post(
    '/api/v1/recurring/:id/pause',
    {
      schema: {
        tags: ['recurring'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: recurringLifecycleSchema,
      },
    },
    async (request) => lifecycle(app, request, 'pause'),
  );
  app.post(
    '/api/v1/recurring/:id/cancel',
    {
      schema: {
        tags: ['recurring'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: recurringLifecycleSchema,
      },
    },
    async (request) => lifecycle(app, request, 'cancel'),
  );
  app.post(
    '/api/v1/recurring/:id/archive',
    {
      schema: {
        tags: ['recurring'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: versionSchema,
      },
    },
    async (request) => lifecycle(app, request, 'archive'),
  );
  app.post(
    '/api/v1/recurring/:id/resume',
    {
      schema: {
        tags: ['recurring'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: recurringResumeSchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const { id } = pathId.parse(request.params);
      const input = recurringResumeSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const updated = await updateVersioned(
          client,
          'recurring_definitions',
          id,
          auth.workspaceId,
          input.version,
          {
            status: 'active',
            schedule_origin_date: input.nextDueDate,
            first_due_date: input.nextDueDate,
            anchor_day: Number(input.nextDueDate.slice(-2)),
            anchor_is_month_end: input.anchorIsMonthEnd ?? false,
            paused_from_date: null,
            cancelled_from_date: null,
          },
        );
        const definition = await client.query('SELECT * FROM recurring_definitions WHERE id=$1', [
          id,
        ]);
        const mapped = mapDefinition(definition.rows[0] ?? {});
        const until = rollingHorizon(Temporal.PlainDate.from(input.nextDueDate), 18).toDate;
        const list = generateOccurrences(mapped, {
          fromDate: input.nextDueDate,
          toDate: until,
          clock: fixedClock(input.nextDueDate),
        });
        for (const o of list)
          await client.query(
            'INSERT INTO payment_occurrences(workspace_id,definition_id,sequence_number,due_date,currency,expected_amount_minor) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(definition_id,due_date) DO NOTHING',
            [
              auth.workspaceId,
              id,
              o.sequence + 1,
              o.dueDate,
              definition.rows[0]?.currency,
              definition.rows[0]?.expected_amount_minor,
            ],
          );
        return { definition: updated };
      });
    },
  );
  app.get(
    '/api/v1/occurrences',
    {
      schema: {
        tags: ['occurrences'],
        security: [{ bearerAuth: [] }],
        querystring: occurrenceQuery,
      },
    },
    async (request) => {
      const auth = await requireAuth(request);
      const input = occurrenceQuery.parse(request.query);
      const months = Temporal.PlainDate.from(input.from).until(input.to, {
        largestUnit: 'months',
      }).months;
      if (months > 36 || Temporal.PlainDate.compare(input.to, input.from) < 0)
        fail(400, 'BAD_REQUEST', 'Occurrence range must be ordered and at most 36 months');
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const definitions = await client.query(
          "SELECT * FROM recurring_definitions WHERE workspace_id=$1 AND status <> 'archived'",
          [auth.workspaceId],
        );
        for (const row of definitions.rows) {
          const definition = mapDefinition(row);
          const generated = generateOccurrences(definition, {
            fromDate: input.from,
            toDate: input.to,
            clock: fixedClock(input.from),
            maxRangeMonths: 36,
          });
          for (const occurrence of generated) {
            await client.query(
              'INSERT INTO payment_occurrences(workspace_id,definition_id,sequence_number,due_date,currency,expected_amount_minor) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(definition_id,due_date) DO NOTHING',
              [
                auth.workspaceId,
                definition.id,
                occurrence.sequence + 1,
                occurrence.dueDate,
                row.currency,
                row.expected_amount_minor,
              ],
            );
          }
        }
        const cond = ['o.workspace_id=$1', 'o.due_date >= $2', 'o.due_date <= $3'];
        const vals: unknown[] = [auth.workspaceId, input.from, input.to];
        if (input.definitionId) {
          vals.push(input.definitionId);
          cond.push(`o.definition_id=$${vals.length}`);
        }
        const rows = await client.query(
          `SELECT o.*,COALESCE(sum(t.signed_amount_minor),0)::text AS net_paid_minor,COALESCE(json_agg(json_build_object('signedAmountMinor',t.signed_amount_minor)) FILTER(WHERE t.id IS NOT NULL),'[]') AS transactions FROM payment_occurrences o LEFT JOIN payment_transactions t ON t.occurrence_id=o.id AND t.workspace_id=o.workspace_id WHERE ${cond.join(' AND ')} GROUP BY o.id ORDER BY o.due_date`,
          vals,
        );
        const timezone =
          (await client.query('SELECT timezone FROM workspaces WHERE id=$1', [auth.workspaceId]))
            .rows[0]?.timezone ?? 'UTC';
        return { from: input.from, to: input.to, timezone, items: rows.rows.map(camel) };
      });
    },
  );
  app.post(
    '/api/v1/occurrences/:id/skip',
    {
      schema: {
        tags: ['occurrences'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: versionSchema,
      },
    },
    async (request) => occurrenceSkip(request, true),
  );
  app.post(
    '/api/v1/occurrences/:id/unskip',
    {
      schema: {
        tags: ['occurrences'],
        security: [{ bearerAuth: [] }],
        params: pathId,
        body: versionSchema,
      },
    },
    async (request) => occurrenceSkip(request, false),
  );
}
function mapDefinition(row: Record<string, unknown>): RecurrenceDefinition {
  return {
    id: String(row.id),
    type: row.type as RecurrenceDefinition['type'],
    status: row.status as RecurrenceDefinition['status'],
    firstDueDate: civilDate(row.first_due_date),
    scheduleOriginDate: civilDate(row.schedule_origin_date),
    anchorDay: Number(row.anchor_day),
    anchorIsMonthEnd: Boolean(row.anchor_is_month_end),
    cadenceUnit: row.cadence_unit as RecurrenceDefinition['cadenceUnit'],
    customIntervalValue:
      row.custom_interval_value == null ? null : Number(row.custom_interval_value),
    customIntervalUnit:
      (row.custom_interval_unit as RecurrenceDefinition['customIntervalUnit']) ?? null,
    installmentCount: row.installment_count == null ? null : Number(row.installment_count),
    contractEndDate: row.contract_end_date ? civilDate(row.contract_end_date) : null,
    pausedFromDate: row.paused_from_date ? civilDate(row.paused_from_date) : null,
    cancelledFromDate: row.cancelled_from_date ? civilDate(row.cancelled_from_date) : null,
  };
}
async function lifecycle(
  _app: FastifyInstance,
  request: FastifyRequest,
  action: 'pause' | 'cancel' | 'archive',
) {
  const auth = await requireAuth(request);
  const { id } = pathId.parse(request.params);
  const input =
    action === 'archive'
      ? versionSchema.parse(request.body)
      : recurringLifecycleSchema.parse(request.body);
  const version = input.version;
  const effective =
    'effectiveDate' in input ? input.effectiveDate : new Date().toISOString().slice(0, 10);
  return withWorkspaceTransaction(auth.workspaceId, async (client) => {
    const result = await updateVersioned(
      client,
      'recurring_definitions',
      id,
      auth.workspaceId,
      version,
      action === 'archive'
        ? { status: 'archived' }
        : action === 'pause'
          ? { status: 'paused', paused_from_date: effective }
          : { status: 'cancelled', cancelled_from_date: effective },
    );
    let suppressedCount = 0;
    if (action !== 'archive') {
      const removed = await client.query(
        'DELETE FROM payment_occurrences WHERE definition_id=$1 AND workspace_id=$2 AND due_date >= $3 AND skipped_at IS NULL AND NOT EXISTS(SELECT 1 FROM payment_transactions t WHERE t.occurrence_id=payment_occurrences.id)',
        [id, auth.workspaceId, effective],
      );
      suppressedCount = removed.rowCount ?? 0;
    }
    return action === 'pause'
      ? { definition: result, suppressedOccurrenceCount: suppressedCount }
      : action === 'cancel'
        ? { definition: result, providerNotice: 'tracking_only' }
        : { definition: result };
  });
}
async function occurrenceSkip(request: FastifyRequest, skip: boolean) {
  const auth = await requireAuth(request);
  const { id } = pathId.parse(request.params);
  const { version } = versionSchema.parse(request.body);
  return withWorkspaceTransaction(auth.workspaceId, async (client) => {
    const rows = await client.query(
      'SELECT o.*,COALESCE(sum(t.signed_amount_minor),0)::text net_paid FROM payment_occurrences o LEFT JOIN payment_transactions t ON t.occurrence_id=o.id AND t.workspace_id=o.workspace_id WHERE o.id=$1 AND o.workspace_id=$2 GROUP BY o.id',
      [id, auth.workspaceId],
    );
    const row = rows.rows[0];
    if (!row) fail(404, 'NOT_FOUND', 'Occurrence not found');
    if (Number(row.version) !== version) versionConflict(row);
    if (skip && BigInt(String(row.net_paid)) > 0n)
      fail(422, 'VALIDATION_ERROR', 'An occurrence with recorded payments cannot be skipped');
    const updated = await client.query(
      'UPDATE payment_occurrences SET skipped_at=$3,version=version+1,updated_at=now() WHERE id=$1 AND workspace_id=$2 RETURNING *',
      [id, auth.workspaceId, skip ? new Date() : null],
    );
    return { occurrence: camel(updated.rows[0] ?? {}) };
  });
}
