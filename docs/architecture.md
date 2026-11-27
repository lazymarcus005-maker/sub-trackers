# SubTrackers — System Architecture & Technical Specification

**Status:** Authoritative Technical Baseline (SUB-003) · **Date:** 2026-11-28  
**Scope:** P0 MVP (`FR-01`–`FR-16`, `NFR-01`–`NFR-07`) — P1/P2 (`FR-17`–`FR-23`) are architectural extension points only (no exposed P1/P2 endpoints or UI controls in MVP).  
**Aligned With:** [`docs/spec.md`](spec.md), [`docs/research/tech-feasibility.md`](research/tech-feasibility.md), [`docs/ux-ui-spec.md`](ux-ui-spec.md), [`docs/implement-plan.md`](implement-plan.md), and [`docs/adr/`](adr/).

---

## 1. High-Level Clean Architecture & Monorepo Boundaries

SubTrackers follows **Clean Architecture** inside a single **npm workspaces** monorepo so that financial math, recurrence rules, and validation schemas have a single pure TypeScript source of truth shared between the Fastify backend and the React Native Expo mobile app.

```mermaid
flowchart TB
    subgraph Mobile["apps/mobile (React Native 0.88 + Expo SDK 58 + Expo Router)"]
        UI["Native Screens & Design System (5 Tabs + Stacks, EN/TH, Light/Dark)"]
        TQ["TanStack Query (Server State + Cache Hydration)"]
        Sync["Offline Sync Engine (Outbox Flush + Conflict Resolver)"]
        Notif["Local Reminder Scheduler (expo-notifications + Deep Links)"]
        SQLite[("expo-sqlite (Read Cache + Durable Outbox)")]
        SecStore[("expo-secure-store (Refresh Token Only)")]
    end

    subgraph Domain["packages/domain (Pure TypeScript — Zero UI/DB/Node-Native Deps)"]
        Money["Money & ISO 4217 Minor Units + Rational Half-Even FX"]
        Rec["Recurrence Engine (@js-temporal/polyfill PlainDate/ZonedDateTime)"]
        Analytics["Run-Rate, Actual, Remaining, Overdue & Forecast Math"]
        Schemas["Shared Zod v4 Contracts & Error Codes"]
    end

    subgraph API["apps/api (Node 26 + Fastify 5 + OpenAPI 3.1)"]
        Routes["/api/v1/* Route Handlers (fastify-type-provider-zod)"]
        Auth["Auth & Tenant Guard (Short Access JWT + Rotating Refresh + Workspace Context)"]
        AppSvc["Application Services (Transactions, Idempotency, Optimistic Locking, Export)"]
        Repos["PostgreSQL Repositories (Parameterized pg + Transaction-Local RLS)"]
        PG[("PostgreSQL 16 (Docker / Managed)")]
        EmailPort["EmailPort (SMTP Adapter / Local Dev Outbox)"]
    end

    UI --> TQ
    UI --> Sync
    UI --> Notif
    TQ --> SQLite
    Sync --> SQLite
    UI --> Domain
    Sync --> Domain
    Notif --> Domain
    TQ -->|"HTTPS JSON + Access JWT"| Routes
    Sync -->|"Idempotency-Key + Batch Mutations"| Routes
    Routes --> Auth --> AppSvc --> Repos --> PG
    AppSvc --> Domain
    AppSvc --> EmailPort
```

### 1.1 Dependency Direction & Isolation Rules
1. **`packages/domain` MUST have zero imports** from `react`, `react-native`, `expo-*`, `fastify`, `pg`, `node:fs`, `node:crypto`, or environment variables. Only `@js-temporal/polyfill` and `zod` are allowed runtime dependencies.
2. **`apps/api`** imports `packages/domain` for all financial arithmetic, recurrence expansion, analytics aggregation, and DTO validation. API route handlers MUST NOT re-implement domain math.
3. **`apps/mobile`** imports `packages/domain` for optimistic local projections, calendar rendering, offline validation, reminder offset computation, and currency formatting metadata. Mobile MUST NOT use WebViews for any screen.
4. **P1/P2 Extension Points (Dormant in P0):**
   - `workspaces` table is modeled from Day 1 (1 private workspace per user in P0) so P1 shared workspaces (`FR-21`) add `workspace_members` without migrating financial tables.
   - `recurring_definitions` and `payment_transactions` include nullable `source_type` (`'manual'` in P0) and `source_ref` columns so P1 AI intake (`FR-19`), Gmail import (`FR-20`), and CSV import (`FR-22`) plug in cleanly without schema rewrites.

### 1.2 Monorepo Directory Structure

