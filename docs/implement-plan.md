# SubTrackers — Phased Implementation Plan (P0 MVP)

**Status:** Execution Baseline (SUB-003) · **Date:** 2026-11-28  
**Branch:** `feat/subtrackers-mvp` · **Scope:** P0 Only (`FR-01`–`FR-16`, `NFR-01`–`NFR-07`)  
**Synchronized With:** [`docs/spec.md`](spec.md), [`docs/architecture.md`](architecture.md), [`docs/ux-ui-spec.md`](ux-ui-spec.md), [`docs/execution/backlog.yaml`](execution/backlog.yaml), and [`docs/execution/traceability.md`](execution/traceability.md).

---

## 1. Vertical-Slice Delivery Roadmap (Phases 0–7)

| Phase | Vertical Slice & Deliverables | Backlog ID(s) | Owner Agent(s) | Required Quality Gate(s) |
|---|---|---|---|---|
| **Phase 0 — Foundation & Design Baseline** | Tech feasibility (`SUB-001`), interactive visual reference & native UX spec (`SUB-002`), architecture, ADRs 001–006, traceability (`SUB-003`); monorepo npm workspaces (`packages/domain`, `apps/api`, `apps/mobile`), strict TS, ESLint/Prettier, Docker Compose PostgreSQL 16, GitHub Actions CI (`SUB-004` part 1) | `SUB-001`, `SUB-002`, `SUB-003`, `SUB-004` | Research, UX/UI, Analyst Architect, Software Engineer | **G1, G2** |
| **Phase 1 — Design System & Native App Shell** | Native design tokens (Light/Dark/System), EN/TH i18n, typography scaling (200%), touch targets (`>=44pt/48dp`), reusable UI primitives (buttons, inputs, cards, badges, sheets/modals, skeletons, error/empty/offline banners), Expo Router 5-tab bottom bar (Phone `<768`) + sidebar/two-column layout (Tablet `>=768`) | `SUB-002`, `SUB-006` | UX/UI, Software Engineer | **G2, G3, G5** |
| **Phase 2 — Core Domain (`packages/domain`)** | Pure TypeScript engine with zero UI/DB deps: ISO 4217 minor-unit `bigint` money + wire string codec, exact rational half-even FX conversion + 7-day stale check, `@js-temporal/polyfill` recurrence engine (Jan 31, leap Feb 29, custom intervals, installments, annual contracts, pause/resume/cancel, 18-mo rolling horizon), occurrence status derivation, normalized/annualized/actual/remaining/overdue/forecast analytics, DST-safe reminder calculator, shared Zod schemas | `SUB-004` | Software Engineer | **G2, G3** (`>=90%` domain line coverage) |
| **Phase 3 — Backend & Persistence (`apps/api`)** | PostgreSQL 16 schema & `node-pg-migrate` migrations (`0001_initial_schema.sql`), async `scrypt` auth (register, email verify, login, refresh rotation + reuse revoke, reset password, logout, re-auth account delete), workspace isolation (app context + transaction-local RLS), all `/api/v1/*` routes + OpenAPI 3.1 snapshot, `Idempotency-Key`, optimistic `version` locking, append-only transactions/reversals/corrections, audit events, FX quotes, JSON/CSV export, real Docker PG integration tests | `SUB-005` | Software Engineer | **G2, G3, G4** |
| **Phase 4 — Core Mobile Features (`apps/mobile`)** | End-to-end native workflows backed by real API: Auth/Onboarding (THB + `Asia/Bangkok` default for Thai), Home Overview (dark teal hero + 2 KPI cards + drilldowns + Quick Add), Recurring List (search/filter/sort, phone Card/List + tablet Table), Add/Edit Sheet (`<=10s` path, conditional type fields, collapsible advanced, Save above keyboard), Recurring Detail (pause/resume/cancel/archive confirm dialogs), Record Payment (partial/overpayment/unknown settle), Transactions (reversal/correction audit), Calendar (month grid + day agenda + accessible list), Settings (categories, payment methods last4-only, preferences, export, account deletion) | `SUB-006` | Software Engineer | **G3, G4, G5** |
| **Phase 5 — Reporting & Analytics** | Overview KPIs matching spec fixture (`THB 2,896` monthly / `34,752` annualized / `2,176` actual / `720` remaining), Insights screen (category distribution, monthly actual vs projected, top expenses, payment method totals, accessible data tables), explicit missing-FX & unknown-amount exclusions (never zeroed), FX as-of/stale labels | `SUB-004`, `SUB-005`, `SUB-006` | Software Engineer | **G3, G4, G5** |
| **Phase 6 — Offline Persistence, Sync & Local Notifications** | `expo-sqlite` read cache + durable `mutation_outbox`, `expo-secure-store` refresh token only, immediate cached reads (`<=300ms`), sequential outbox flush with backoff + stable idempotency keys, `POST /v1/sync/mutations` & `GET /v1/sync/pull`, explicit `409` conflict resolution UI (`Review` / `Keep mine` / `Use server`), `expo-notifications` local scheduling (3d + due day default), permission-in-context, denied-permission fallback, deep links `/recurring/[id]`, complete local wipe on logout/account deletion | `SUB-005`, `SUB-006` | Software Engineer | **G3, G4, G5** |
| **Phase 7 — MVP Verification, UX Audit & Release Readiness** | UX/UI implementation audit (`SUB-007`, Gate G5), full QA test plan & test cases covering all 22 Critical Scenarios (`CS-01`–`CS-22`), real PostgreSQL security/tenant/concurrency tests, RNTL + Expo iOS/Android bundle export, verification report (`docs/testing/verification-report.md`), transparent logging of host-blocked native Xcode/Android SDK checks (`BLK-001`–`BLK-003`), PR to `main` (`SUB-008`, Gate G6) | `SUB-007`, `SUB-008` | UX/UI, QA Engineer, Orchestrator | **G4, G5, G6** |
| **Phase 8 — Post-MVP Enhancements (Deferred)** | P1 (`FR-17`–`FR-22`: Budgets, AI intake, Gmail/CSV import, Shared workspaces) and P2 (`FR-23`: Bank integration) — **NOT implemented in MVP**; kept strictly behind architectural extension points until G6 passes and owner approves scope. | *Out of P0 Backlog* | — | Deferred |

