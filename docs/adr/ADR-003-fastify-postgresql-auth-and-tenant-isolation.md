# ADR-003: Fastify 5, PostgreSQL 16, Auth Token Hygiene & Tenant Isolation

- **Status:** Accepted
- **Date:** 2026-11-28
- **Decision Makers:** Analyst Architect Agent
- **Related Requirements:** `FR-01`, `FR-16`, `NFR-01`, `NFR-02`, `NFR-05`, `NFR-07`

## Context
SubTrackers stores private personal financial records and requires verified email authentication, password reset, account deletion, strict workspace isolation, OpenAPI 3.1 contracts, and high-integrity transactional writes on Node `26.8.1` with Docker PostgreSQL 16.

## Decision
1. **API Framework & Contract Generation:** Use `fastify@5.x`, `fastify-type-provider-zod@7.x`, `@fastify/swagger@9.x` (OpenAPI `3.1.0`), `pg@8.x` (pure JS driver with parameterized `$1` queries), `node-pg-migrate@9.x`, and `jose@6.x`. Export and diff-check `apps/api/openapi/openapi.json` in CI. Avoid Zod `.transform()` in route schemas used for OpenAPI generation.
2. **Password Hashing:** Use built-in async `node:crypto.scrypt` with unique CSPRNG 16-byte salt, versioned parameter encoding (`scrypt$N$r$p$salt$hash`), constant-time `timingSafeEqual`, explicit `maxmem` (`>=256 MiB` for production `N=2^17, r=8, p=1`), and a concurrency semaphore to prevent memory DoS.
3. **Short-Lived Access JWT + Rotating Refresh Tokens (RFC 9700):**
   - Access JWT TTL: 10 minutes, validated against allow-listed `alg`, `iss`, `aud`, `exp`, `kid`, carrying `sub` (`userId`) and `wid` (`workspaceId`) with zero PII. Held in memory on mobile.
   - Refresh tokens: 32-byte CSPRNG opaque tokens stored SHA-256 hashed in `refresh_tokens` with `family_id`. Every refresh rotates atomically; presenting an already-used refresh token immediately revokes the entire `family_id`. Mobile persists only the refresh token in `expo-secure-store`.
   - Email verification and password reset tokens are single-use, short-lived, and stored SHA-256 hashed in `auth_tokens`.
4. **Two-Layer Tenant Isolation:**
   - Application layer derives `workspaceId` solely from the verified Access JWT and passes it into every repository query (never trusting client-sent workspace IDs).
   - Database layer enables PostgreSQL Row-Level Security (RLS) on all workspace-scoped tables using transaction-local `set_config('app.workspace_id', $1, true)` executed under a restricted non-owner DB role (no `BYPASSRLS`), verified by automated cross-tenant integration tests against Docker PostgreSQL.
5. **Pluggable Email Delivery:** Define `EmailPort` so production uses SMTP/transactional email credentials via env while local dev and integration tests use a deterministic non-production adapter (`BLK-003`).

## Consequences
- **Positive:** Zero native C++ build dependencies on Node 26; strong defense-in-depth against IDOR/cross-tenant leaks and refresh token theft; machine-verifiable OpenAPI 3.1 contract.
- **Negative / Trade-offs:** Requires disciplined transaction scoping (`withWorkspaceTransaction`) and a dedicated non-owner PostgreSQL runtime role in Docker and production setups.