```text
sub-trackers/
├── package.json                          # npm workspaces ["packages/*", "apps/*"] + root scripts
├── package-lock.json                     # Committed reproducible lockfile
├── tsconfig.base.json                    # strict: true, noUncheckedIndexedAccess, exactOptionalPropertyTypes
├── docker-compose.yml                    # PostgreSQL 16 service + healthcheck
├── .github/workflows/ci.yml              # lint, typecheck, domain/api/mobile tests, PG integration, OpenAPI check, expo export
├── packages/
│   └── domain/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts
│           ├── clock.ts                  # Injectable Clock interface (todayPlainDate, nowInstant)
│           ├── currency.ts               # ISO 4217 currency table & exponents (0/2/3 decimals)
│           ├── money.ts                  # Minor-unit bigint parsing/formatting + wire decimal-string codec
│           ├── fx.ts                     # Rational half-even FX conversion + stale (>7d) check
│           ├── recurrence.ts             # Temporal PlainDate cadence engine (Jan 31, Feb 29, custom, installments, contracts, pause/resume/cancel)
│           ├── occurrence-status.ts      # Derived status (scheduled/partial/paid/overdue/skipped) & outstanding math
│           ├── analytics.ts              # Normalized monthly, annualized, actual, remaining, older overdue, forecast, insights
│           ├── reminders.ts              # Temporal ZonedDateTime reminder instant calculator (DST-safe)
│           ├── schemas/                  # Shared Zod v4 schemas (auth, workspace, category, paymentMethod, recurring, occurrence, payment, fx, sync, export, error)
│           └── __tests__/                # >=90% line coverage unit tests covering all domain & fixture rules
├── apps/
│   ├── api/
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── migrations/                   # Immutable SQL migrations managed by node-pg-migrate
│   │   │   └── 0001_initial_schema.sql
│   │   ├── openapi/
│   │   │   └── openapi.json              # Generated OpenAPI 3.1 contract snapshot verified in CI
│   │   └── src/
│   │       ├── server.ts                 # Fastify bootstrap & graceful shutdown
│   │       ├── app.ts                    # buildApp(deps) factory for tests & runtime
│   │       ├── config/env.ts             # Zod env config (fail fast on missing required prod secrets)
│   │       ├── db/
│   │       │   ├── pool.ts               # pg.Pool + withTransaction + setWorkspaceContext (RLS)
│   │       │   └── repositories/         # Workspace-scoped parameterized SQL repositories
│   │       ├── auth/
│   │       │   ├── password.ts           # Async node:crypto.scrypt + timingSafeEqual + concurrency limiter
│   │       │   ├── jwt.ts                # jose short-lived access JWT (5-10 min, kid support)
│   │       │   ├── tokens.ts             # CSPRNG opaque refresh & verify/reset tokens (SHA-256 hashed)
│   │       │   └── guard.ts              # Fastify preHandler: verify access JWT -> attach { userId, workspaceId }
│   │       ├── email/
│   │       │   ├── email-port.ts         # Pluggable EmailPort interface
│   │       │   └── dev-email-adapter.ts  # Local dev/test in-memory/console outbox (no secrets logged in prod)
│   │       ├── services/                 # auth, workspace, category, paymentMethod, recurring, occurrence, payment, analytics, fx, sync, export
│   │       ├── routes/v1/                # Fastify route plugins with Zod schemas + OpenAPI metadata
│   │       └── __tests__/                # Real Docker PostgreSQL integration tests
│   └── mobile/
│       ├── package.json                  # Expo SDK 58 + RN 0.88.1 + React 19.3 + Expo Router
│       ├── app.json                      # Expo config (scheme: "subtrackers", iOS/Android metadata)
│       ├── eas.json                      # EAS Build profiles (development/preview/production)
│       ├── tsconfig.json
│       ├── app/                          # Expo Router file-based navigation
│       │   ├── _layout.tsx               # ThemeProvider, I18nProvider, QueryProvider, AuthGate, SyncProvider
│       │   ├── (auth)/
│       │   │   ├── sign-in.tsx
│       │   │   ├── register.tsx
│       │   │   ├── verify-email.tsx
│       │   │   ├── reset-password.tsx
│       │   │   └── onboarding.tsx
│       │   ├── (tabs)/
│       │   │   ├── _layout.tsx           # 5 bottom tabs (Phone <768) / Sidebar (Tablet >=768)
│       │   │   ├── index.tsx             # Home / Overview
│       │   │   ├── recurring.tsx         # Recurring List / Tablet Table
│       │   │   ├── calendar.tsx          # Calendar Grid + Day Agenda
│       │   │   ├── insights.tsx          # Insights & Accessible Data Tables
│       │   │   └── more.tsx              # More / Settings Hub
│       │   ├── recurring/
│       │   │   ├── new.tsx               # Add Recurring (Full-screen sheet / Tablet modal)
│       │   │   ├── [id].tsx              # Recurring Detail (Deep-link target)
│       │   │   └── [id]/edit.tsx         # Edit Recurring
│       │   ├── payments/
│       │   │   ├── record.tsx            # Record Payment modal/sheet
│       │   │   └── index.tsx             # Transactions History + Reversal/Correction
│       │   └── settings/
│       │       ├── categories.tsx
│       │       ├── payment-methods.tsx
│       │       ├── notifications.tsx
│       │       ├── preferences.tsx
│       │       ├── export.tsx
│       │       └── privacy-account.tsx
│       └── src/
│           ├── theme/                    # Exact spec tokens (Light/Dark/System)
│           ├── i18n/                     # EN & TH dictionaries + locale formatters
│           ├── components/               # Native reusable UI primitives (>=44pt/48dp, WCAG AA)
│           ├── storage/
│           │   ├── sqlite.ts             # expo-sqlite schema init & async queries
│           │   ├── outbox.ts             # Durable offline mutation queue
│           │   └── secure-auth.ts        # expo-secure-store refresh token only
│           ├── sync/                     # Sync engine, backoff, conflict state machine
│           ├── notifications/            # expo-notifications scheduler, permission-in-context, deep link handler
│           ├── api/                      # Typed fetch client + auto-refresh interceptor
│           └── __tests__/                # Jest 30 + jest-expo + RNTL 14 tests
└── docs/
```

---

## 2. Shared Domain Contracts (`packages/domain`)

### 2.1 Money Representation & Wire Contract
- **Canonical Internal Type:** `bigint` representing exact **integer minor units** according to ISO 4217 exponent (`0`, `2`, or `3`). Floating-point `number` is strictly prohibited in accounting math.
- **Locked Wire Format (JSON / REST API):** Base-10 **integer minor-unit string** matching `/^\d{1,18}$/` for nonnegative amounts (`expectedAmountMinor`, `actualAmountMinor`, `outstandingMinor`) and `/^-?\d{1,18}$/` for signed accounting projections/reversals (`signedAmountMinor`, `netActualMinor`).
  - Examples:
    - THB 720.00 (exponent 2) → `"72000"`
    - JPY 1,500 (exponent 0) → `"1500"`
    - KWD 12.500 (exponent 3) → `"12500"`
    - Reversal of THB 720.00 → `"-72000"`
- **ISO 4217 Exponent Registry (`packages/domain/src/currency.ts`):**
  - Exponent `0`: `JPY`, `KRW`, `VND`, `IDR` (zero-minor display or `2` per ISO 4217: strict ISO 4217 gives `JPY: 0`, `KRW: 0`, `VND: 0`, `CLP: 0`, `TWD: 2`, `IDR: 2`).
  - Exponent `2`: `THB`, `USD`, `EUR`, `GBP`, `SGD`, `MYR`, `AUD`, `CAD`, `CHF`, `CNY`, `HKD`, `NZD`, `PHP`, `INR`, `TWD`, `IDR`.
  - Exponent `3`: `KWD`, `BHD`, `OMR`, `JOD`.
- **UI Formatting:** Converted to localized display strings exclusively at presentation time via `formatMinorMoney(minorString, currency, locale)` without passing through unsafe floating-point arithmetic (split integer/fraction digits using `BigInt` division by `10n ** BigInt(exponent)` and format with `Intl.NumberFormat`).

