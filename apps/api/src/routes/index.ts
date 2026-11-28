import type { FastifyInstance } from 'fastify';
import type { EmailPort } from '../email.js';
import { registerAuthRoutes } from './auth.js';
import { registerCoreRoutes } from './core.js';
import { registerFinanceRoutes } from './finance.js';

export async function registerRoutes(app: FastifyInstance, email: EmailPort): Promise<void> {
  await registerAuthRoutes(app, email);
  await registerCoreRoutes(app);
  await registerFinanceRoutes(app);
}