---

## 2. Detailed Phase Acceptance Criteria & Verification Commands

### Phase 0 & Phase 2 (`SUB-004`: Foundation + `packages/domain`)
**Acceptance Criteria:**
- Root `package.json` configures npm workspaces (`packages/domain`, `apps/api`, `apps/mobile`) with unified scripts: `lint`, `typecheck`, `test`, `test:domain`, `test:api`, `test:mobile`, `build`, `openapi:check`.
- `docker-compose.yml` starts PostgreSQL 16 cleanly with healthcheck and non-superuser runtime role for RLS testing.
- `.github/workflows/ci.yml` executes lint, typecheck, domain unit tests, PostgreSQL integration tests, OpenAPI check, mobile RNTL tests, and `expo export` for iOS & Android.
- `packages/domain` passes `>=90%` line coverage including Jan 31, leap/non-leap Feb 28/29, annual Feb 29, custom intervals, installment completion + skip non-extension, annual contract inclusive end date, pause/resume/cancel, price change preserving history, partial/overpayment/unknown settlement, rational half-even FX conversion, missing/stale FX, DST reminder offsets, and exact `spec.md` THB fixture (`289600` / `3475200` / `217600` / `72000`).

**Verification Commands:**
```bash
npm ci
npm run lint
npm run typecheck
npm run test:domain -- --coverage
```

### Phase 3 (`SUB-005`: Backend API + PostgreSQL)
**Acceptance Criteria:**
- Migrations apply cleanly from an empty Docker PostgreSQL database and are idempotent on re-run.
- All endpoints in `docs/architecture.md` Section 4 exist under `/api/v1/*` (plus `GET /health`), validated with Zod, documented in `apps/api/openapi/openapi.json` (OpenAPI 3.1).
- Cross-workspace read/write attempts return `404`/`403` and are blocked by BOTH repository scoping and PostgreSQL RLS under non-owner runtime role.
- Duplicate `POST /api/v1/occurrences/:id/payments` with identical `Idempotency-Key` replays `201` without creating a second transaction; mismatched payload returns `409 IDEMPOTENCY_CONFLICT`.
- Stale `PATCH /api/v1/recurring/:id` returns `409 VERSION_CONFLICT` with `serverVersion` and `serverRecord`.
- `DELETE /api/v1/auth/account` requires password re-authentication, revokes all refresh token families, and removes user/workspace data.