### 2.2 Exact Rational FX Conversion & Half-Even Rounding
- FX quote rate `rateDecimal` represents units of `quoteCurrency` major per `1` unit of `baseCurrency` major, stored in PostgreSQL as `NUMERIC(20, 10)` and serialized on wire as a positive decimal string (e.g., `"35.250000"` matching `/^\d+(\.\d{1,10})?$/`).
- **Conversion Algorithm (`convertMinorWithHalfEven`):**
  1. Parse `rateDecimal` into exact integer ratio `rateNum / rateDen` (e.g., `"35.25"` → `3525n / 100n`).
  2. Compute exponent delta `delta = exponent(quoteCurrency) - exponent(baseCurrency)`.
  3. Let `absAmt = sourceMinor < 0n ? -sourceMinor : sourceMinor`.
  4. If `delta >= 0`: `numerator = absAmt * rateNum * (10n ** BigInt(delta))`, `denominator = rateDen`.
  5. If `delta < 0`: `numerator = absAmt * rateNum`, `denominator = rateDen * (10n ** BigInt(-delta))`.
  6. Compute `quotient = numerator / denominator`, `remainder = numerator % denominator`, `twiceRem = remainder * 2n`.
  7. Round **half-even (banker's rounding)**:
     - `twiceRem > denominator` → `rounded = quotient + 1n`
     - `twiceRem < denominator` → `rounded = quotient`
     - `twiceRem === denominator` → `rounded = (quotient % 2n === 0n) ? quotient : quotient + 1n`
  8. Reapply sign of `sourceMinor`.
- **FX Rules:**
  - Same currency (`base === quote`): exact identity (`rateDecimal = "1"`, `source = "identity"`).
  - Actual transactions store an **immutable reporting rate snapshot** (`reporting_currency`, `reporting_fx_rate`, `reporting_fx_date`, `reporting_fx_source`, `reporting_amount_minor`) at posting time; original `amount_minor` + `currency` are never mutated.
  - Scheduled occurrences use the latest available dated quote `<= asOfDate` with visible `rateDate` and `source`. If `(asOfDate - rateDate) > 7 days`, emit `isStale: true`.
  - If no FX rate exists for `(currency, reportingCurrency)` (and no inverse rate is enabled), mark the item as `fxStatus: "missing"`, **exclude it from numeric reporting sums**, and report it in `missingFxCount` / `unconvertedItems` (NEVER treat missing rate as `0`).

### 2.3 Calendar-Date Recurrence Engine (`@js-temporal/polyfill`)
- All due dates and paid dates are **civil calendar dates** (`Temporal.PlainDate`, wire format `YYYY-MM-DD`, PostgreSQL `DATE`), never UTC timestamps.
- **Clock Injection:** Every engine function accepts `clock: { today(timeZone: string): Temporal.PlainDate; nowIso(): string }` for 100% deterministic tests.
- **Definition Anchor Metadata:**
  - `firstDueDate: PlainDate` (original obligation start)
  - `anchorDay: number` (`1..31`, initially `firstDueDate.day`)
  - `anchorIsMonthEnd: boolean` (explicit month-end mode: if `true`, every monthly/quarterly/yearly/custom-month occurrence lands on the last day of the target month; e.g., Feb 28 → Mar 31 → Apr 30)
  - `scheduleOriginDate: PlainDate` (equals `firstDueDate` initially; updated explicitly only on **Resume** when the user selects a new next due date and anchor without generating catch-up occurrences)
- **Step Calculation (Always from Origin Anchor, Never Cumulative Clamping):**
  - `daily`: `origin.add({ days: k })`
  - `weekly`: `origin.add({ weeks: k })`
  - `monthly`: add `k` months to `(origin.year, origin.month)` → day = `anchorIsMonthEnd ? daysInMonth : min(anchorDay, daysInMonth)`.
    - Example `Jan 31` (`anchorDay=31, anchorIsMonthEnd=false`): `2026-01-31` → `2026-02-28` → `2026-03-31` → `2026-04-30` → `2026-05-31`. In leap year `2028`: `2028-01-31` → `2028-02-29` → `2028-03-31`.
  - `quarterly`: add `3 * k` months with same anchor/month-end clamp.
  - `yearly`: add `k` years to `origin.year`, keep `origin.month` → day = `anchorIsMonthEnd ? daysInMonth : min(anchorDay, daysInMonth)`.
    - Example `2024-02-29`: `2024-02-29` → `2025-02-28` → `2026-02-28` → `2027-02-28` → `2028-02-29`.
  - `custom`: positive integer `intervalValue >= 1` + `intervalUnit` (`day` | `week` | `month` | `year`):
    - `day`: `origin.add({ days: k * N })`
    - `week`: `origin.add({ weeks: k * N })`
    - `month`: add `k * N` months from origin with anchor clamp (e.g., custom 2 months from `2026-01-31` → `2026-03-31` → `2026-05-31` → `2026-07-31`)
    - `year`: add `k * N` years from origin with anchor clamp.
- **No Weekend Rolling & DST Immunity:** Never silently move weekend due dates; DST transitions never alter a `PlainDate` due date.
- **Type-Specific Bounds & Lifecycle Rules:**
  - `installment`: `installmentCount >= 1` required (`k = 0 .. installmentCount - 1`, includes first due). Stops after `N`. Skipping an occurrence marks it `skipped` and **does not** extend `installmentCount`.
  - `annual_contract`: `contractEndDate` is **inclusive**; stop generating any occurrence where `dueDate > contractEndDate`.
  - `variable_recurring` / `usage_based`: `amountMode` can be `'estimated'` or `'unknown'` (`expectedAmountMinor = null`). Unknown occurrences are excluded from numeric forecasts and counted in `unknownCount`.
  - `trial`: tracked as lifecycle type (`type = 'trial'`), never auto-creates a paid transaction or silent conversion.
  - `paused`: suppresses generating future occurrences `>= pausedFromDate`; already due/paid history remains intact.
  - `resume`: user explicitly selects `nextDueDate` + `anchorDay` / `anchorIsMonthEnd`; updates `scheduleOriginDate` and resumes generation forward with **zero automatic catch-up** for paused period.
  - `cancelled`: stops future scheduled occurrences `>= cancelledFromDate`; explicitly labeled "stop tracking future bills" (never claims provider cancellation).
  - `archived`: hides definition from default active lists while preserving all occurrences and transactions in history/analytics.
  - **Edits & Price Changes:** Editing amount, cadence, category, or payment method applies **only to future unpaid occurrences** (`due_date >= effectiveFromDate` and `net_paid_minor = 0` and not `skipped`). Posted `payment_transactions` and already-paid/partial occurrences are never mutated.
- **Materialization & Bounded Query:**
  - Server materializes scheduled occurrences across a **18-month rolling horizon** from `todayLocal` with DB constraint `UNIQUE (definition_id, due_date)`.
  - `GET /api/v1/occurrences?from=YYYY-MM-DD&to=YYYY-MM-DD` (max range 36 months) returns persisted occurrences merged with on-demand deterministic projections if `to` exceeds the materialized horizon.

### 2.4 Occurrence Status & Payment Accounting Rules
- **Separate Entities:** `recurring_definitions` (obligation) ≠ `payment_occurrences` (expected due item) ≠ `payment_transactions` (confirmed append-only financial event).
- **Never Auto-Paid:** Passing a due date NEVER transitions an occurrence to `paid`; it transitions to `overdue` if unpaid balance remains.
- **Derived Status Computation (`deriveOccurrenceState`):**
  - `netPaidMinor = Σ(tx.signedAmountMinor)` across all transactions for the occurrence (in occurrence currency; reversals carry negative `signedAmountMinor`).
  - If `occurrence.skippedAt !== null` → `status = 'skipped'`, `outstandingMinor = 0n`.
  - Else if `occurrence.expectedAmountMinor === null` (unknown amount):
    - If `occurrence.settledAt !== null && netPaidMinor > 0n` → `status = 'paid'`, `outstandingMinor = 0n`.
    - Else if `netPaidMinor > 0n` → `status = 'partial'`, `outstandingMinor = null` (requires explicit settle confirmation).
    - Else if `dueDate < todayLocal` → `status = 'overdue'`, `outstandingMinor = null`.
    - Else → `status = 'scheduled'`, `outstandingMinor = null`.
  - Else (`expectedAmountMinor >= 0n`):
    - `outstandingMinor = expectedAmountMinor > netPaidMinor ? expectedAmountMinor - netPaidMinor : 0n`.
    - If `netPaidMinor >= expectedAmountMinor && (expectedAmountMinor > 0n || occurrence.settledAt !== null)` → `status = 'paid'` (overpayment retains full `netPaidMinor` as actual spend and `outstandingMinor = 0n`).
    - Else if `netPaidMinor > 0n` → `status = 'partial'` (also sets `isOverdue = dueDate < todayLocal`).
    - Else if `dueDate < todayLocal` → `status = 'overdue'`.
    - Else → `status = 'scheduled'`.

### 2.5 Analytics Formulas & Spec Fixture Parity
1. **Normalized Monthly Run Rate (Estimate):**
   - Eligible definitions: `status === 'active'`, `type !== 'trial'`, `amountMode !== 'unknown'` (`expectedAmountMinor !== null`), and if finite (`installment` or `contractEndDate !== null`), has at least one unpaid non-skipped occurrence `>= todayLocal` (or unpaid remaining installment).
   - Annual frequency ratio `annualFreq = num / den`:
     - `daily`: `365 / 1` · `weekly`: `52 / 1` · `monthly`: `12 / 1` · `quarterly`: `4 / 1` · `yearly`: `1 / 1`
     - `custom`: `day` → `365 / N`, `week` → `52 / N`, `month` → `12 / N`, `year` → `1 / N`.
   - Per eligible definition (converted to reporting currency via half-even FX; if FX missing, excluded and added to `missingFxCount`):
     `monthlyMinor = roundHalfEven(convertedMinor * num, 12n * den)`.
   - Total `normalizedMonthlyMinor = Σ monthlyMinor`.
2. **Annualized Run Rate (Estimate):**
   - `annualizedMinor = normalizedMonthlyMinor * 12n` (labeled estimate, distinct from exact next-12-month dated forecast).
3. **Actual Paid (Selected Month / Period):**
   - Sum of `signedReportingAmountMinor` for all `payment_transactions` where `paid_date` is within `[periodStart, periodEnd]`. Grouped strictly by `paid_date`, net of reversals.
4. **Remaining Scheduled (Selected Month):**
   - Sum of converted `outstandingMinor` for occurrences with `due_date` in `[monthStart, monthEnd]` where `status ∈ { 'scheduled', 'partial', 'overdue' }` and `expectedAmountMinor !== null`.
   - **Older Overdue (Separate Bucket):** Sum of converted `outstandingMinor` for unpaid occurrences with `due_date < monthStart`.
5. **Dated Forecast (`[from, to]`):**
   - Sum of converted `expectedAmountMinor` (or `outstandingMinor` for unpaid-only forecast) for dated non-skipped occurrences in `[from, to]`. Never double-counts; reports `unknownAmountCount` and `missingFxCount` separately.
6. **Spec Section 4 Fixture Parity Check (THB, November 2026):**
   - 6 active monthly items: ChatGPT `"72000"` (AI & Software), Netflix `"41900"` (Entertainment), Spotify `"13900"` (Entertainment), Claude `"72000"` (AI & Software), iCloud `"9900"` (Cloud Storage), Internet `"79900"` (Utilities).
   - `normalizedMonthlyMinor = "289600"` (THB 2,896) · `annualizedMinor = "3475200"` (THB 34,752).
   - Categories: AI & Software `"144000"`, Entertainment `"55800"`, Cloud Storage `"9900"`, Utilities `"79900"`.
   - With 5 recorded payments (Netflix, Spotify, Claude, iCloud, Internet) and ChatGPT unpaid: `actualPaidMinor = "217600"` (THB 2,176), `remainingScheduledMinor = "72000"` (THB 720).

---

## 3. PostgreSQL Database Schema (`apps/api/migrations/0001_initial_schema.sql`)

### 3.1 Storage & Multi-Tenant Isolation Rules
- Every tenant-owned table includes `workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE`.
- **Two-Layer Tenant Isolation:**
  1. Application repositories always filter by `workspace_id = $1` derived strictly from the verified Access JWT context (never trusting a client-supplied `workspaceId` body field).
  2. **PostgreSQL RLS (Defense-in-Depth):** Enabled on all workspace-scoped tables with policy `workspace_id = current_setting('app.workspace_id', true)::uuid`. Within every authenticated DB transaction, `withWorkspaceTransaction` runs `SELECT set_config('app.workspace_id', $1, true);` (transaction-local). The runtime DB role (`subtrackers_app`) MUST NOT be table owner or have `BYPASSRLS`.
- Migrations run via `node-pg-migrate` as a single locked step prior to serving traffic (never concurrently on startup).

### 3.2 Complete PostgreSQL DDL

```sql
-- 0001_initial_schema.sql — SubTrackers P0 MVP Schema (PostgreSQL 16)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Workspaces (P0: 1 private workspace per user; P1-ready for shared memberships)
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Personal',
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'th')),
  reporting_currency CHAR(3) NOT NULL DEFAULT 'THB',
  timezone TEXT NOT NULL DEFAULT 'Asia/Bangkok',
  theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light', 'dark', 'system')),
  onboarding_completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Rotating Refresh Tokens (RFC 9700 reuse detection via family_id)
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  replaced_by_token_id UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_refresh_tokens_family ON refresh_tokens(family_id);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id, revoked_at);

-- 4. Single-Use Auth Tokens (Email verification & Password reset — SHA-256 hashed)
CREATE TABLE auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose, used_at);

-- 5. Notification Preferences (per workspace)
CREATE TABLE notification_preferences (
  workspace_id UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  default_offsets_days INTEGER[] NOT NULL DEFAULT ARRAY[3, 0],
  reminder_local_time TIME NOT NULL DEFAULT TIME '09:00:00',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (array_length(default_offsets_days, 1) IS NULL OR array_length(default_offsets_days, 1) <= 5)
);

-- 6. Categories (8 built-ins seeded on workspace creation; archive preserves history)
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug TEXT,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#168575',
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name)
);
CREATE INDEX idx_categories_workspace_active ON categories(workspace_id, archived_at);

-- 7. Payment Methods (Nickname / Type / Optional Last4 ONLY — strictly no PAN/CVV)
CREATE TABLE payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL CHECK (char_length(trim(nickname)) BETWEEN 1 AND 80),
  method_type TEXT NOT NULL CHECK (method_type IN ('credit_card', 'debit_card', 'bank_transfer', 'ewallet', 'cash', 'other')),
  last4 CHAR(4) CHECK (last4 IS NULL OR last4 ~ '^[0-9]{4}$'),
  archived_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payment_methods_workspace_active ON payment_methods(workspace_id, archived_at);

-- 8. Recurring Definitions (Obligation — optimistic lock via version)
CREATE TABLE recurring_definitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  type TEXT NOT NULL CHECK (type IN (
    'subscription', 'fixed_recurring', 'variable_recurring',
    'installment', 'annual_contract', 'usage_based', 'trial'
  )),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled', 'archived')),
  currency CHAR(3) NOT NULL,
  amount_mode TEXT NOT NULL DEFAULT 'fixed' CHECK (amount_mode IN ('fixed', 'estimated', 'unknown')),
  expected_amount_minor BIGINT CHECK (
    (amount_mode = 'unknown' AND expected_amount_minor IS NULL) OR
    (amount_mode IN ('fixed', 'estimated') AND expected_amount_minor IS NOT NULL AND expected_amount_minor >= 0)
  ),
  cadence_unit TEXT NOT NULL CHECK (cadence_unit IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom')),
  custom_interval_value INTEGER CHECK (
    (cadence_unit = 'custom' AND custom_interval_value IS NOT NULL AND custom_interval_value >= 1 AND custom_interval_value <= 365) OR
    (cadence_unit <> 'custom' AND custom_interval_value IS NULL)
  ),
  custom_interval_unit TEXT CHECK (
    (cadence_unit = 'custom' AND custom_interval_unit IN ('day', 'week', 'month', 'year')) OR
    (cadence_unit <> 'custom' AND custom_interval_unit IS NULL)
  ),
  first_due_date DATE NOT NULL,
  schedule_origin_date DATE NOT NULL,
  anchor_day SMALLINT NOT NULL CHECK (anchor_day BETWEEN 1 AND 31),
  anchor_is_month_end BOOLEAN NOT NULL DEFAULT FALSE,
  installment_count INTEGER CHECK (
    (type = 'installment' AND installment_count IS NOT NULL AND installment_count >= 1 AND installment_count <= 600) OR
    (type <> 'installment' AND installment_count IS NULL)
  ),
  contract_end_date DATE CHECK (contract_end_date IS NULL OR contract_end_date >= first_due_date),
  paused_from_date DATE,
  cancelled_from_date DATE,
  category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  payment_method_id UUID REFERENCES payment_methods(id) ON DELETE SET NULL,
  reminder_offsets_days INTEGER[],
  icon_key TEXT,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  source_type TEXT NOT NULL DEFAULT 'manual' CHECK (source_type IN ('manual')),
  source_ref TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_recurring_defs_workspace_status ON recurring_definitions(workspace_id, status);
CREATE INDEX idx_recurring_defs_workspace_cat ON recurring_definitions(workspace_id, category_id);
CREATE INDEX idx_recurring_defs_workspace_pm ON recurring_definitions(workspace_id, payment_method_id);

-- 9. Payment Occurrences (Expected due items; unique per definition + civil due date)
CREATE TABLE payment_occurrences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  definition_id UUID NOT NULL REFERENCES recurring_definitions(id) ON DELETE CASCADE,
  sequence_number INTEGER CHECK (sequence_number IS NULL OR sequence_number >= 1),
  due_date DATE NOT NULL,
  currency CHAR(3) NOT NULL,
  expected_amount_minor BIGINT CHECK (expected_amount_minor IS NULL OR expected_amount_minor >= 0),
  skipped_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (definition_id, due_date)
);
CREATE INDEX idx_occurrences_workspace_due ON payment_occurrences(workspace_id, due_date);
CREATE INDEX idx_occurrences_definition_due ON payment_occurrences(definition_id, due_date);

-- 10. Payment Transactions (Append-only ledger; reversals link via reversed_transaction_id)
CREATE TABLE payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  occurrence_id UUID NOT NULL REFERENCES payment_occurrences(id) ON DELETE RESTRICT,
  definition_id UUID NOT NULL REFERENCES recurring_definitions(id) ON DELETE RESTRICT,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('payment', 'reversal', 'replacement')),
  reversed_transaction_id UUID UNIQUE REFERENCES payment_transactions(id) ON DELETE RESTRICT,
  client_mutation_id UUID,
  paid_date DATE NOT NULL,
  currency CHAR(3) NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  signed_amount_minor BIGINT NOT NULL CHECK (
    (entry_kind IN ('payment', 'replacement') AND signed_amount_minor = amount_minor) OR
    (entry_kind = 'reversal' AND signed_amount_minor = -amount_minor)
  ),
  reporting_currency CHAR(3) NOT NULL,
  reporting_fx_rate NUMERIC(20, 10),
  reporting_fx_date DATE,
  reporting_fx_source TEXT,
  reporting_amount_minor BIGINT,
  signed_reporting_amount_minor BIGINT,
  payment_method_id UUID REFERENCES payment_methods(id) ON DELETE SET NULL,
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, client_mutation_id)
);
CREATE INDEX idx_transactions_workspace_paid_date ON payment_transactions(workspace_id, paid_date DESC);
CREATE INDEX idx_transactions_occurrence ON payment_transactions(occurrence_id, created_at);
CREATE INDEX idx_transactions_definition ON payment_transactions(definition_id, paid_date DESC);

-- 11. FX Rates (Global or workspace-specific dated quotes)
CREATE TABLE fx_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  base_currency CHAR(3) NOT NULL,
  quote_currency CHAR(3) NOT NULL,
  rate_decimal NUMERIC(20, 10) NOT NULL CHECK (rate_decimal > 0),
  rate_date DATE NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (base_currency <> quote_currency)
);
CREATE UNIQUE INDEX idx_fx_rates_unique_scope
  ON fx_rates (COALESCE(workspace_id, '00000000-0000-0000-0000-000000000000'::uuid), base_currency, quote_currency, rate_date, source);
CREATE INDEX idx_fx_rates_lookup ON fx_rates(base_currency, quote_currency, rate_date DESC);

-- 12. Idempotency Keys (Deduplicates retried mutations atomically)
CREATE TABLE idempotency_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'completed')),
  response_status INTEGER,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '7 days'),
  UNIQUE (workspace_id, actor_id, route, idempotency_key)
);
CREATE INDEX idx_idempotency_expires ON idempotency_keys(expires_at);

-- 13. Audit Events (Immutable security & financial audit trail)
CREATE TABLE audit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_events_workspace_created ON audit_events(workspace_id, created_at DESC);
```

### 3.3 Built-In Categories Seeded Per Workspace
On every new workspace creation (`POST /api/v1/auth/register`), atomically insert the 8 built-in categories from `spec.md` (`FR-10`):
`AI & Software`, `Entertainment`, `Cloud Storage`, `Utilities`, `Insurance`, `Loan`, `Housing`, `Other` (`is_builtin = true`), plus `notification_preferences` with `default_offsets_days = [3, 0]`, `reminder_local_time = '09:00:00'`.

---

## 4. REST API Contracts (`/api/v1/*` + OpenAPI 3.1)

- **OpenAPI 3.1 Spec:** Generated via `@fastify/swagger` (`openapi: "3.1.0"`) + `fastify-type-provider-zod` and exported to `apps/api/openapi/openapi.json` (checked in CI for drift). Avoid Zod `.transform()` in route schemas used for OpenAPI generation.
- **Auth Header:** `Authorization: Bearer <accessToken>` on all protected routes.
- **Idempotency Header:** `Idempotency-Key: <uuid-v4>` required on `POST /api/v1/occurrences/:id/payments`, `POST /api/v1/transactions/:id/reverse`, `POST /api/v1/transactions/:id/correct`, and per-item inside `POST /api/v1/sync/mutations`.
  - Same key + same SHA-256 request hash → replay stored HTTP status & JSON body.
  - Same key + different request hash → `409 IDEMPOTENCY_CONFLICT`.

### 4.1 Standard Error Envelope
```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "This recurring item was updated on another device. Review changes to resolve.",
    "requestId": "req_01J...",
    "details": {
      "serverVersion": 4,
      "serverRecord": { "...": "..." }
    }
  }
}
```
Standard codes: `BAD_REQUEST` (400), `UNAUTHENTICATED` (401), `EMAIL_NOT_VERIFIED` (403), `FORBIDDEN` (403), `NOT_FOUND` (404), `VERSION_CONFLICT` (409), `IDEMPOTENCY_CONFLICT` (409), `EMAIL_ALREADY_REGISTERED` (409), `VALIDATION_ERROR` (422), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).

