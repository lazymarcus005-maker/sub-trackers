# SubTrackers — Master Execution Plan

**Repository:** `https://github.com/lazymarcus005-maker/sub-trackers`  
**Implementation Branch:** `feat/subtrackers-mvp` (branched from `main` at `4ebf74c`)  
**Workspace:** `/Users/marcus/OpenBot/Shared/sub-trackers`  
**Orchestrator:** Orchestrator Agent  
**Authoritative Baseline:** `docs/spec.md` (v1.0, 2026-11-28)

---

## 1. Initialization Audit & Recorded Document Gaps

| Document | Status at Inception | Resolution Strategy |
|---|---|---|
| `docs/spec.md` | Present (`4ebf74c`) | Authoritative product baseline (FR-01..FR-23, NFR-01..NFR-07, Domain Rules, Native UX tokens). Never silently modified. |
| `docs/architecture.md` | Missing | Authored by Analyst Architect Agent after Research compatibility verification; decisions logged in `docs/adr/`. |
| `docs/implement-plan.md` | Missing | Authored by Analyst Architect Agent & synchronized with `docs/execution/backlog.yaml`. |
| `docs/design.html` | Missing | Authored by UX/UI Pro Max Agent directly from `docs/spec.md` Section 5 tokens & screen inventory, paired with `docs/ux-ui-spec.md`. |

---

## 2. Host Environment Capabilities & Constraints

- **Node.js / npm:** `v26.8.1` / `11.19.0` (verified)
- **Docker / Docker Compose:** Running (`v5.4.0`) — real PostgreSQL database container available for migrations and integration tests.
- **Native SDK Constraints (recorded in `docs/execution/blockers.md`):**
  - `xcodebuild` requires full Xcode IDE (host has CommandLineTools only).
  - Android SDK / `adb` not installed (`ANDROID_HOME` unset).
  - No physical iOS/Android devices, App Store / Play Store credentials, or external paid FX/AI/email credentials configured.
  - **Verification Mitigation:** Validate React Native + Expo via strict TypeScript, Jest + React Native Testing Library, and `npx expo export --platform ios --platform android` JS/asset bundling, while transparently marking native Xcode/Gradle binary compilation and physical-device smoke tests as environment-blocked per Master Prompt Section 14.

---

## 3. MVP P0 Scope Boundary

Only **P0** requirements (`FR-01` through `FR-16`) and mandatory NFRs (`NFR-01` through `NFR-07`) are built in MVP. P1 (`FR-17`..`FR-22`) and P2 (`FR-23`) remain strictly out-of-scope / behind feature flags with zero fake buttons or placeholder claims.

---

## 4. Phased Delivery & Agent Ownership

| Phase | Scope | Primary Agent(s) | Quality Gate |
|---|---|---|---|
| **Init / Design** | Research compatibility (`docs/research/tech-feasibility.md`), Design (`docs/design.html`, `docs/ux-ui-spec.md`), Architecture (`docs/architecture.md`, `docs/implement-plan.md`, `docs/adr/`, `docs/execution/traceability.md`) | Research, UX/UI, Analyst Architect | **G1, G2** |
| **Phase 0 & 2** | Monorepo foundation (`packages/domain`, `apps/api`, `apps/mobile`), CI, Docker Compose PostgreSQL, Core Domain engine (recurrence, money minor units, installments, FX half-even, analytics math, >=90% coverage) | Software Engineer | **G2, G3** |
| **Phase 3 & 5 (Backend)** | PostgreSQL schema & migrations, Auth (email/verify/reset/logout/delete) + tenant isolation, REST API + OpenAPI 3.1, idempotency, audit events, payments/partial/reversal, analytics, FX quotes, offline sync endpoint, JSON/CSV export, real-PG integration tests | Software Engineer | **G3, G4** |
| **Phase 1, 4, 5, 6 (Mobile)** | Native Design System (light/dark/system, i18n EN/TH, >=44pt/48dp targets, tablet >=768px), 5-tab Expo Router shell (Home, Recurring, Calendar, Insights, More), Auth/Onboarding, Add/Edit Sheet, Detail, Transactions, Settings, `expo-sqlite` offline cache + durable mutation queue + sync conflict UI, `expo-notifications` reminders & deep links, RNTL tests + Expo iOS/Android bundle export | Software Engineer + UX/UI Review | **G3, G4, G5** |
| **Phase 7 (Verification)** | Test plan, test cases covering all 22 Critical Scenarios (Section 11), functional/integration/security/accessibility/bundle checks, `verification-report.md`, PR creation | QA Engineer + Orchestrator | **G4, G5, G6** |