**Verification Commands:**
```bash
docker compose up -d postgres
npm run db:migrate --workspace=@subtrackers/api
npm run openapi:check --workspace=@subtrackers/api
npm run test:api
```

### Phase 1, 4, 5, 6 (`SUB-006`: Native Mobile App)
**Acceptance Criteria:**
- Expo SDK 58 (`expo@58.x`, `react-native@0.88.x`, `react@19.3.0`) installed via `npx expo install` with `npx expo-doctor` passing cleanly.
- Zero WebViews anywhere in `apps/mobile`; zero P1/P2 fake buttons or placeholder flows.
- All 5 primary tabs (`Home`, `Recurring`, `Calendar`, `Insights`, `More`) plus Auth/Onboarding, Add/Edit, Detail, Record Payment, Transactions, and Settings sub-screens render natively on phone (`<768`) and tablet (`>=768`), Light/Dark/System themes, and EN/TH locales.
- Offline reads load from `expo-sqlite` without blocking spinners; offline payment/edits queue durably in `mutation_outbox`, deduplicate on retry/reconnect, and surface `409` conflicts via the Resolve Sync Conflict UI.
- Notifications request permission only after first reminder configuration, respect OS denial gracefully, deep-link to `/recurring/[id]`, and clear completely on logout/account deletion alongside SQLite and SecureStore wipe.

**Verification Commands:**
```bash
npx expo-doctor
npm run typecheck --workspace=@subtrackers/mobile
npm run test:mobile
npx --workspace=@subtrackers/mobile expo export --platform ios --platform android
```

### Phase 7 (`SUB-007` & `SUB-008`: UX Audit & QA Verification)
**Acceptance Criteria:**
- UX/UI Pro Max Agent reviews all implemented screens against `docs/ux-ui-spec.md` and signs off Gate G5 checklist (`SUB-007`).
- QA Engineer executes all 22 Critical Scenarios (`CS-01`–`CS-22`), security/tenant isolation tests, export/deletion checks, and produces `docs/testing/test-plan.md`, `docs/testing/test-cases.md`, and `docs/testing/verification-report.md` (`SUB-008`).
- Environment-blocked checks (`BLK-001` Xcode native `.ipa` + iOS device smoke, `BLK-002` Android SDK `.apk`/`.aab` + Android device smoke, `BLK-003` external SMTP/FX/domain approvals) are transparently recorded as environment-blocked under Gate G6 rather than fabricated.

---

## 3. Quality Gate Enforcement Matrix (`G1`–`G6`)

| Gate | Name | Pass Criteria | Enforced After |
|---|---|---|---|
| **G1** | Requirement Traceability | Every P0 feature maps to `FR-01`–`FR-16` / `NFR-01`–`NFR-07` in `docs/execution/traceability.md`; measurable acceptance criteria exist; zero P1/P2 scope creep. | `SUB-003` |
| **G2** | Architecture Compliance | Clean Architecture boundaries enforced (`packages/domain` pure); PostgreSQL + SQLite + OpenAPI 3.1 contracts consistent; ADRs 001–006 approved. | `SUB-003`, `SUB-004`, `SUB-005` |
| **G3** | Code Quality | Lint 0 errors, strict TypeScript 0 errors, domain coverage `>=90%`, overall target `>=80%`, secret scan clean, no unresolved critical defects. | `SUB-004`, `SUB-005`, `SUB-006` |
| **G4** | Integration Verification | Real Docker PostgreSQL migrations & integration tests pass; mobile connects to real API; all 22 Critical Scenarios (`CS-01`–`CS-22`) verified; financial fixture parity confirmed. | `SUB-005`, `SUB-006`, `SUB-008` |
| **G5** | UX/UI Verification | Native HIG/Material compliance, phone `<768` + tablet `>=768`, WCAG AA contrast (Light/Dark), 200% font scale, VoiceOver/TalkBack labels, loading/empty/offline/conflict/error states verified. | `SUB-007` |
| **G6** | Release Readiness | All executable P0 gates pass, zero critical/high defects, reproducible build & deployment docs ready, verification report published, environment-blocked native/cloud approvals explicitly disclosed. | `SUB-008` |