### 4.2 Complete Endpoint Inventory

#### A. Health & Auth (`FR-01`)
| Method & Path | Auth | Request / Key Rules | Success Response |
|---|---|---|---|
| `GET /health` | Public | Checks DB `SELECT 1` | `200` `{ status: "ok", db: "ok", timestamp }` |
| `POST /api/v1/auth/register` | Public | `{ email, password (min 10 chars), displayName, language?: "en"\|"th", timezone?, reportingCurrency? }`. Creates user + private workspace + 8 built-in categories + verification token. | `201` `{ user, workspace, verificationRequired: true, devVerificationToken? }` *(dev token returned ONLY when `NODE_ENV=test` or `EMAIL_ADAPTER=dev_echo`)* |
| `POST /api/v1/auth/verify-email` | Public | `{ token }`. Marks `email_verified_at`, burns single-use token. | `200` `{ verified: true }` |
| `POST /api/v1/auth/resend-verify` | Public | `{ email }`. Rate-limited; always returns generic `200` to prevent enumeration. | `200` `{ sent: true }` |
| `POST /api/v1/auth/login` | Public | `{ email, password }`. Generic `401` on invalid credentials; requires verified email (`403 EMAIL_NOT_VERIFIED` if unverified). Issues short-lived access JWT (10 min) + opaque refresh token (30d). | `200` `{ accessToken, expiresInSeconds, refreshToken, user, workspace }` |
| `POST /api/v1/auth/refresh` | Public | `{ refreshToken }`. Atomic single-use rotation; if token already `used_at`, revokes **entire `family_id`** and returns `401`. | `200` `{ accessToken, expiresInSeconds, refreshToken }` |
| `POST /api/v1/auth/logout` | Access JWT | `{ refreshToken? }`. Revokes current token family. | `200` `{ loggedOut: true }` |
| `POST /api/v1/auth/forgot-password` | Public | `{ email }`. Rate-limited; generic `200`. | `200` `{ sent: true }` |
| `POST /api/v1/auth/reset-password` | Public | `{ token, newPassword }`. Burns token, updates scrypt hash, revokes ALL refresh tokens for user. | `200` `{ reset: true }` |
| `GET /api/v1/auth/me` | Access JWT | Returns authenticated user, workspace preferences, and notification preferences. | `200` `{ user, workspace, notificationPreferences }` |
| `DELETE /api/v1/auth/account` | Access JWT | `{ password, confirmPhrase: "DELETE" }`. Re-authenticates password, writes sanitized deletion audit metadata if retained, revokes all sessions, cascades `users` → `workspaces` → all financial records. | `200` `{ deleted: true, backupRetentionNotice }` |

