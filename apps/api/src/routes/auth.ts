import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AuthContext } from '../db.js';
import { timezoneSchema } from '@subtrackers/domain';
import type { EmailPort } from '../email.js';
import { withTransaction, withWorkspaceTransaction } from '../db.js';
import { fail } from '../app.js';
import {
  hashPassword,
  opaqueToken,
  sha256,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from '../security.js';

const emailSchema = z.email().max(320);
const registerSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(10).max(256),
    displayName: z.string().trim().min(1).max(120),
    language: z.enum(['en', 'th']).default('en'),
    timezone: timezoneSchema.default('Asia/Bangkok'),
    reportingCurrency: z
      .string()
      .regex(/^[A-Za-z]{3}$/)
      .default('THB'),
  })
  .strict();
const tokenSchema = z.object({ token: z.string().min(20).max(256) }).strict();
const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(256) }).strict();
const accountSchema = z
  .object({ password: z.string().min(1).max(256), confirmPhrase: z.literal('DELETE') })
  .strict();
const genericEmail = z.object({ email: emailSchema }).strict();
const resetSchema = z
  .object({ token: z.string().min(20), newPassword: z.string().min(10).max(256) })
  .strict();
const refreshSchema = z.object({ refreshToken: z.string().min(32).max(256) }).strict();
const logoutSchema = z.object({ refreshToken: z.string().min(32).max(256).optional() }).strict();

function accessReply(
  context: { userId: string; workspaceId: string; email: string; familyId?: string },
  refreshToken: string,
) {
  return signAccessToken(context).then(async (accessToken) => {
    const result = await withWorkspaceTransaction(context.workspaceId, async (client) => {
      const rows = await client.query(
        'SELECT u.id, u.email, u.display_name, u.email_verified_at, w.id AS workspace_id, w.name, w.language, w.reporting_currency, w.timezone, w.theme FROM users u JOIN workspaces w ON w.owner_user_id=u.id WHERE u.id=$1 AND w.id=$2',
        [context.userId, context.workspaceId],
      );
      return rows.rows[0];
    });
    return {
      accessToken,
      expiresInSeconds: 600,
      refreshToken,
      user: publicUser(result),
      workspace: workspaceDto(result),
    };
  });
}
function publicUser(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    emailVerifiedAt: row.email_verified_at,
  };
}
function workspaceDto(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  return {
    id: row.workspace_id,
    name: row.name,
    language: row.language,
    reportingCurrency: row.reporting_currency,
    timezone: row.timezone,
    theme: row.theme,
  };
}

