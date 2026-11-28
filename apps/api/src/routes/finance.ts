import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { Temporal } from '@js-temporal/polyfill';
import {
  calculateAnalytics,
  convertMinorWithHalfEven,
  deriveOccurrenceState,
  parseMinorUnits,
  transactionListQuerySchema,
  recordPaymentSchema,
  transactionReverseSchema,
  transactionCorrectSchema,
  fxQuoteSchema,
  syncMutationsSchema,
} from '@subtrackers/domain';
import { withWorkspaceTransaction } from '../db.js';
import { fail } from '../app.js';
import { requireAuth } from './auth.js';

const uuid = z.uuid(),
  idParam = z.object({ id: uuid }).strict();
const monthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .refine((value) => {
    try {
      Temporal.PlainYearMonth.from(value);
      return true;
    } catch {
      return false;
    }
  });
const overviewQuery = z
  .object({
    month: monthSchema.optional(),
  })
  .strict();
const insightsQuery = z
  .object({
    from: monthSchema.optional(),
    to: monthSchema.optional(),
  })
  .strict();
const exportQuery = z.object({ format: z.enum(['json', 'csv']) }).strict();
const fxQuery = z
  .object({
    quoteCurrency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .optional(),
  })
  .strict();
const syncPullQuery = z.object({ since: z.iso.datetime().optional() }).strict();
function dto(row: Record<string, unknown>) {
  const output: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const parts = k.split('_');
    output[
      (parts[0] ?? k) +
        parts
          .slice(1)
          .map((s) => (s ? s[0]?.toUpperCase() + s.slice(1) : ''))
          .join('')
    ] =
      v instanceof Date
        ? k.endsWith('_date')
          ? v.toISOString().slice(0, 10)
          : v.toISOString()
        : v;
  }
  return output;
}
function digest(input: unknown) {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex');
}
type IdempotencyClaim = { replay: true; status: number; body: unknown } | { replay: false };
async function claimIdempotency(
  client: {
    query: (
      sql: string,
      args?: readonly unknown[],
    ) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  },
  workspaceId: string,
  actorId: string,
  route: string,
  key: string,
  body: unknown,
): Promise<IdempotencyClaim> {
  const requestHash = digest(body);
  const inserted = await client.query(
    "INSERT INTO idempotency_keys(workspace_id,actor_id,route,idempotency_key,request_hash,status) VALUES($1,$2,$3,$4,$5,'in_progress') ON CONFLICT(workspace_id,actor_id,route,idempotency_key) DO NOTHING RETURNING id",
    [workspaceId, actorId, route, key, requestHash],
  );
  if (inserted.rows[0]) return { replay: false };
  const old = await client.query(
    'SELECT request_hash,status,response_status,response_body FROM idempotency_keys WHERE workspace_id=$1 AND actor_id=$2 AND route=$3 AND idempotency_key=$4 FOR UPDATE',
    [workspaceId, actorId, route, key],
  );
  const row = old.rows[0];
  if (!row) fail(500, 'INTERNAL_ERROR', 'Idempotency key unavailable');
  if (row.request_hash !== requestHash)
    fail(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used with a different request');
  if (row.status === 'completed')
    return { replay: true, status: Number(row.response_status), body: row.response_body };
  return { replay: false };
}
async function completeIdempotency(
  client: { query: (sql: string, args?: readonly unknown[]) => Promise<unknown> },
  workspaceId: string,
  actorId: string,
  route: string,
  key: string,
  status: number,
  body: unknown,
) {
  await client.query(
    "UPDATE idempotency_keys SET status='completed',response_status=$5,response_body=$6::jsonb WHERE workspace_id=$1 AND actor_id=$2 AND route=$3 AND idempotency_key=$4",
    [workspaceId, actorId, route, key, status, JSON.stringify(body)],
  );
}
function idempotencyHeader(request: FastifyRequest) {
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || !z.uuid().safeParse(key).success)
    fail(400, 'BAD_REQUEST', 'A UUID Idempotency-Key header is required');
  return key;
}
function dateString(value: unknown) {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}
function serializeBigints(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(serializeBigints);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, serializeBigints(v)]));
  return value;
}
async function occurrenceDto(
  client: {
    query: (sql: string, args?: readonly unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  },
  id: string,
  workspaceId: string,
) {
  const result = await client.query(
    `SELECT o.*,COALESCE(json_agg(json_build_object('signedAmountMinor',t.signed_amount_minor)) FILTER(WHERE t.id IS NOT NULL),'[]') AS transactions FROM payment_occurrences o LEFT JOIN payment_transactions t ON t.occurrence_id=o.id AND t.workspace_id=o.workspace_id WHERE o.id=$1 AND o.workspace_id=$2 GROUP BY o.id`,
    [id, workspaceId],
  );
  const row = result.rows[0];
  if (!row) return null;
  const transactions =
    (row.transactions as Array<{ signedAmountMinor: string | number }> | undefined) ?? [];
  const state = deriveOccurrenceState(
    {
      dueDate: dateString(row.due_date),
      expectedAmountMinor:
        row.expected_amount_minor === null ? null : BigInt(String(row.expected_amount_minor)),
      settledAt: row.settled_at ? String(row.settled_at) : null,
      skippedAt: row.skipped_at ? String(row.skipped_at) : null,
      transactions: transactions.map((t) => ({
        signedAmountMinor: BigInt(String(t.signedAmountMinor)),
      })),
    },
    new Date().toISOString().slice(0, 10),
  );
  return { ...dto(row), ...(serializeBigints(state) as object) };
}
async function fxSnapshot(
  client: {
    query: (sql: string, args?: readonly unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  },
  workspaceId: string,
  base: string,
  target: string,
  amount: bigint,
  paidDate: string,
) {
  if (base.toUpperCase() === target.toUpperCase())
    return {
      reportingAmount: amount.toString(),
      rate: '1',
      rateDate: paidDate,
      source: 'identity',
    };
  const rows = await client.query(
    'SELECT base_currency,quote_currency,rate_decimal,rate_date,source FROM fx_rates WHERE (workspace_id=$1 OR workspace_id IS NULL) AND base_currency=$2 AND quote_currency=$3 AND rate_date <= $4 ORDER BY (workspace_id IS NOT NULL) DESC,rate_date DESC LIMIT 1',
    [workspaceId, base.toUpperCase(), target.toUpperCase(), paidDate],
  );
  const row = rows.rows[0];
  if (!row) return { reportingAmount: null, rate: null, rateDate: null, source: null };
  const amountReporting = convertMinorWithHalfEven(amount, base, target, String(row.rate_decimal));
  return {
    reportingAmount: amountReporting.toString(),
    rate: String(row.rate_decimal),
    rateDate: dateString(row.rate_date),
    source: String(row.source),
  };
}
async function assertOwnedPaymentMethod(
  client: {
    query: (sql: string, args?: readonly unknown[]) => Promise<{ rowCount: number | null }>;
  },
  paymentMethodId: string | undefined,
  workspaceId: string,
) {
  if (!paymentMethodId) return;
  const result = await client.query(
    'SELECT 1 FROM payment_methods WHERE id=$1 AND workspace_id=$2 AND archived_at IS NULL',
    [paymentMethodId, workspaceId],
  );
  if (!result.rowCount)
    fail(422, 'VALIDATION_ERROR', 'Payment method is unavailable in this workspace');
}
function mapAnalytics(
  defs: Record<string, unknown>[],
  occ: Record<string, unknown>[],
  txs: Record<string, unknown>[],
  quotes: Record<string, unknown>[],
  reportingCurrency: string,
  today: string,
  month: string,
) {
  const definitions = defs.map((d) => ({
    id: String(d.id),
    type: d.type as 'subscription',
    status: d.status as 'active',
    firstDueDate: dateString(d.first_due_date),
    scheduleOriginDate: dateString(d.schedule_origin_date),
    anchorDay: Number(d.anchor_day),
    anchorIsMonthEnd: Boolean(d.anchor_is_month_end),
    cadenceUnit: d.cadence_unit as 'monthly',
    customIntervalValue: d.custom_interval_value == null ? null : Number(d.custom_interval_value),
    customIntervalUnit: d.custom_interval_unit as 'month' | null,
    installmentCount: d.installment_count == null ? null : Number(d.installment_count),
    contractEndDate: d.contract_end_date ? dateString(d.contract_end_date) : null,
    pausedFromDate: d.paused_from_date ? dateString(d.paused_from_date) : null,
    cancelledFromDate: d.cancelled_from_date ? dateString(d.cancelled_from_date) : null,
    name: String(d.name),
    categoryId: d.category_id ? String(d.category_id) : null,
    categoryName: d.category_name ? String(d.category_name) : null,
    paymentMethodId: d.payment_method_id ? String(d.payment_method_id) : null,
    paymentMethodName: d.payment_method_name ? String(d.payment_method_name) : null,
    currency: String(d.currency),
    expectedAmountMinor:
      d.expected_amount_minor === null ? null : BigInt(String(d.expected_amount_minor)),
    amountMode: d.amount_mode as 'fixed' | 'estimated' | 'unknown',
  }));
  const occurrences = occ.map((o) => ({
    id: String(o.id),
    definitionId: String(o.definition_id),
    dueDate: dateString(o.due_date),
    currency: String(o.currency),
    expectedAmountMinor:
      o.expected_amount_minor === null ? null : BigInt(String(o.expected_amount_minor)),
    settledAt: o.settled_at ? String(o.settled_at) : null,
    skippedAt: o.skipped_at ? String(o.skipped_at) : null,
    transactions: ((o.transactions ?? []) as Array<Record<string, unknown>>).map((t) => ({
      signedAmountMinor: BigInt(String(t.signedAmountMinor)),
    })),
  }));
  const transactions = txs.map((t) => ({
    id: String(t.id),
    definitionId: String(t.definition_id),
    paidDate: dateString(t.paid_date),
    currency: String(t.currency),
    signedAmountMinor: BigInt(String(t.signed_amount_minor)),
    signedReportingAmountMinor:
      t.signed_reporting_amount_minor === null
        ? null
        : BigInt(String(t.signed_reporting_amount_minor)),
    categoryName: t.category_name ? String(t.category_name) : null,
    paymentMethodId: t.payment_method_id ? String(t.payment_method_id) : null,
    paymentMethodName: t.payment_method_name ? String(t.payment_method_name) : null,
  }));
  const fxQuotes = quotes.map((q) => ({
    baseCurrency: String(q.base_currency),
    quoteCurrency: String(q.quote_currency),
    rateDecimal: String(q.rate_decimal),
    rateDate: dateString(q.rate_date),
    source: String(q.source),
  }));
  return calculateAnalytics({
    definitions,
    occurrences,
    transactions,
    quotes: fxQuotes,
    reportingCurrency,
    todayLocal: today,
    selectedMonth: month,
  });
}
const csvCell = (value: unknown) => {
  const raw = value == null ? '' : String(value);
  const safe = /^[-=+@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
};
export async function registerFinanceRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/v1/occurrences/:id/payments',
    {
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['payments'],
        security: [{ bearerAuth: [] }],
        params: idParam,
        body: recordPaymentSchema,
      },
    },
    async (request, reply) => {
      const auth = await requireAuth(request),
        { id } = idParam.parse(request.params),
        body = recordPaymentSchema.parse(request.body),
        key = idempotencyHeader(request);
      const result = await withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const route = `POST:/api/v1/occurrences/${id}/payments`;
        const claim = await claimIdempotency(
          client,
          auth.workspaceId,
          auth.userId,
          route,
          key,
          body,
        );
        if (claim.replay) return claim;
        const occ = await client.query(
          'SELECT * FROM payment_occurrences WHERE id=$1 AND workspace_id=$2 FOR UPDATE',
          [id, auth.workspaceId],
        );
        const occurrence = occ.rows[0];
        if (!occurrence) fail(404, 'NOT_FOUND', 'Occurrence not found');
        if (occurrence.skipped_at)
          fail(422, 'VALIDATION_ERROR', 'Skipped occurrence cannot be paid');
        const prior = await client.query(
          "SELECT 1 FROM payment_transactions WHERE occurrence_id=$1 AND entry_kind IN ('payment','replacement') AND workspace_id=$2 LIMIT 1",
          [id, auth.workspaceId],
        );
        if (prior.rowCount && String(occurrence.currency) !== body.currency)
          fail(422, 'VALIDATION_ERROR', 'Occurrence currency cannot change after payment');
        if (occurrence.expected_amount_minor === null && !body.settleUnknown)
          fail(
            422,
            'VALIDATION_ERROR',
            'Unknown amount payments must explicitly set settleUnknown',
          );
        const amount = parseMinorUnits(body.amountMinor);
        if (amount <= 0n) fail(422, 'VALIDATION_ERROR', 'Payment must be greater than zero');
        const ws = await client.query('SELECT reporting_currency FROM workspaces WHERE id=$1', [
          auth.workspaceId,
        ]);
        await assertOwnedPaymentMethod(client, body.paymentMethodId, auth.workspaceId);
        const reporting = String(ws.rows[0]?.reporting_currency ?? 'THB');
        const fx = await fxSnapshot(
          client,
          auth.workspaceId,
          body.currency,
          reporting,
          amount,
          body.paidDate,
        );
        const inserted = await client.query(
          `INSERT INTO payment_transactions(workspace_id,occurrence_id,definition_id,entry_kind,client_mutation_id,paid_date,currency,amount_minor,signed_amount_minor,reporting_currency,reporting_fx_rate,reporting_fx_date,reporting_fx_source,reporting_amount_minor,signed_reporting_amount_minor,payment_method_id,note) SELECT $1,o.id,o.definition_id,'payment',$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$10,$11,$12 FROM payment_occurrences o WHERE o.id=$13 AND o.workspace_id=$1 RETURNING *`,
          [
            auth.workspaceId,
            body.clientMutationId ?? null,
            body.paidDate,
            body.currency,
            amount.toString(),
            reporting,
            fx.rate,
            fx.rateDate,
            fx.source,
            fx.reportingAmount,
            body.paymentMethodId ?? null,
            body.note ?? '',
            id,
          ],
        );
        const tx = dto(inserted.rows[0] ?? {});
        if (body.settleUnknown)
          await client.query(
            'UPDATE payment_occurrences SET settled_at=now(),version=version+1,updated_at=now() WHERE id=$1',
            [id],
          );
        const occurrenceDtoResult = await occurrenceDto(client, id, auth.workspaceId);
        const payload = { transaction: tx, occurrence: occurrenceDtoResult };
        await completeIdempotency(client, auth.workspaceId, auth.userId, route, key, 201, payload);
        await client.query(
          "INSERT INTO audit_events(workspace_id,actor_user_id,event_type,entity_type,entity_id,metadata) VALUES($1,$2,'payment.recorded','payment_transaction',$3,'{}')",
          [auth.workspaceId, auth.userId, inserted.rows[0]?.id],
        );
        return { replay: false as const, status: 201, body: payload };
      });
      if (result.replay) {
        reply.code(result.status);
        return result.body;
      }
      reply.code(201);
      return result.body;
    },
  );
  app.get(
    '/api/v1/transactions',
    {
      schema: {
        tags: ['payments'],
        security: [{ bearerAuth: [] }],
        querystring: transactionListQuerySchema,
      },
    },
    async (request) => {
      const auth = await requireAuth(request),
        q = transactionListQuerySchema.parse(request.query);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const cond = ['t.workspace_id=$1'],
          values: unknown[] = [auth.workspaceId];
        const add = (sql: string, val: unknown) => {
          values.push(val);
          cond.push(sql.replace('?', `$${values.length}`));
        };
        if (q.from) add('t.paid_date >= ?::date', q.from);
        if (q.to) add('t.paid_date <= ?::date', q.to);
        if (q.definitionId) add('t.definition_id = ?::uuid', q.definitionId);
        if (q.paymentMethodId) add('t.payment_method_id = ?::uuid', q.paymentMethodId);
        if (q.entryKind) add('t.entry_kind = ?', q.entryKind);
        if (q.categoryId) add('d.category_id = ?::uuid', q.categoryId);
        if (q.search) {
          values.push(`%${q.search}%`);
          const nameParam = `$${values.length}`;
          values.push(`%${q.search}%`);
          const noteParam = `$${values.length}`;
          cond.push(`(d.name ILIKE ${nameParam} OR t.note ILIKE ${noteParam})`);
        }
        values.push(q.limit + 1);
        const rows = await client.query(
          `SELECT t.*,d.name AS definition_name,c.name AS category_name,pm.nickname AS payment_method_name FROM payment_transactions t JOIN recurring_definitions d ON d.id=t.definition_id AND d.workspace_id=t.workspace_id LEFT JOIN categories c ON c.id=d.category_id AND c.workspace_id=d.workspace_id LEFT JOIN payment_methods pm ON pm.id=t.payment_method_id AND pm.workspace_id=t.workspace_id WHERE ${cond.join(' AND ')} ORDER BY t.paid_date DESC,t.created_at DESC LIMIT $${values.length}`,
          values,
        );
        const hasMore = rows.rows.length > q.limit,
          items = rows.rows.slice(0, q.limit);
        const sums = await client.query(
          'SELECT currency,sum(signed_amount_minor)::text AS net FROM payment_transactions WHERE workspace_id=$1 GROUP BY currency',
          [auth.workspaceId],
        );
        return {
          items: items.map(dto),
          nextCursor: hasMore ? String(items.at(-1)?.id ?? '') : null,
          netActualByCurrency: Object.fromEntries(sums.rows.map((row) => [row.currency, row.net])),
        };
      });
    },
  );
  app.post(
    '/api/v1/transactions/:id/reverse',
    {
      schema: {
        tags: ['payments'],
        security: [{ bearerAuth: [] }],
        params: idParam,
        body: transactionReverseSchema,
      },
    },
    async (request, reply) => {
      const auth = await requireAuth(request),
        { id } = idParam.parse(request.params),
        body = transactionReverseSchema.parse(request.body),
        key = idempotencyHeader(request);
      const route = `POST:/api/v1/transactions/${id}/reverse`;
      const result = await withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const claim = await claimIdempotency(
          client,
          auth.workspaceId,
          auth.userId,
          route,
          key,
          body,
        );
        if (claim.replay) return claim;
        const original = (
          await client.query(
            'SELECT * FROM payment_transactions WHERE id=$1 AND workspace_id=$2 FOR UPDATE',
            [id, auth.workspaceId],
          )
        ).rows[0];
        if (!original) fail(404, 'NOT_FOUND', 'Transaction not found');
        if (original.entry_kind === 'reversal' || original.reversed_transaction_id)
          fail(409, 'BAD_REQUEST', 'Transaction is already reversed');
        const priorReversal = await client.query(
          'SELECT 1 FROM payment_transactions WHERE reversed_transaction_id=$1 AND workspace_id=$2 LIMIT 1',
          [id, auth.workspaceId],
        );
        if (priorReversal.rows.length) fail(409, 'BAD_REQUEST', 'Transaction is already reversed');
        const reversal = await client.query(
          `INSERT INTO payment_transactions(workspace_id,occurrence_id,definition_id,entry_kind,reversed_transaction_id,client_mutation_id,paid_date,currency,amount_minor,signed_amount_minor,reporting_currency,reporting_fx_rate,reporting_fx_date,reporting_fx_source,reporting_amount_minor,signed_reporting_amount_minor,payment_method_id,note) VALUES($1,$2,$3,'reversal',$4,$5,$6,$7,$8,-($8::bigint),$9,$10,$11,$12,$13,-($13::bigint),$14,$15) RETURNING *`,
          [
            auth.workspaceId,
            original.occurrence_id,
            original.definition_id,
            id,
            body.clientMutationId ?? null,
            body.paidDate ?? dateString(original.paid_date),
            original.currency,
            original.amount_minor,
            original.reporting_currency,
            original.reporting_fx_rate,
            original.reporting_fx_date,
            original.reporting_fx_source,
            original.reporting_amount_minor,
            original.payment_method_id,
            body.reason ?? 'Reversal',
          ],
        );
        const payload = {
          reversal: dto(reversal.rows[0] ?? {}),
          occurrence: await occurrenceDto(client, String(original.occurrence_id), auth.workspaceId),
        };
        await completeIdempotency(client, auth.workspaceId, auth.userId, route, key, 201, payload);
        return { replay: false as const, status: 201, body: payload };
      });
      reply.code(result.status);
      return result.body;
    },
  );
  app.post(
    '/api/v1/transactions/:id/correct',
    {
      schema: {
        tags: ['payments'],
        security: [{ bearerAuth: [] }],
        params: idParam,
        body: transactionCorrectSchema,
      },
    },
    async (request, reply) => {
      const auth = await requireAuth(request),
        { id } = idParam.parse(request.params),
        body = transactionCorrectSchema.parse(request.body),
        key = idempotencyHeader(request);
      const route = `POST:/api/v1/transactions/${id}/correct`;
      const result = await withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const claim = await claimIdempotency(
          client,
          auth.workspaceId,
          auth.userId,
          route,
          key,
          body,
        );
        if (claim.replay) return claim;
        const original = (
          await client.query(
            'SELECT * FROM payment_transactions WHERE id=$1 AND workspace_id=$2 FOR UPDATE',
            [id, auth.workspaceId],
          )
        ).rows[0];
        if (!original) fail(404, 'NOT_FOUND', 'Transaction not found');
        if (original.entry_kind === 'reversal' || original.reversed_transaction_id)
          fail(409, 'BAD_REQUEST', 'Transaction is already reversed');
        const priorReversal = await client.query(
          'SELECT 1 FROM payment_transactions WHERE reversed_transaction_id=$1 AND workspace_id=$2 LIMIT 1',
          [id, auth.workspaceId],
        );
        if (priorReversal.rows.length) fail(409, 'BAD_REQUEST', 'Transaction is already reversed');
        const amount = parseMinorUnits(body.amountMinor);
        if (amount <= 0n) fail(422, 'VALIDATION_ERROR', 'Payment must be greater than zero');
        await assertOwnedPaymentMethod(client, body.paymentMethodId, auth.workspaceId);
        const rev = await client.query(
          `INSERT INTO payment_transactions(workspace_id,occurrence_id,definition_id,entry_kind,reversed_transaction_id,paid_date,currency,amount_minor,signed_amount_minor,reporting_currency,reporting_fx_rate,reporting_fx_date,reporting_fx_source,reporting_amount_minor,signed_reporting_amount_minor,payment_method_id,note) VALUES($1,$2,$3,'reversal',$4,$5,$6,$7,-($7::bigint),$8,$9,$10,$11,$12,-($12::bigint),$13,$14) RETURNING *`,
          [
            auth.workspaceId,
            original.occurrence_id,
            original.definition_id,
            id,
            body.paidDate,
            original.currency,
            original.amount_minor,
            original.reporting_currency,
            original.reporting_fx_rate,
            original.reporting_fx_date,
            original.reporting_fx_source,
            original.reporting_amount_minor,
            original.payment_method_id,
            body.reason ?? 'Correction',
          ],
        );
        const fx = await fxSnapshot(
          client,
          auth.workspaceId,
          String(original.currency),
          String(original.reporting_currency),
          amount,
          body.paidDate,
        );
        const replacement = await client.query(
          `INSERT INTO payment_transactions(workspace_id,occurrence_id,definition_id,entry_kind,client_mutation_id,paid_date,currency,amount_minor,signed_amount_minor,reporting_currency,reporting_fx_rate,reporting_fx_date,reporting_fx_source,reporting_amount_minor,signed_reporting_amount_minor,payment_method_id,note) VALUES($1,$2,$3,'replacement',$4,$5,$6,$7,$7,$8,$9,$10,$11,$12,$12,$13,$14) RETURNING *`,
          [
            auth.workspaceId,
            original.occurrence_id,
            original.definition_id,
            body.clientMutationId ?? null,
            body.paidDate,
            original.currency,
            amount.toString(),
            original.reporting_currency,
            fx.rate,
            fx.rateDate,
            fx.source,
            fx.reportingAmount,
            body.paymentMethodId ?? original.payment_method_id,
            body.note ?? body.reason ?? 'Corrected payment',
          ],
        );
        const payload = {
          reversal: dto(rev.rows[0] ?? {}),
          replacement: dto(replacement.rows[0] ?? {}),
          occurrence: await occurrenceDto(client, String(original.occurrence_id), auth.workspaceId),
        };
        await completeIdempotency(client, auth.workspaceId, auth.userId, route, key, 201, payload);
        return { replay: false as const, status: 201, body: payload };
      });
      reply.code(result.status);
      return result.body;
    },
  );
  app.get(
    '/api/v1/fx-rates',
    { schema: { tags: ['fx'], security: [{ bearerAuth: [] }], querystring: fxQuery } },
    async (request) => {
      const auth = await requireAuth(request),
        q = fxQuery.parse(request.query);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const rows = await client.query(
          'SELECT * FROM fx_rates WHERE workspace_id=$1 OR workspace_id IS NULL ORDER BY rate_date DESC,base_currency,quote_currency',
          [auth.workspaceId],
        );
        const today = new Date().toISOString().slice(0, 10);
        return {
          items: rows.rows
            .filter(
              (r) =>
                !q.quoteCurrency ||
                String(r.quote_currency).toLowerCase() === q.quoteCurrency.toLowerCase(),
            )
            .map((row) => ({
              ...dto(row),
              isStale:
                Temporal.PlainDate.from(today).since(
                  Temporal.PlainDate.from(dateString(row.rate_date)),
                  { largestUnit: 'days' },
                ).days > 7,
            })),
          staleThresholdDays: 7,
        };
      });
    },
  );
  app.put(
    '/api/v1/fx-rates',
    { schema: { tags: ['fx'], security: [{ bearerAuth: [] }], body: fxQuoteSchema } },
    async (request) => {
      const auth = await requireAuth(request),
        input = fxQuoteSchema.parse(request.body);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const existing = await client.query(
          'SELECT id FROM fx_rates WHERE workspace_id=$1 AND base_currency=$2 AND quote_currency=$3 AND rate_date=$4 AND source=$5',
          [
            auth.workspaceId,
            input.baseCurrency,
            input.quoteCurrency,
            input.rateDate,
            input.source ?? 'manual',
          ],
        );
        const row = existing.rows[0]
          ? await client.query('UPDATE fx_rates SET rate_decimal=$2 WHERE id=$1 RETURNING *', [
              existing.rows[0].id,
              input.rateDecimal,
            ])
          : await client.query(
              'INSERT INTO fx_rates(workspace_id,base_currency,quote_currency,rate_decimal,rate_date,source) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
              [
                auth.workspaceId,
                input.baseCurrency,
                input.quoteCurrency,
                input.rateDecimal,
                input.rateDate,
                input.source ?? 'manual',
              ],
            );
        return { item: dto(row.rows[0] ?? {}) };
      });
    },
  );
  app.get(
    '/api/v1/overview',
    { schema: { tags: ['analytics'], security: [{ bearerAuth: [] }], querystring: overviewQuery } },
    async (request) => {
      const auth = await requireAuth(request),
        q = overviewQuery.parse(request.query);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const ws = (
          await client.query('SELECT reporting_currency,timezone FROM workspaces WHERE id=$1', [
            auth.workspaceId,
          ])
        ).rows[0];
        const today = Temporal.Now.zonedDateTimeISO(String(ws?.timezone ?? 'UTC'))
          .toPlainDate()
          .toString();
        const month = q.month ?? today.slice(0, 7);
        const data = await analyticsInput(
          client,
          auth.workspaceId,
          String(ws?.reporting_currency ?? 'THB'),
          today,
          month,
        );
        const output = mapAnalytics(
          data.definitions,
          data.occurrences,
          data.transactions,
          data.quotes,
          String(ws?.reporting_currency ?? 'THB'),
          today,
          month,
        );
        return serializeBigints({
          month,
          reportingCurrency: output.reportingCurrency,
          timezone: ws?.timezone,
          normalizedMonthlyMinor: output.normalizedMonthlyMinor,
          annualizedMinor: output.annualizedMinor,
          actualPaidMinor: output.actualPaidMinor,
          remainingScheduledMinor: output.remainingScheduledMinor,
          olderOverdueMinor: output.olderOverdueMinor,
          olderOverdueCount: output.olderOverdueCount,
          overdueCount: output.overdueCount,
          upcoming7Days: output.upcoming7Days,
          upcoming30Days: output.upcoming30Days,
          activeDefinitionCount: data.definitions.filter((d) => d.status === 'active').length,
          unknownAmountCount: output.unknownAmountCount,
          missingFxCount: output.missingFxCount,
          fxMetadata: { staleThresholdDays: 7, missingFxItems: output.missingFxCount },
        });
      });
    },
  );
  app.get(
    '/api/v1/insights',
    { schema: { tags: ['analytics'], security: [{ bearerAuth: [] }], querystring: insightsQuery } },
    async (request) => {
      const auth = await requireAuth(request),
        q = insightsQuery.parse(request.query);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const ws = (
          await client.query('SELECT reporting_currency,timezone FROM workspaces WHERE id=$1', [
            auth.workspaceId,
          ])
        ).rows[0];
        const today = Temporal.Now.zonedDateTimeISO(String(ws?.timezone ?? 'UTC'))
          .toPlainDate()
          .toString();
        const month = q.to ?? today.slice(0, 7);
        const from = q.from ?? month;
        const start = Temporal.PlainYearMonth.from(from);
        const end = Temporal.PlainYearMonth.from(month);
        const span = start.until(end, { largestUnit: 'months' }).months;
        if (span < 0 || span > 35)
          fail(400, 'BAD_REQUEST', 'Insight period must be ordered and at most 36 months');
        const data = await analyticsInput(
          client,
          auth.workspaceId,
          String(ws?.reporting_currency ?? 'THB'),
          today,
          month,
        );
        const mapForMonth = (selectedMonth: string) =>
          mapAnalytics(
            data.definitions,
            data.occurrences,
            data.transactions,
            data.quotes,
            data.reporting,
            data.today,
            selectedMonth,
          );
        const output = mapForMonth(month);
        const fxQuoteRows = data.quotes as Array<Record<string, unknown>>;
        const latestFxDate =
          fxQuoteRows
            .map((quote) => String(quote.rateDate ?? ''))
            .filter(Boolean)
            .sort()
            .at(-1) ?? null;
        const fxSources = [
          ...new Set(fxQuoteRows.map((quote) => String(quote.source ?? '')).filter(Boolean)),
        ];
        const monthlyActualVsProjected = Array.from({ length: span + 1 }, (_, index) => {
          const selectedMonth = start.add({ months: index }).toString();
          const summary = mapForMonth(selectedMonth);
          return {
            month: selectedMonth,
            actualMinor: summary.actualPaidMinor,
            projectedMinor: summary.normalizedMonthlyMinor,
          };
        });
        return serializeBigints({
          reportingCurrency: output.reportingCurrency,
          period: { from, to: month },
          categoryDistribution: output.categoryDistribution,
          monthlyActualVsProjected,
          topExpensesByProjected: output.topExpensesByProjected,
          topExpensesByActual: output.topExpensesByActual,
          paymentMethodTotals: output.paymentMethodTotals,
          excludedUnknownItems: output.unknownAmountCount,
          missingFxItems: output.missingFxCount,
          fxMetadata: {
            staleThresholdDays: 7,
            asOf: latestFxDate,
            source: fxSources.length ? fxSources.join(', ') : null,
          },
        });
      });
    },
  );
  app.get(
    '/api/v1/sync/pull',
    { schema: { tags: ['sync'], security: [{ bearerAuth: [] }], querystring: syncPullQuery } },
    async (request) => {
      const auth = await requireAuth(request),
        q = syncPullQuery.parse(request.query);
      return withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const since = q.since ?? null;
        const filters = since ? ' AND updated_at > $2' : '';
        const values = since ? [auth.workspaceId, since] : [auth.workspaceId];
        const workspace = (
          await client.query('SELECT * FROM workspaces WHERE id=$1', [auth.workspaceId])
        ).rows[0];
        const prefs = (
          await client.query('SELECT * FROM notification_preferences WHERE workspace_id=$1', [
            auth.workspaceId,
          ])
        ).rows[0];
        const categories = (
          await client.query(
            `SELECT * FROM categories WHERE workspace_id=$1${filters} ORDER BY name`,
            values,
          )
        ).rows;
        const paymentMethods = (
          await client.query(
            `SELECT * FROM payment_methods WHERE workspace_id=$1${filters} ORDER BY nickname`,
            values,
          )
        ).rows;
        const definitions = (
          await client.query(
            `SELECT * FROM recurring_definitions WHERE workspace_id=$1${filters} ORDER BY name`,
            values,
          )
        ).rows;
        const occurrences = (
          await client.query(
            `SELECT * FROM payment_occurrences WHERE workspace_id=$1${filters} ORDER BY due_date`,
            values,
          )
        ).rows;
        const transactions = (
          await client.query(
            `SELECT * FROM payment_transactions WHERE workspace_id=$1${since ? ' AND created_at > $2' : ''} ORDER BY paid_date`,
            values,
          )
        ).rows;
        const fxRates = (
          await client.query(
            'SELECT * FROM fx_rates WHERE workspace_id=$1 OR workspace_id IS NULL ORDER BY rate_date DESC',
            [auth.workspaceId],
          )
        ).rows;
        return {
          syncCursor: new Date().toISOString(),
          fullSync: !since,
          workspace: dto(workspace ?? {}),
          notificationPreferences: dto(prefs ?? {}),
          categories: categories.map(dto),
          paymentMethods: paymentMethods.map(dto),
          definitions: definitions.map(dto),
          occurrences: occurrences.map(dto),
          transactions: transactions.map(dto),
          fxRates: fxRates.map(dto),
        };
      });
    },
  );
  app.post(
    '/api/v1/sync/mutations',
    { schema: { tags: ['sync'], security: [{ bearerAuth: [] }], body: syncMutationsSchema } },
    async (request) => {
      const auth = await requireAuth(request),
        batch = syncMutationsSchema.parse(request.body);
      const results = [];
      for (const mutation of batch.mutations) {
        try {
          const result = await withWorkspaceTransaction(auth.workspaceId, async (client) => {
            const route = `SYNC:${mutation.entity}:${mutation.operation}:${mutation.entityId ?? 'new'}`;
            const claim = await claimIdempotency(
              client,
              auth.workspaceId,
              auth.userId,
              route,
              mutation.idempotencyKey,
              mutation.payload,
            );
            if (claim.replay)
              return { status: 'replayed', httpStatus: claim.status, data: claim.body };
            if (
              mutation.entity === 'occurrence' &&
              mutation.operation === 'skip' &&
              mutation.entityId
            ) {
              const row = await client.query(
                'UPDATE payment_occurrences SET skipped_at=now(),version=version+1,updated_at=now() WHERE id=$1 AND workspace_id=$2 AND version=$3 RETURNING *',
                [mutation.entityId, auth.workspaceId, mutation.baseVersion],
              );
              if (!row.rows[0]) {
                const current = (
                  await client.query(
                    'SELECT * FROM payment_occurrences WHERE id=$1 AND workspace_id=$2',
                    [mutation.entityId, auth.workspaceId],
                  )
                ).rows[0];
                return {
                  status: 'conflict',
                  httpStatus: 409,
                  conflict: {
                    serverVersion: current?.version,
                    serverRecord: current ? dto(current) : null,
                  },
                };
              }
              const data = dto(row.rows[0]);
              await completeIdempotency(
                client,
                auth.workspaceId,
                auth.userId,
                route,
                mutation.idempotencyKey,
                200,
                data,
              );
              return { status: 'applied', httpStatus: 200, data };
            }
            return {
              status: 'error',
              httpStatus: 422,
              error: {
                code: 'UNSUPPORTED_MUTATION',
                message: 'Mutation is not supported by this server version',
              },
            };
          });
          results.push({ mutationId: mutation.mutationId, ...result });
        } catch (error) {
          results.push({
            mutationId: mutation.mutationId,
            status: 'error',
            httpStatus: 409,
            error: {
              code: (error as { code?: string }).code ?? 'CONFLICT',
              message: 'Mutation could not be applied',
            },
          });
        }
      }
      return { results, serverTime: new Date().toISOString() };
    },
  );
  app.get(
    '/api/v1/export',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
      schema: { tags: ['export'], security: [{ bearerAuth: [] }], querystring: exportQuery },
    },
    async (request, reply) => {
      const auth = await requireAuth(request),
        { format } = exportQuery.parse(request.query);
      const data = await withWorkspaceTransaction(auth.workspaceId, async (client) => {
        const tables = [
          'categories',
          'payment_methods',
          'recurring_definitions',
          'payment_occurrences',
          'payment_transactions',
          'fx_rates',
          'audit_events',
        ];
        const result: Record<string, unknown[]> = {};
        for (const table of tables)
          result[table] = (
            await client.query(`SELECT * FROM ${table} WHERE workspace_id=$1 ORDER BY created_at`, [
              auth.workspaceId,
            ])
          ).rows.map(dto);
        return result;
      });
      if (format === 'json') {
        reply.type('application/json; charset=utf-8');
        return serializeBigints({ exportedAt: new Date().toISOString(), data });
      }
      const rows: unknown[][] = [
        ['record_type', 'record_json'],
        ...Object.entries(data).flatMap(([kind, items]) =>
          items.map((item) => [kind, JSON.stringify(item)]),
        ),
      ];
      const csv = '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
      reply.type('text/csv; charset=utf-8');
      return csv;
    },
  );
}
async function analyticsInput(
  client: {
    query: (sql: string, args?: readonly unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
  },
  workspaceId: string,
  reporting: string,
  today: string,
  month: string,
) {
  const definitions = (
    await client.query(
      'SELECT d.*,c.name category_name,pm.nickname payment_method_name FROM recurring_definitions d LEFT JOIN categories c ON c.id=d.category_id AND c.workspace_id=d.workspace_id LEFT JOIN payment_methods pm ON pm.id=d.payment_method_id AND pm.workspace_id=d.workspace_id WHERE d.workspace_id=$1',
      [workspaceId],
    )
  ).rows;
  const occurrences = (
    await client.query(
      "SELECT o.*,COALESCE(json_agg(json_build_object('signedAmountMinor',t.signed_amount_minor)) FILTER(WHERE t.id IS NOT NULL),'[]') transactions FROM payment_occurrences o LEFT JOIN payment_transactions t ON t.occurrence_id=o.id AND t.workspace_id=o.workspace_id WHERE o.workspace_id=$1 GROUP BY o.id",
      [workspaceId],
    )
  ).rows;
  const transactions = (
    await client.query(
      'SELECT t.*,d.name definition_name,c.name category_name,pm.nickname payment_method_name FROM payment_transactions t JOIN recurring_definitions d ON d.id=t.definition_id AND d.workspace_id=t.workspace_id LEFT JOIN categories c ON c.id=d.category_id AND c.workspace_id=d.workspace_id LEFT JOIN payment_methods pm ON pm.id=t.payment_method_id AND pm.workspace_id=t.workspace_id WHERE t.workspace_id=$1',
      [workspaceId],
    )
  ).rows;
  const quotes = (
    await client.query('SELECT * FROM fx_rates WHERE workspace_id=$1 OR workspace_id IS NULL', [
      workspaceId,
    ])
  ).rows;
  return { definitions, occurrences, transactions, quotes, reporting, today, month };
}