#### B. Workspace & Preferences (`FR-12`, `FR-13`, `FR-16`)
| Method & Path | Auth | Request | Success Response |
|---|---|---|---|
| `GET /api/v1/workspace/preferences` | Access JWT | — | `200` `{ workspace, notificationPreferences }` |
| `PATCH /api/v1/workspace/preferences` | Access JWT | Partial `{ language, reportingCurrency, timezone, theme, onboardingCompleted, remindersEnabled, defaultOffsetsDays, reminderLocalTime }` | `200` `{ workspace, notificationPreferences }` |

#### C. Categories (`FR-10`) & Payment Methods (`FR-11`)
| Method & Path | Auth | Request | Success Response |
|---|---|---|---|
| `GET /api/v1/categories` | Access JWT | Query: `includeArchived?: boolean` | `200` `{ items: CategoryDTO[] }` |
| `POST /api/v1/categories` | Access JWT | `{ name, icon?, color? }` | `201` `{ item: CategoryDTO }` |
| `PATCH /api/v1/categories/:id` | Access JWT | `{ name?, icon?, color?, version }` (optimistic lock) | `200` `{ item: CategoryDTO }` |
| `POST /api/v1/categories/:id/archive` | Access JWT | `{ version }` (sets `archived_at`; history preserved) | `200` `{ item: CategoryDTO }` |
| `GET /api/v1/payment-methods` | Access JWT | Query: `includeArchived?: boolean` | `200` `{ items: PaymentMethodDTO[] }` |
| `POST /api/v1/payment-methods` | Access JWT | `{ nickname, methodType, last4?: /^\d{4}$/ }` *(rejects any extra PAN/CVV fields via `.strict()`)* | `201` `{ item: PaymentMethodDTO }` |
| `PATCH /api/v1/payment-methods/:id` | Access JWT | `{ nickname?, methodType?, last4?, version }` | `200` `{ item: PaymentMethodDTO }` |
| `POST /api/v1/payment-methods/:id/archive` | Access JWT | `{ version }` | `200` `{ item: PaymentMethodDTO }` |

