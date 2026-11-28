# ADR-005: Offline SQLite Cache, Durable Outbox, Idempotency & Conflict Resolution

- **Status:** Accepted
- **Date:** 2026-11-28
- **Decision Makers:** Analyst Architect Agent
- **Related Requirements:** `FR-09`, `FR-15`, `NFR-01`, `NFR-03`

## Context
Users frequently open SubTrackers or record bill payments on unstable mobile networks. Blocking reads behind network spinners violates `NFR-01` (`<=300ms` cached home), while naive retries or silent last-write-wins (LWW) risk duplicating financial payments or quietly clobbering edits made on another device.

## Decision
1. **Local Read Cache + Durable Outbox (`expo-sqlite`):**
   - Persist workspace-scoped `cached_entities` and a durable `mutation_outbox` table in `expo-sqlite` (async APIs + WAL mode).
   - Screens hydrate immediately from local SQLite cache via TanStack Query without blocking spinners; NetInfo is used strictly as a connectivity hint to trigger sync attempts.
   - Every offline write executes in a single local SQLite transaction that updates the cached view (`sync_status = 'pending'`) and enqueues a `mutation_outbox` record with persistent `mutation_id` and `idempotency_key`.
2. **Idempotent, Append-Only Financial Ledger:**
   - All payment, reversal, and correction writes require an `Idempotency-Key` header (backed by PostgreSQL `idempotency_keys` unique on `(workspace_id, actor_id, route, idempotency_key)`) plus unique `(workspace_id, client_mutation_id)` on `payment_transactions`.
   - Claiming the idempotency key, inserting the append-only transaction, and recording the replay payload happen inside one PostgreSQL transaction. Retries after timeout or app restart replay the exact original response without duplicating payments.
   - Posted transactions are never mutated in place; corrections append a linked `reversal` and `replacement` entry.
3. **Optimistic Concurrency & Visible Conflict Resolution:**
   - Editable tables (`recurring_definitions`, `categories`, `payment_methods`, `payment_occurrences`) carry a monotonically increasing integer `version`.
   - Updates execute `WHERE id = $1 AND workspace_id = $2 AND version = $3` and increment `version`. Zero updated rows returns `409 VERSION_CONFLICT` with the current `serverVersion` and `serverRecord`.
   - Mobile NEVER resolves `409` via silent LWW; it transitions the entity to `conflict` and presents the native Resolve Sync Conflict dialog (`Review`, `Keep mine`, `Use server`) showing both local and server values/timestamps.
4. **No Secrets in SQLite:** SQLite holds financial read cache and outbox only; refresh tokens remain exclusively in `expo-secure-store`, and logout/account deletion wipes all SQLite tables cleanly.

## Consequences
- **Positive:** Guarantees zero silent data loss, zero duplicate payments across retries (`CS-13`, `CS-17`, `CS-18`), and safe multi-device concurrent edit handling (`CS-19`).
- **Negative / Trade-offs:** Adds explicit sync state management (`synced`/`pending`/`conflict`/`error`) and conflict UI complexity compared to online-only CRUD, which is required by `FR-15` and `NFR-03`.
