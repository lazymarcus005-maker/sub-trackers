import 'dotenv/config';
import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { pool } from './db.js';
import { createEmailAdapter } from './email.js';
import { registerRoutes } from './routes/index.js';
import { verifyAccessToken } from './security.js';
import type { AuthContext } from './db.js';

export type AppOptions = { logger?: boolean; useTestRole?: boolean };
declare module 'fastify' {
  interface FastifyRequest {
    authContext: AuthContext | null;
  }
}
export async function buildApp(options: AppOptions = {}) {
  const app = Fastify({
    logger: options.logger
      ? {
          redact: {
            paths: [
              'req.headers.authorization',
              'req.body.password',
              'req.body.refreshToken',
              'req.body.token',
            ],
            censor: '[REDACTED]',
          },
        }
      : false,
    genReqId: () => `req_${randomUUID()}`,
    bodyLimit: 1_048_576,
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.decorateRequest('authContext', null);
  await app.register(cors, { origin: process.env.CORS_ORIGIN?.split(',') ?? false });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'SubTrackers API',
        version: '1.0.0',
        description: 'P0 personal recurring expense API',
      },
      servers: [{ url: process.env.API_PUBLIC_URL ?? 'http://localhost:3000' }],
      components: {
        securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      },
    },
    transform: jsonSchemaTransform,
  });
  app.addHook('preHandler', async (request, reply) => {
    const auth = request.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return;
    try {
      request.authContext = await verifyAccessToken(auth.slice(7));
    } catch {
      await reply
        .code(401)
        .send(errorEnvelope(request.id, 'UNAUTHENTICATED', 'Authentication required'));
    }
  });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      const details = error.issues.map((issue) => ({
        path: issue.path.map(String),
        code: issue.code,
        message: issue.message,
      }));
      return reply
        .code(422)
        .send(errorEnvelope(request.id, 'VALIDATION_ERROR', 'Request validation failed', details));
    }
    if (error && typeof error === 'object' && 'validation' in error && error.validation) {
      return reply
        .code(422)
        .send(
          errorEnvelope(
            request.id,
            'VALIDATION_ERROR',
            'Request validation failed',
            error.validation,
          ),
        );
    }
    const known = error as Error & { statusCode?: number; code?: string; details?: unknown };
    const databaseCode = known.code;
    const status =
      known.statusCode && known.statusCode >= 400 && known.statusCode < 500
        ? known.statusCode
        : databaseCode === '23505'
          ? 409
          : databaseCode === '23503' || databaseCode === '23514'
            ? 422
            : 500;
    const code =
      status === 500
        ? 'INTERNAL_ERROR'
        : known.statusCode
          ? (databaseCode ?? 'BAD_REQUEST')
          : databaseCode === '23505'
            ? 'CONFLICT'
            : 'VALIDATION_ERROR';
    if (status === 500)
      request.log.error(
        { err: { name: known.name, code }, requestId: request.id },
        'request failed',
      );
    return reply
      .code(status)
      .send(
        errorEnvelope(
          request.id,
          code,
          status === 500 ? 'An unexpected error occurred' : known.message,
          known.details,
        ),
      );
  });
  app.get('/health', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', db: 'ok', timestamp: new Date().toISOString() };
    } catch {
      return reply
        .code(503)
        .send({ status: 'error', db: 'unavailable', timestamp: new Date().toISOString() });
    }
  });
  await registerRoutes(app, createEmailAdapter());
  return app;
}
export function errorEnvelope(requestId: string, code: string, message: string, details?: unknown) {
  return { error: { code, message, requestId, ...(details === undefined ? {} : { details }) } };
}
export function fail(statusCode: number, code: string, message: string, details?: unknown): never {
  const error = new Error(message) as Error & {
    statusCode: number;
    code: string;
    details?: unknown;
  };
  error.statusCode = statusCode;
  error.code = code;
  if (details !== undefined) error.details = details;
  throw error;
}