#### D. Recurring Definitions (`FR-03`, `FR-04`, `FR-05`, `FR-06`, `FR-07`)
| Method & Path | Auth | Request | Success Response |
|---|---|---|---|
| `GET /api/v1/recurring` | Access JWT | Query: `search?`, `type?`, `status?` (default excludes `archived` unless specified), `categoryId?`, `paymentMethodId?`, `sort?` (`due_date`\|`name`\|`normalized_amount`), `order?` (`asc`\|`desc`) | `200` `{ items: RecurringSummaryDTO[], reportingCurrency }` |
| `POST /api/v1/recurring` | Access JWT | `{ name, type, currency, amountMode, expectedAmountMinor?, cadenceUnit, customIntervalValue?, customIntervalUnit?, firstDueDate, anchorIsMonthEnd?, installmentCount?, contractEndDate?, categoryId?, paymentMethodId?, reminderOffsetsDays?, iconKey?, notes? }`. Generates 18-month rolling occurrences atomically. | `201` `{ definition: RecurringDetailDTO }` |
| `GET /api/v1/recurring/:id` | Access JWT | Returns definition, next due occurrence, upcoming schedule (next 12 occurrences), and recent payment transactions. | `200` `{ definition, nextOccurrence, futureSchedule, history }` |
| `PATCH /api/v1/recurring/:id` | Access JWT | Partial fields + required `version` + optional `effectiveFromDate` (default `todayLocal`). Applies changes ONLY to future unpaid occurrences; never modifies posted transactions. Returns `409 VERSION_CONFLICT` with `serverRecord` on stale version. | `200` `{ definition }` |
| `POST /api/v1/recurring/:id/duplicate` | Access JWT | Optional overrides `{ name?, firstDueDate? }`. Creates new active definition without copying payment history. | `201` `{ definition }` |
| `POST /api/v1/recurring/:id/pause` | Access JWT | `{ effectiveDate: YYYY-MM-DD, version }`. Sets `status='paused'`, removes future unpaid non-skipped occurrences `>= effectiveDate`. | `200` `{ definition, suppressedOccurrenceCount }` |
| `POST /api/v1/recurring/:id/resume` | Access JWT | `{ nextDueDate: YYYY-MM-DD, anchorIsMonthEnd?: boolean, version }`. Sets `status='active'`, updates `schedule_origin_date` & `anchor_day`, generates forward occurrences with no catch-up. | `200` `{ definition }` |
| `POST /api/v1/recurring/:id/cancel` | Access JWT | `{ effectiveDate: YYYY-MM-DD, version }`. Sets `status='cancelled'`, removes future unpaid occurrences `>= effectiveDate`; history preserved. | `200` `{ definition, providerNotice: "tracking_only" }` |
| `POST /api/v1/recurring/:id/archive` | Access JWT | `{ version }`. Sets `status='archived'`; preserves history. | `200` `{ definition }` |

