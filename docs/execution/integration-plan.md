# SubTrackers — Master Integration Plan

## 1. Monorepo Architecture & Package Boundaries

```text
sub-trackers/
├── package.json                  # npm workspaces root + unified scripts (lint, typecheck, test, build)
├── docker-compose.yml            # Local PostgreSQL 16 service for dev & integration tests
├── .github/workflows/ci.yml      # Lint, typecheck, unit, PG integration, OpenAPI & Expo bundle checks
├── packages/
│   └── domain/                   # Pure TypeScript domain logic & Zod/OpenAPI shared contracts (zero UI/DB deps)
├── apps/
│   ├── api/                      # Node.js TypeScript REST API + PostgreSQL migrations + OpenAPI 3.1 spec
│   └── mobile/                   # React Native + Expo + Expo Router + expo-sqlite + expo-secure-store + expo-notifications
└── docs/
    ├── spec.md                   # Authoritative product spec
    ├── architecture.md           # System architecture & contracts
    ├── implement-plan.md         # Phased implementation blueprint
    ├── design.html               # Interactive visual reference
    ├── ux-ui-spec.md             # Native iOS/Android/Tablet UI specification
    ├── research/                 # Evidence-based library compatibility reports
    ├── adr/                      # Architecture Decision Records
    ├── execution/                # Live execution tracking artifacts
    └── testing/                  # QA test plan, test cases, verification report
```

## 2. Integration Contracts Between Modules

1. **`packages/domain` -> `apps/api` & `apps/mobile`:**
   - Single source of truth for money minor-unit arithmetic, ISO 4217 exponents, recurrence date engine (calendar dates + IANA timezone), installment bounds, half-even FX conversion, normalized monthly/annualized run rates, actual vs projected analytics, and Zod DTO schemas.
   - Zero duplicated financial formulas between API and Mobile.
2. **`apps/api` -> `apps/mobile`:**
   - Versioned REST API (`/api/v1/*`) documented by OpenAPI 3.1 (`apps/api/openapi.yaml` or generated spec).
   - Wire money representation: integer minor units serialized as decimal strings (e.g. `"720.00"` or minor-unit integer string per architecture contract — locked in `docs/architecture.md`), never floating-point JSON numbers for accounting math.
   - Idempotency via `Idempotency-Key` header on all payment/mutation writes (`POST /payments`, sync mutations).
   - Optimistic concurrency via `version` integer (`409 CONFLICT` with server state payload for mobile conflict resolution UI).
3. **Offline Sync Integration (`apps/mobile` <-> `apps/api`):**
   - Mobile persists read cache + durable mutation queue in local SQLite (`expo-sqlite`).
   - Reconnect flushes queued mutations sequentially with deterministic client `idempotencyKey` and `baseVersion` so retries never duplicate payments.
   - Clear UI state machine per item: `synced` | `pending` | `conflict` | `error`.
4. **Git & Branch Integration:**
   - All work lands on `feat/subtrackers-mvp` in small, verified commits matching `#NO-JIRA@<type>(<scope>): <summary>` + OpenBot co-author trailer.
   - Pull Request opened against `main` only after Gates G1–G5 pass and G6 verification evidence is recorded.
