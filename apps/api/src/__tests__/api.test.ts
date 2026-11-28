import { beforeAll, afterAll, afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { pool } from '../db.js';
import { devEmailOutbox } from '../email.js';
import { withWorkspaceTransaction } from '../db.js';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET ??= 'test-only-signing-secret-with-more-than-32-characters';
process.env.DATABASE_URL ??=
  'postgres://subtrackers_app:subtrackers_runtime_local_only@127.0.0.1:55432/subtrackers';

const app = await buildApp();
const createdUserIds: string[] = [];
type Account = {
  userId: string;
  workspaceId: string;
  email: string;
  password: string;
  token: string;
  accessToken: string;
};
async function register(suffix: string): Promise<Account> {
  const email = `api-${suffix}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
  const password = 'LongTestPassword123!';
  const registered = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: {
      email,
      password,
      displayName: `Test ${suffix}`,
      timezone: 'Asia/Bangkok',
      reportingCurrency: 'THB',
    },
  });
  expect(registered.statusCode).toBe(201);
  const body = registered.json() as {
    user: { id: string };
    workspace: { id: string };
    devVerificationToken: string;
  };
  createdUserIds.push(body.user.id);
  const verified = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/verify-email',
    payload: { token: body.devVerificationToken },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { email, password },
  });
  expect(verified.statusCode).toBe(200);
  expect(login.statusCode).toBe(200);
  const session = login.json() as { accessToken: string; refreshToken: string };
  return {
    userId: body.user.id,
    workspaceId: body.workspace.id,
    email,
    password,
    token: session.refreshToken,
    accessToken: session.accessToken,
  };
}

beforeAll(async () => {
  await app.ready();
  await pool.query('SELECT 1');
});
afterAll(async () => {
  for (const id of createdUserIds) await pool.query('DELETE FROM users WHERE id=$1', [id]);
  await app.close();
  await pool.end();
});
afterEach(() => {
  devEmailOutbox.splice(0);
});

describe('real PostgreSQL API integration', () => {
  it('provisions workspace defaults and protects workspace rows at repository and RLS layers', async () => {
    const owner = await register('owner');
    const other = await register('other');
    const listA = await app.inject({
      method: 'GET',
      url: '/api/v1/categories',
      headers: { authorization: `Bearer ${owner.accessToken}` },
    });
    expect(listA.statusCode).toBe(200);
    const items = listA.json().items as Array<{ id: string; name: string; isBuiltin: boolean }>;
    expect(items).toHaveLength(8);
    expect(items.every((item) => item.isBuiltin)).toBe(true);
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers: { authorization: `Bearer ${owner.accessToken}` },
      payload: { name: 'Private category' },
    });
    expect(created.statusCode).toBe(201);
    const id = (created.json().item as { id: string }).id;
    const crossTenant = await app.inject({
      method: 'PATCH',
      url: `/api/v1/categories/${id}`,
      headers: { authorization: `Bearer ${other.accessToken}` },
      payload: { name: 'Stolen', version: 1 },
    });
    expect(crossTenant.statusCode).toBe(404);
    const archiveCrossTenant = await app.inject({
      method: 'POST',
      url: `/api/v1/categories/${id}/archive`,
      headers: { authorization: `Bearer ${other.accessToken}` },
      payload: { version: 1 },
    });
    expect(archiveCrossTenant.statusCode).toBe(404);
    const visibleToOther = await app.inject({
      method: 'GET',
      url: '/api/v1/categories',
      headers: { authorization: `Bearer ${other.accessToken}` },
    });
    expect(
      (visibleToOther.json().items as Array<{ id: string }>).some((item) => item.id === id),
    ).toBe(false);
    const direct = await withWorkspaceTransaction(other.workspaceId, (client) =>
      client.query('SELECT id FROM categories WHERE id=$1', [id]),
    );
    expect(direct.rowCount).toBe(0);
    const forbiddenDelete = await withWorkspaceTransaction(other.workspaceId, (client) =>
      client.query('DELETE FROM categories WHERE id=$1', [id]),
    );
    expect(forbiddenDelete.rowCount).toBe(0);
    const role = await pool.query(
      'SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user',
    );
    expect(role.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
    const rls = await pool.query(
      `SELECT count(*)::int AS count FROM pg_class WHERE relname=ANY($1::text[]) AND relrowsecurity AND relforcerowsecurity`,
      [
        [
          'users',
          'workspaces',
          'refresh_tokens',
          'auth_tokens',
          'notification_preferences',
          'categories',
          'payment_methods',
          'recurring_definitions',
          'payment_occurrences',
          'payment_transactions',
          'fx_rates',
          'idempotency_keys',
          'audit_events',
        ],
      ],
    );
    expect(rls.rows[0]?.count).toBe(13);
  });

  it('rotates refresh tokens, detects replay and revokes the complete family', async () => {
    const account = await register('rotation');
    const rotated = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: account.token },
    });
    expect(rotated.statusCode).toBe(200);
    const nextToken = rotated.json().refreshToken as string;
    const reuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: account.token },
    });
    expect(reuse.statusCode).toBe(401);
    const familyCheck = await withWorkspaceTransaction(account.workspaceId, (client) =>
      client.query(
        "SELECT revoked_at FROM refresh_tokens WHERE token_hash=encode(digest($1,'sha256'),'hex')",
        [nextToken],
      ),
    );
    expect(familyCheck.rows[0]?.revoked_at).not.toBeNull();
    const afterReuse = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: nextToken },
    });
    expect(afterReuse.statusCode).toBe(401);
    const logoutAccount = await register('logout');
    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${logoutAccount.accessToken}` },
      payload: {},
    });
    expect(logout.statusCode).toBe(200);
    const afterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: logoutAccount.token },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('requires verified email, supports single-use password reset and re-authenticated account deletion', async () => {
    const email = `unverified-${Date.now()}@example.test`,
      password = 'LongTestPassword123!';
    const registration = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: { email, password, displayName: 'Unverified' },
    });
    const verifyToken = registration.json().devVerificationToken as string;
    const blocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password },
    });
    expect(blocked.statusCode).toBe(403);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/verify-email',
          payload: { token: verifyToken },
        })
      ).statusCode,
    ).toBe(200);
    await app.inject({ method: 'POST', url: '/api/v1/auth/forgot-password', payload: { email } });
    const resetToken = devEmailOutbox.find((message) => message.kind === 'password_reset')?.token;
    expect(resetToken).toBeTruthy();
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/reset-password',
          payload: { token: resetToken, newPassword: 'NewLongPassword456!' },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/reset-password',
          payload: { token: resetToken, newPassword: 'AgainLongPassword789!' },
        })
      ).statusCode,
    ).toBe(400);
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email, password: 'NewLongPassword456!' },
    });
    expect(login.statusCode).toBe(200);
    const session = login.json() as { accessToken: string };
    const noPassword = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/account',
      headers: { authorization: `Bearer ${session.accessToken}` },
      payload: { confirmPhrase: 'DELETE', password: 'bad' },
    });
    expect(noPassword.statusCode).toBe(401);
    const deleted = await app.inject({
      method: 'DELETE',
      url: '/api/v1/auth/account',
      headers: { authorization: `Bearer ${session.accessToken}` },
      payload: { confirmPhrase: 'DELETE', password: 'NewLongPassword456!' },
    });
    expect(deleted.statusCode).toBe(200);
    expect(
      (await pool.query('SELECT id FROM users WHERE email_normalized=$1', [email])).rowCount,
    ).toBe(0);
  });

  it('creates civil-date schedules and honors version conflict and payment idempotency', async () => {
    const account = await register('billing');
    const headers = { authorization: `Bearer ${account.accessToken}` };
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/recurring',
      headers,
      payload: {
        name: 'Monthly cloud',
        type: 'subscription',
        currency: 'THB',
        amountMode: 'fixed',
        expectedAmountMinor: '72000',
        cadenceUnit: 'monthly',
        firstDueDate: '2026-01-31',
        anchorIsMonthEnd: true,
      },
    });
    expect(created.statusCode).toBe(201);
    const definition = created.json().definition as { id: string; version: number };
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/recurring/${definition.id}`,
      headers,
    });
    const schedule = detail.json().futureSchedule as Array<{ dueDate: string }>;
    const scheduledDates = schedule.map((row) => row.dueDate);
    expect(scheduledDates).toContain('2027-01-31');
    expect(scheduledDates).toContain('2027-02-28');
    expect(scheduledDates).toContain('2027-03-31');
    const updated = await app.inject({
      method: 'PATCH',
      url: `/api/v1/recurring/${definition.id}`,
      headers,
      payload: { version: 1, notes: 'revised' },
    });
    expect(updated.statusCode).toBe(200);
    const stale = await app.inject({
      method: 'PATCH',
      url: `/api/v1/recurring/${definition.id}`,
      headers,
      payload: { version: 1, name: 'stale' },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json().error.details.serverVersion).toBe(2);
    const occurrence = schedule[0];
    const occurrenceRows = await withWorkspaceTransaction(account.workspaceId, (client) =>
      client.query('SELECT id FROM payment_occurrences WHERE definition_id=$1 AND due_date=$2', [
        definition.id,
        occurrence?.dueDate,
      ]),
    );
    const occurrenceId = occurrenceRows.rows[0]?.id as string;
    const key = '9028c920-5d4d-4b36-a5d7-d912c81d6c6c';
    const payload = { amountMinor: '30000', currency: 'THB', paidDate: '2026-01-31' };
    const first = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${occurrenceId}/payments`,
      headers: { ...headers, 'idempotency-key': key },
      payload,
    });
    expect(first.statusCode).toBe(201);
    const replay = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${occurrenceId}/payments`,
      headers: { ...headers, 'idempotency-key': key },
      payload,
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json().transaction.id).toBe(first.json().transaction.id);
    const mismatch = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${occurrenceId}/payments`,
      headers: { ...headers, 'idempotency-key': key },
      payload: { ...payload, amountMinor: '40000' },
    });
    expect(mismatch.statusCode).toBe(409);
    const paymentCount = await withWorkspaceTransaction(account.workspaceId, (client) =>
      client.query(
        'SELECT count(*)::int AS count FROM payment_transactions WHERE occurrence_id=$1',
        [occurrenceId],
      ),
    );
    expect(paymentCount.rows[0]?.count).toBe(1);
    const transactionId = first.json().transaction.id as string;
    const reversal = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${transactionId}/reverse`,
      headers: { ...headers, 'idempotency-key': 'e55a2b0f-015f-456a-908a-d541b31c2752' },
      payload: { reason: 'Duplicate charge' },
    });
    expect(reversal.statusCode).toBe(201);
    const doubleReverse = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${transactionId}/reverse`,
      headers: { ...headers, 'idempotency-key': 'ea33fc88-7b7d-4769-bb65-0b28054230e7' },
      payload: { reason: 'Second attempt' },
    });
    expect(doubleReverse.statusCode).toBe(409);
    const skippableOccurrence = schedule[2];
    expect(skippableOccurrence).toBeTruthy();
    const skippableRows = await withWorkspaceTransaction(account.workspaceId, (client) =>
      client.query('SELECT id FROM payment_occurrences WHERE definition_id=$1 AND due_date=$2', [
        definition.id,
        skippableOccurrence?.dueDate,
      ]),
    );
    const skippableId = String(skippableRows.rows[0]?.id);
    const skipped = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${skippableId}/skip`,
      headers,
      payload: { version: 1 },
    });
    expect(skipped.statusCode).toBe(200);
    const unskipped = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${skippableId}/unskip`,
      headers,
      payload: { version: 2 },
    });
    expect(unskipped.statusCode).toBe(200);
    const mutation = {
      mutationId: '6ba230b1-545a-4d58-9016-f33e6768a7a2',
      idempotencyKey: '8d53bb14-7b55-45bc-98b7-293caa65b990',
      entity: 'occurrence',
      operation: 'skip',
      entityId: skippableId,
      baseVersion: 3,
      payload: {},
    };
    const syncBatch = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/mutations',
      headers,
      payload: { mutations: [mutation] },
    });
    expect(syncBatch.statusCode).toBe(200);
    expect(syncBatch.json().results[0].status).toBe('applied');
    const syncReplay = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/mutations',
      headers,
      payload: { mutations: [mutation] },
    });
    expect(syncReplay.json().results[0].status).toBe('replayed');
    const syncConflict = await app.inject({
      method: 'POST',
      url: '/api/v1/sync/mutations',
      headers,
      payload: {
        mutations: [
          {
            ...mutation,
            mutationId: 'a7e02e7c-f73b-4f0c-9adc-4b7a6b9e9eab',
            idempotencyKey: 'a6612897-54e0-479e-80a4-1f7b948bac65',
          },
        ],
      },
    });
    expect(syncConflict.json().results[0].status).toBe('conflict');
    const nextOccurrence = schedule[1];
    expect(nextOccurrence).toBeTruthy();
    const nextRows = await withWorkspaceTransaction(account.workspaceId, (client) =>
      client.query('SELECT id FROM payment_occurrences WHERE definition_id=$1 AND due_date=$2', [
        definition.id,
        nextOccurrence?.dueDate,
      ]),
    );
    const nextPayment = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${nextRows.rows[0]?.id as string}/payments`,
      headers: { ...headers, 'idempotency-key': '31377a8a-c7da-4f83-b958-50458db5e390' },
      payload: { amountMinor: '72000', currency: 'THB', paidDate: nextOccurrence?.dueDate },
    });
    expect(nextPayment.statusCode).toBe(201);
    const correction = await app.inject({
      method: 'POST',
      url: `/api/v1/transactions/${nextPayment.json().transaction.id as string}/correct`,
      headers: { ...headers, 'idempotency-key': '88e5ca26-7968-4ecb-b5b9-4917a0db9dfb' },
      payload: {
        amountMinor: '70000',
        paidDate: nextOccurrence?.dueDate,
        reason: 'Receipt correction',
      },
    });
    expect(correction.statusCode).toBe(201);
    const usdDefinitionResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/recurring',
      headers,
      payload: {
        name: 'USD service',
        type: 'subscription',
        currency: 'USD',
        amountMode: 'fixed',
        expectedAmountMinor: '1000',
        cadenceUnit: 'monthly',
        firstDueDate: schedule[1]?.dueDate,
      },
    });
    expect(usdDefinitionResponse.statusCode).toBe(201);
    const usdDefinitionId = usdDefinitionResponse.json().definition.id as string;
    const usdOccurrence = await withWorkspaceTransaction(account.workspaceId, (client) =>
      client.query(
        'SELECT id,due_date FROM payment_occurrences WHERE definition_id=$1 ORDER BY due_date LIMIT 1',
        [usdDefinitionId],
      ),
    );
    const missingFxPayment = await app.inject({
      method: 'POST',
      url: `/api/v1/occurrences/${usdOccurrence.rows[0]?.id as string}/payments`,
      headers: { ...headers, 'idempotency-key': 'cf3e5d04-2d33-43e3-b981-4768fa280504' },
      payload: {
        amountMinor: '1000',
        currency: 'USD',
        paidDate: String(usdOccurrence.rows[0]?.due_date).slice(0, 10),
      },
    });
    expect(missingFxPayment.statusCode).toBe(201);
    expect(missingFxPayment.json().transaction.reportingAmountMinor).toBeNull();
    const paused = await app.inject({
      method: 'POST',
      url: `/api/v1/recurring/${definition.id}/pause`,
      headers,
      payload: { version: 2, effectiveDate: '2027-03-01' },
    });
    expect(paused.statusCode).toBe(200);
    const resumed = await app.inject({
      method: 'POST',
      url: `/api/v1/recurring/${definition.id}/resume`,
      headers,
      payload: { version: 3, nextDueDate: '2027-04-30', anchorIsMonthEnd: true },
    });
    expect(resumed.statusCode).toBe(200);
    const cancelled = await app.inject({
      method: 'POST',
      url: `/api/v1/recurring/${definition.id}/cancel`,
      headers,
      payload: { version: 4, effectiveDate: '2027-05-01' },
    });
    expect(cancelled.statusCode).toBe(200);
    const archived = await app.inject({
      method: 'POST',
      url: `/api/v1/recurring/${definition.id}/archive`,
      headers,
      payload: { version: 5 },
    });
    expect(archived.statusCode).toBe(200);
  });

  it('exports BOM CSV with formula neutralization and responds to DB health checks', async () => {
    const account = await register('export');
    const headers = { authorization: `Bearer ${account.accessToken}` };
    expect((await app.inject({ method: 'GET', url: '/health' })).json().db).toBe('ok');
    const fx = await app.inject({
      method: 'PUT',
      url: '/api/v1/fx-rates',
      headers,
      payload: {
        baseCurrency: 'USD',
        quoteCurrency: 'THB',
        rateDecimal: '35.5',
        rateDate: '2026-11-20',
        source: 'test',
      },
    });
    expect(fx.statusCode).toBe(200);
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/fx-rates?quoteCurrency=THB', headers }))
        .statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/overview?month=2026-11', headers }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/insights?from=2026-11&to=2026-11',
          headers,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (await app.inject({ method: 'GET', url: '/api/v1/sync/pull', headers })).json().fullSync,
    ).toBe(true);
    const category = await app.inject({
      method: 'POST',
      url: '/api/v1/categories',
      headers,
      payload: { name: '=malicious' },
    });
    expect(category.statusCode).toBe(201);
    const csv = await app.inject({ method: 'GET', url: '/api/v1/export?format=csv', headers });
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body.startsWith('\uFEFF')).toBe(true);
    expect(csv.body).toContain('""name"":""=malicious""');
    const json = await app.inject({ method: 'GET', url: '/api/v1/export?format=json', headers });
    expect(json.json().data.categories.length).toBeGreaterThan(0);
  });
});