#### E. Occurrences & Calendar (`FR-08`)
| Method & Path | Auth | Request | Success Response |
|---|---|---|---|
| `GET /api/v1/occurrences` | Access JWT | Query: `from: YYYY-MM-DD`, `to: YYYY-MM-DD` (max 36-month window), `status?`, `definitionId?` | `200` `{ from, to, timezone, items: OccurrenceDTO[] }` |
| `POST /api/v1/occurrences/:id/skip` | Access JWT | `{ version }` (rejects if `netPaidMinor > 0` → `422`; does not extend installment count) | `200` `{ occurrence: OccurrenceDTO }` |
| `POST /api/v1/occurrences/:id/unskip` | Access JWT | `{ version }` | `200` `{ occurrence: OccurrenceDTO }` |

#### F. Payments & Transactions (`FR-09`)
| Method & Path | Auth | Request | Success Response |
|---|---|---|---|
| `POST /api/v1/occurrences/:id/payments` | Access JWT + `Idempotency-Key` | `{ amountMinor: string, currency: CHAR(3), paidDate: YYYY-MM-DD, paymentMethodId?, note?, settleUnknown?: boolean, clientMutationId?: uuid }`. Validates currency immutable once an occurrence already has a non-reversed payment (`422` if mismatched). Snapshots FX rate at `paidDate`. | `201` `{ transaction: TransactionDTO, occurrence: OccurrenceDTO }` |
| `GET /api/v1/transactions` | Access JWT | Query: `from?`, `to?`, `definitionId?`, `categoryId?`, `paymentMethodId?`, `search?`, `entryKind?`, `limit?` (default 50, max 200), `cursor?` | `200` `{ items: TransactionDTO[], nextCursor: string \| null, netActualByCurrency }` |
| `POST /api/v1/transactions/:id/reverse` | Access JWT + `Idempotency-Key` | `{ reason?: string, paidDate?: YYYY-MM-DD, clientMutationId?: uuid }`. Appends linked `entry_kind='reversal'` transaction (rejects double reversal → `409`). | `201` `{ reversal: TransactionDTO, occurrence: OccurrenceDTO }` |
| `POST /api/v1/transactions/:id/correct` | Access JWT + `Idempotency-Key` | `{ amountMinor, paidDate, paymentMethodId?, note?, reason?, clientMutationId?: uuid }`. Atomically appends reversal of original + new `entry_kind='replacement'` transaction. | `201` `{ reversal: TransactionDTO, replacement: TransactionDTO, occurrence: OccurrenceDTO }` |

#### G. Overview, Insights, FX Rates, Sync & Export (`FR-02`, `FR-12`, `FR-14`, `FR-15`, `FR-16`)
| Method & Path | Auth | Request | Success Response |
|---|---|---|---|
| `GET /api/v1/overview` | Access JWT | Query: `month?: YYYY-MM` (default current month in workspace timezone) | `200` `{ month, reportingCurrency, timezone, normalizedMonthlyMinor, annualizedMinor, actualPaidMinor, remainingScheduledMinor, olderOverdueMinor, olderOverdueCount, overdueCount, upcoming7Days: { count, totalMinor, unknownCount, missingFxCount }, upcoming30Days: { count, totalMinor, unknownCount, missingFxCount }, activeDefinitionCount, unknownAmountCount, missingFxCount, fxMetadata }` |
| `GET /api/v1/insights` | Access JWT | Query: `from?: YYYY-MM`, `to?: YYYY-MM` (default 6 months ending current month) | `200` `{ reportingCurrency, period, categoryDistribution, monthlyActualVsProjected, topExpensesByProjected, topExpensesByActual, paymentMethodTotals, excludedUnknownItems, missingFxItems, fxMetadata }` |
| `GET /api/v1/fx-rates` | Access JWT | Query: `quoteCurrency?` | `200` `{ items: FxRateDTO[], staleThresholdDays: 7 }` |
| `PUT /api/v1/fx-rates` | Access JWT | `{ baseCurrency, quoteCurrency, rateDecimal, rateDate: YYYY-MM-DD, source?: "manual" }` | `200` `{ item: FxRateDTO }` |
| `POST /api/v1/sync/mutations` | Access JWT | `{ mutations: Array<{ mutationId: uuid, idempotencyKey: uuid, entity: "definition"\|"occurrence"\|"payment"\|"category"\|"payment_method", operation: string, entityId?: uuid, baseVersion?: number, payload: object }> }` (max 50 per batch). Processes in order; each mutation returns `{ mutationId, status: "applied"\|"replayed"\|"conflict"\|"error", httpStatus, data?, conflict?: { serverVersion, serverRecord }, error? }`. | `200` `{ results, serverTime }` |
| `GET /api/v1/sync/pull` | Access JWT | Query: `since?: ISO-8601` (omit for full bootstrap). Returns workspace delta/snapshot of preferences, categories, paymentMethods, definitions, occurrences (rolling window), transactions, fxRates, and `syncCursor`. | `200` `{ syncCursor, fullSync: boolean, workspace, notificationPreferences, categories, paymentMethods, definitions, occurrences, transactions, fxRates }` |
| `GET /api/v1/export` | Access JWT | Query: `format=json\|csv`. Exports complete workspace data with UTC timestamps, civil ISO dates, original money + reporting snapshots, and FX provenance. CSV neutralizes formula-injection prefixes (`=`, `+`, `-`, `@`). | `200` `application/json` or `text/csv; charset=utf-8` (with UTF-8 BOM) |

---

## 5. Mobile Offline SQLite Schema & Sync Protocol (`apps/mobile`)

### 5.1 Local SQLite Schema (`expo-sqlite`)
All local tables are scoped by `workspace_id` and store **no secrets** (refresh token lives exclusively in `expo-secure-store`; access token lives in memory only).