export async function registerAuthRoutes(app: FastifyInstance, email: EmailPort): Promise<void> {
  app.post(
    '/api/v1/auth/register',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
      schema: { tags: ['auth'], body: registerSchema },
    },
    async (request, reply) => {
      const input = registerSchema.parse(request.body);
      const normalized = input.email.trim().toLowerCase();
      const userId = randomUUID(),
        workspaceId = randomUUID();
      const passwordHash = await hashPassword(input.password);
      const rawToken = opaqueToken();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      try {
        await withTransaction(async (client) => {
          await client.query("SELECT set_config('app.user_id',$1,true)", [userId]);
          await client.query(
            'INSERT INTO users(id,email,email_normalized,password_hash,display_name) VALUES($1,$2,$3,$4,$5)',
            [userId, input.email.trim(), normalized, passwordHash, input.displayName],
          );
          await client.query("SELECT set_config('app.workspace_id',$1,true)", [workspaceId]);
          await client.query(
            'INSERT INTO workspaces(id,owner_user_id,language,reporting_currency,timezone) VALUES($1,$2,$3,$4,$5)',
            [
              workspaceId,
              userId,
              input.language,
              input.reportingCurrency.toUpperCase(),
              input.timezone,
            ],
          );
          await client.query('INSERT INTO notification_preferences(workspace_id) VALUES($1)', [
            workspaceId,
          ]);
          const builtIns = [
            ['ai-software', 'AI & Software', 'sparkles', '#168575'],
            ['entertainment', 'Entertainment', 'play', '#8B5CF6'],
            ['cloud-storage', 'Cloud Storage', 'cloud', '#2563EB'],
            ['utilities', 'Utilities', 'zap', '#D97706'],
            ['insurance', 'Insurance', 'shield', '#0F766E'],
            ['loan', 'Loan', 'landmark', '#DC2626'],
            ['housing', 'Housing', 'house', '#7C3AED'],
            ['other', 'Other', 'tag', '#52635D'],
          ] as const;
          for (const [slug, name, icon, color] of builtIns)
            await client.query(
              'INSERT INTO categories(workspace_id,slug,name,icon,color,is_builtin) VALUES($1,$2,$3,$4,$5,true)',
              [workspaceId, slug, name, icon, color],
            );
          await client.query(
            "INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at) VALUES($1,'email_verify',$2,$3)",
            [userId, sha256(rawToken), expiresAt],
          );
        });
      } catch (error) {
        if ((error as { code?: string }).code === '23505')
          fail(409, 'EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
        throw error;
      }
      await email.send({ to: normalized, kind: 'verify', token: rawToken, expiresAt });
      return reply.code(201).send({
        user: {
          id: userId,
          email: normalized,
          displayName: input.displayName,
          emailVerifiedAt: null,
        },
        workspace: {
          id: workspaceId,
          name: 'Personal',
          language: input.language,
          reportingCurrency: input.reportingCurrency.toUpperCase(),
          timezone: input.timezone,
          theme: 'system',
        },
        verificationRequired: true,
        ...(process.env.NODE_ENV === 'test' || process.env.EMAIL_ADAPTER === 'dev_echo'
          ? { devVerificationToken: rawToken }
          : {}),
      });
    },
  );

  app.post(
    '/api/v1/auth/verify-email',
    { schema: { tags: ['auth'], body: tokenSchema } },
    async (request) => {
      const { token } = tokenSchema.parse(request.body);
      const verified = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.auth_token_hash',$1,true)", [sha256(token)]);
        const result = await client.query(
          "SELECT id,user_id FROM auth_tokens WHERE token_hash=$1 AND purpose='email_verify' AND used_at IS NULL AND expires_at>now() FOR UPDATE",
          [sha256(token)],
        );
        const userId = result.rows[0]?.user_id as string | undefined;
        if (!userId) return false;
        await client.query("SELECT set_config('app.user_id',$1,true)", [userId]);
        await client.query('UPDATE auth_tokens SET used_at=now() WHERE id=$1', [
          result.rows[0]?.id,
        ]);
        await client.query(
          'UPDATE users SET email_verified_at=now(),updated_at=now() WHERE id=$1',
          [userId],
        );
        return true;
      });
      if (!verified) fail(400, 'BAD_REQUEST', 'Verification token is invalid or expired');
      return { verified: true };
    },
  );
  app.post(
    '/api/v1/auth/resend-verify',
    {
      config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
      schema: { tags: ['auth'], body: genericEmail },
    },
    async (request) => {
      const { email: inputEmail } = genericEmail.parse(request.body);
      const issued = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.login_email',$1,true)", [
          inputEmail.toLowerCase(),
        ]);
        const user = await client.query(
          'SELECT id,email_normalized,email_verified_at FROM users WHERE email_normalized=$1',
          [inputEmail.toLowerCase()],
        );
        const row = user.rows[0];
        if (!row || row.email_verified_at) return null;
        await client.query("SELECT set_config('app.user_id',$1,true)", [row.id]);
        const token = opaqueToken(),
          expiresAt = new Date(Date.now() + 86400000).toISOString();
        await client.query(
          "UPDATE auth_tokens SET used_at=now() WHERE user_id=$1 AND purpose='email_verify' AND used_at IS NULL",
          [row.id],
        );
        await client.query(
          "INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at) VALUES($1,'email_verify',$2,$3)",
          [row.id, sha256(token), expiresAt],
        );
        return { email: String(row.email_normalized), token, expiresAt };
      });
      if (issued)
        await email.send({
          to: issued.email,
          kind: 'verify',
          token: issued.token,
          expiresAt: issued.expiresAt,
        });
      return { sent: true };
    },
  );
  app.post(
    '/api/v1/auth/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
      schema: { tags: ['auth'], body: loginSchema },
    },
    async (request) => {
      const input = loginSchema.parse(request.body);
      const result = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.login_email',$1,true)", [
          input.email.toLowerCase(),
        ]);
        return client.query(
          'SELECT id,email,password_hash,email_verified_at FROM users WHERE email_normalized=$1',
          [input.email.toLowerCase()],
        );
      });
      const row = result.rows[0];
      if (!row || !(await verifyPassword(input.password, row.password_hash)))
        fail(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
      if (!row.email_verified_at)
        fail(403, 'EMAIL_NOT_VERIFIED', 'Verify your email before signing in');
      const workspaceId = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.user_id',$1,true)", [row.id]);
        const workspace = await client.query('SELECT id FROM workspaces WHERE owner_user_id=$1', [
          row.id,
        ]);
        return workspace.rows[0]?.id as string | undefined;
      });
      if (!workspaceId) fail(401, 'UNAUTHENTICATED', 'Email or password is incorrect');
      const refresh = opaqueToken(),
        familyId = randomUUID();
      const context = { userId: row.id, workspaceId, email: row.email, familyId };
      await withWorkspaceTransaction(context.workspaceId, async (client) =>
        client.query(
          "INSERT INTO refresh_tokens(user_id,workspace_id,family_id,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 days')",
          [context.userId, context.workspaceId, familyId, sha256(refresh)],
        ),
      );
      return accessReply(context, refresh);
    },
  );
  app.post(
    '/api/v1/auth/refresh',
    {
      config: { rateLimit: { max: 20, timeWindow: '15 minutes' } },
      schema: { tags: ['auth'], body: refreshSchema },
    },
    async (request) => {
      const { refreshToken } = refreshSchema.parse(request.body),
        hash = sha256(refreshToken);
      const rotated = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.refresh_token_hash',$1,true)", [hash]);
        const locked = await client.query(
          'SELECT * FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE',
          [hash],
        );
        const old = locked.rows[0];
        if (!old) return { invalid: true as const };
        await client.query("SELECT set_config('app.workspace_id',$1,true)", [old.workspace_id]);
        if (old.used_at || old.revoked_at || new Date(old.expires_at).getTime() <= Date.now()) {
          if (old.used_at)
            await client.query('UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1', [
              old.family_id,
            ]);
          return { invalid: true as const };
        }
        const next = opaqueToken();
        const inserted = await client.query(
          "INSERT INTO refresh_tokens(user_id,workspace_id,family_id,token_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '30 days') RETURNING id",
          [old.user_id, old.workspace_id, old.family_id, sha256(next)],
        );
        await client.query(
          'UPDATE refresh_tokens SET used_at=now(),replaced_by_token_id=$2 WHERE id=$1',
          [old.id, inserted.rows[0]?.id],
        );
        await client.query("SELECT set_config('app.user_id',$1,true)", [old.user_id]);
        const user = await client.query('SELECT email FROM users WHERE id=$1', [old.user_id]);
        // The JWT is constructed after the transaction has committed by returning its claims and token.
        return {
          invalid: false as const,
          context: {
            userId: old.user_id,
            workspaceId: old.workspace_id,
            email: user.rows[0]?.email ?? '',
            familyId: old.family_id,
          },
          refresh: next,
        };
      });
      if (rotated.invalid) fail(401, 'UNAUTHENTICATED', 'Refresh token is invalid');
      return signAccessToken(rotated.context).then((accessToken) => ({
        accessToken,
        expiresInSeconds: 600,
        refreshToken: rotated.refresh,
      }));
    },
  );
  app.post(
    '/api/v1/auth/logout',
    { schema: { tags: ['auth'], security: [{ bearerAuth: [] }], body: logoutSchema } },
    async (request) => {
      const context = await requireAuth(request);
      const { refreshToken } = logoutSchema.parse(request.body);
      if (context.familyId) {
        await withWorkspaceTransaction(context.workspaceId, async (client) => {
          await client.query('UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1', [
            context.familyId,
          ]);
        });
      } else if (refreshToken) {
        await withWorkspaceTransaction(context.workspaceId, async (client) => {
          const token = await client.query(
            'SELECT family_id FROM refresh_tokens WHERE token_hash=$1 AND user_id=$2',
            [sha256(refreshToken), context.userId],
          );
          if (token.rows[0])
            await client.query('UPDATE refresh_tokens SET revoked_at=now() WHERE family_id=$1', [
              token.rows[0].family_id,
            ]);
        });
      }
      return { loggedOut: true };
    },
  );
  app.post(
    '/api/v1/auth/forgot-password',
    {
      config: { rateLimit: { max: 3, timeWindow: '1 hour' } },
      schema: { tags: ['auth'], body: genericEmail },
    },
    async (request) => {
      const { email: inputEmail } = genericEmail.parse(request.body);
      const issued = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.login_email',$1,true)", [
          inputEmail.toLowerCase(),
        ]);
        const user = await client.query(
          'SELECT id,email_normalized FROM users WHERE email_normalized=$1',
          [inputEmail.toLowerCase()],
        );
        const row = user.rows[0];
        if (!row) return null;
        await client.query("SELECT set_config('app.user_id',$1,true)", [row.id]);
        const token = opaqueToken(),
          expiresAt = new Date(Date.now() + 3600000).toISOString();
        await client.query(
          "UPDATE auth_tokens SET used_at=now() WHERE user_id=$1 AND purpose='password_reset' AND used_at IS NULL",
          [row.id],
        );
        await client.query(
          "INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at) VALUES($1,'password_reset',$2,$3)",
          [row.id, sha256(token), expiresAt],
        );
        return { email: String(row.email_normalized), token, expiresAt };
      });
      if (issued)
        await email.send({
          to: issued.email,
          kind: 'password_reset',
          token: issued.token,
          expiresAt: issued.expiresAt,
        });
      return { sent: true };
    },
  );
  app.post(
    '/api/v1/auth/reset-password',
    { schema: { tags: ['auth'], body: resetSchema } },
    async (request) => {
      const { token, newPassword } = resetSchema.parse(request.body);
      const user = await withTransaction(async (client) => {
        await client.query("SELECT set_config('app.auth_token_hash',$1,true)", [sha256(token)]);
        const locked = await client.query(
          "SELECT user_id FROM auth_tokens WHERE token_hash=$1 AND purpose='password_reset' AND used_at IS NULL AND expires_at>now() FOR UPDATE",
          [sha256(token)],
        );
        if (!locked.rows[0]) fail(400, 'BAD_REQUEST', 'Reset token is invalid or expired');
        await client.query("SELECT set_config('app.user_id',$1,true)", [locked.rows[0].user_id]);
        await client.query('UPDATE auth_tokens SET used_at=now() WHERE token_hash=$1', [
          sha256(token),
        ]);
        const workspace = await client.query('SELECT id FROM workspaces WHERE owner_user_id=$1', [
          locked.rows[0].user_id,
        ]);
        if (workspace.rows[0])
          await client.query("SELECT set_config('app.workspace_id',$1,true)", [
            workspace.rows[0].id,
          ]);
        await client.query(
          'UPDATE refresh_tokens SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
          [locked.rows[0].user_id],
        );
        await client.query('UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1', [
          locked.rows[0].user_id,
          await hashPassword(newPassword),
        ]);
        return locked.rows[0].user_id as string;
      });
      void user;
      return { reset: true };
    },
  );
  app.get(
    '/api/v1/auth/me',
    { schema: { tags: ['auth'], security: [{ bearerAuth: [] }] } },
    async (request) => {
      const context = await requireAuth(request);
      return withWorkspaceTransaction(context.workspaceId, async (client) => {
        const result = await client.query(
          'SELECT u.id,u.email,u.display_name,u.email_verified_at,w.id AS workspace_id,w.name,w.language,w.reporting_currency,w.timezone,w.theme,np.reminders_enabled,np.default_offsets_days,np.reminder_local_time FROM users u JOIN workspaces w ON w.owner_user_id=u.id JOIN notification_preferences np ON np.workspace_id=w.id WHERE u.id=$1 AND w.id=$2',
          [context.userId, context.workspaceId],
        );
        return {
          user: publicUser(result.rows[0]),
          workspace: workspaceDto(result.rows[0]),
          notificationPreferences: notificationDto(result.rows[0]),
        };
      });
    },
  );
  app.delete(
    '/api/v1/auth/account',
    { schema: { tags: ['auth'], security: [{ bearerAuth: [] }], body: accountSchema } },
    async (request) => {
      const context = await requireAuth(request),
        input = accountSchema.parse(request.body);
      const user = await withWorkspaceTransaction(context.workspaceId, (client) =>
        client.query('SELECT password_hash FROM users WHERE id=$1', [context.userId]),
      );
      if (!user.rows[0] || !(await verifyPassword(input.password, user.rows[0].password_hash)))
        fail(401, 'UNAUTHENTICATED', 'Password confirmation failed');
      await withWorkspaceTransaction(context.workspaceId, async (client) => {
        await client.query(
          "INSERT INTO audit_events(workspace_id,actor_user_id,event_type,entity_type,entity_id,metadata) VALUES($1,$2::uuid,'account.deleted','user',($2::uuid)::text,'{}'::jsonb)",
          [context.workspaceId, context.userId],
        );
        await client.query('DELETE FROM users WHERE id=$1', [context.userId]);
      });
      return {
        deleted: true,
        backupRetentionNotice: 'Backups may retain deleted data until their scheduled expiry.',
      };
    },
  );
}

export async function requireAuth(request: FastifyRequest): Promise<AuthContext> {
  if (!request.authContext) {
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer '))
      fail(401, 'UNAUTHENTICATED', 'Authentication required');
    try {
      request.authContext = await verifyAccessToken(authorization.slice(7));
    } catch {
      fail(401, 'UNAUTHENTICATED', 'Authentication required');
    }
  }
  const context = request.authContext;
  if (!context) fail(401, 'UNAUTHENTICATED', 'Authentication required');
  const result = await withWorkspaceTransaction(context.workspaceId, async (client) =>
    client.query(
      'SELECT u.email,u.email_verified_at FROM users u JOIN workspaces w ON w.owner_user_id=u.id WHERE u.id=$1 AND w.id=$2',
      [context.userId, context.workspaceId],
    ),
  );
  if (!result.rows[0]) fail(401, 'UNAUTHENTICATED', 'Authentication required');
  if (!result.rows[0].email_verified_at)
    fail(403, 'EMAIL_NOT_VERIFIED', 'Verify your email before using this endpoint');
  return {
    userId: context.userId,
    workspaceId: context.workspaceId,
    email: result.rows[0].email as string,
    ...(context.familyId ? { familyId: context.familyId } : {}),
  };
}
function notificationDto(row: Record<string, unknown> | undefined) {
  if (!row) return null;
  return {
    remindersEnabled: row.reminders_enabled,
    defaultOffsetsDays: row.default_offsets_days,
    reminderLocalTime: row.reminder_local_time,
  };
}