```sql
CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cached_entities (
  workspace_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,      -- 'workspace'|'category'|'payment_method'|'definition'|'occurrence'|'transaction'|'fx_rate'
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  sync_status TEXT NOT NULL DEFAULT 'synced', -- 'synced'|'pending'|'conflict'|'error'
  payload_json TEXT NOT NULL,
  server_snapshot_json TEXT,      -- Populated on 409 conflict for side-by-side resolution UI
  updated_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_cached_entities_type ON cached_entities(workspace_id, entity_type);

CREATE TABLE IF NOT EXISTS mutation_outbox (
  mutation_id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL,
  operation TEXT NOT NULL,
  entity_id TEXT,
  base_version INTEGER,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending'|'in_flight'|'conflict'|'error'
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  conflict_server_json TEXT,
  created_at TEXT NOT NULL,
  next_retry_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_pending ON mutation_outbox(workspace_id, status, created_at);

CREATE TABLE IF NOT EXISTS scheduled_notifications (
  dedupe_key TEXT PRIMARY KEY,    -- '<occurrenceId>:<offsetDays>:<timezone>:<dueDate>'
  workspace_id TEXT NOT NULL,
  occurrence_id TEXT NOT NULL,
  definition_id TEXT NOT NULL,
  os_notification_id TEXT NOT NULL,
  fire_at_iso TEXT NOT NULL
);
```

### 5.2 Offline Write & Sync State Machine
1. **Local Read Path:** Screens read from `cached_entities` (via TanStack Query initialData/cache hydration) immediately (`<=300ms`, zero blocking spinner on cached reads).
2. **Offline Write Path (Atomic Local SQLite Transaction):**
   - Generate deterministic `mutation_id` (UUID v4) and `idempotency_key` (UUID v4).
   - Update `cached_entities` optimistically with `sync_status = 'pending'`.
   - Insert row into `mutation_outbox` with `status = 'pending'`.
   - Both happen in one SQLite transaction so app kill never drops a pending mutation.
3. **Sync Flush Protocol:**
   - Triggered on app foreground, NetInfo connectivity change (treated only as a hint), manual pull-to-refresh, or post-write when online.
   - Serialized per workspace (`syncLock`). Sends pending rows in `created_at ASC` order to `POST /api/v1/sync/mutations`.
   - **Retry Policy:** Exponential backoff with jitter (`2s, 4s, 8s, 16s, 32s`, max 5 min) for network/5xx errors; permanent 4xx errors move row to `status = 'error'` with actionable message.
   - **Idempotency Guarantee:** Re-sending the same `mutation_id` / `idempotency_key` after timeout or app restart replays the server response without duplicating payments (`CS-13`, `CS-17`, `CS-18`).
4. **Conflict Resolution Policy (`CS-19`):**
   - **Payments (`payment_transactions`):** Append-only; never overwritten. Reversals/corrections append new linked events.
   - **Editable Entities (`recurring_definitions`, `categories`, `payment_methods`):** Server checks `baseVersion === currentVersion`. On `409 VERSION_CONFLICT`, mobile stores `conflict_server_json` and transitions entity + outbox row to `conflict`.
   - Conflict UI displays Local vs Server values and timestamps with explicit actions:
     - **Use server:** Discards local outbox row, replaces `cached_entities` with server snapshot, marks `synced`.
     - **Keep mine:** Re-enqueues mutation with `baseVersion = serverVersion` and new `idempotency_key` (user-confirmed).
     - **Review:** Opens edit form preloaded with comparison context.
5. **Logout & Account Deletion Cleanup (`CS-22`):**
   - Cancel all OS local notifications in `scheduled_notifications`.
   - Delete refresh token from `expo-secure-store` and clear in-memory access token.
   - `DELETE` all rows from `cached_entities`, `mutation_outbox`, `scheduled_notifications`, `sync_meta` and clear TanStack Query cache.

---

## 6. Local Notifications Architecture (`FR-13`)

- **Trigger Calculation (`packages/domain/src/reminders.ts`):**
  - For each unpaid, non-skipped future occurrence of an active definition within the next 30 days (capped at OS-safe limit, e.g., 60 scheduled notifications for iOS 64-slot limit):
    1. Offsets: `definition.reminderOffsetsDays ?? notificationPreferences.defaultOffsetsDays` (default `[3, 0]` = 3 days before + due day).
    2. Civil reminder date: `reminderDate = dueDate.subtract({ days: offsetDays })`.
    3. Combine with `reminderLocalTime` (default `09:00`) in user's IANA `timezone` via `Temporal.ZonedDateTime.from({ year, month, day, hour, minute, timeZone }, { disambiguation: 'compatible' })` (handles DST spring-forward gap / fall-back overlap deterministically).
    4. Convert to epoch instant; skip if instant is already in the past.
- **Permission-in-Context (`CS-21`):**
  - NEVER prompt on app launch or initial onboarding.
  - Prompt only after the user configures/enables their first reminder with an in-app rationale banner.
  - If OS permission is denied: keep app-side reminder preferences editable, display `Notifications disabled in system settings` with `Open Settings` deep link, and continue full in-app upcoming/overdue tracking.
- **Reconciliation & Deep Linking:**
  - Reconcile scheduled OS notifications on app resume, after sync pull, after recording a payment (cancels reminders for paid occurrence), and after timezone/offset/pause/cancel changes.
  - Notification payload includes `{ url: "subtrackers://recurring/<definitionId>?occurrenceId=<occurrenceId>" }`.
  - Tapping a notification opens Expo Router deep link; if unauthenticated, stores validated target path in memory, routes to Sign In, verifies workspace ownership after login, then navigates to the item.

---

## 7. Security, Privacy & Observability (`NFR-02`, `NFR-06`, `NFR-07`)

- **Password Storage:** Async `node:crypto.scrypt` with CSPRNG 16-byte salt, versioned format `scrypt$N$r$p$<saltHex>$<hashHex>`. Production default `N=131072, r=8, p=1, keylen=64, maxmem=268435456` (256 MiB); test env configurable (`SCRYPT_N=16384`) with semaphore limiting concurrent scrypt calls to prevent memory DoS.
- **JWT & Refresh Hygiene:** Access JWT (`HS256` or `EdDSA` with `kid`, allow-listed `alg`, `iss`, `aud`, `sub`, `wid`, `exp`, `iat`, `jti`, TTL 10 min) contains **zero PII or payment fields**. Refresh tokens are 32-byte CSPRNG opaque strings stored SHA-256 hashed in `refresh_tokens` with family rotation & reuse revocation.
- **Rate Limiting:** Fastify rate limiter on `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/resend-verify`, and `/export` (configurable disable flag in integration tests).
- **Strict Data Minimization:** Payment methods schema uses `.strict()` and allows ONLY `nickname`, `methodType`, `last4` (`/^\d{4}$/`). Full PAN, CVV, expiry, and bank credentials are structurally impossible to store.
- **Sanitized Telemetry & Logs:** Structured Fastify logger redacts `req.headers.authorization`, `*.password`, `*.refreshToken`, `*.token`, `*.email`, and financial note bodies. Zero third-party analytics SDKs by default.
- **Account Deletion Disclosure:** `DELETE /api/v1/auth/account` cascades live PostgreSQL records immediately and returns an explicit `backupRetentionNotice` disclosing encrypted backup purge window (e.g., up to 30 days for point-in-time DB backups).
