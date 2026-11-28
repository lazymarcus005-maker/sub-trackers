# SubTrackers — Session Handoff

- **Current Branch & Commit:** `feat/subtrackers-mvp` (pushed to `origin/feat/subtrackers-mvp` with Pull Request opened against `main`)
- **Completed Tasks:** `SUB-001` through `SUB-013` (all P0 MVP tasks and remediation cycles complete).
- **Current Implementation State:**
  - `packages/domain`: Pure TypeScript financial, recurrence, FX half-even, analytics, reminder, and Zod v4 schema engine (`29/29` tests, `94.41%` line coverage).
  - `apps/api`: Fastify 5 + PostgreSQL 16 (migrations `0001`–`0004`, 13 tables, forced RLS, non-superuser `subtrackers_app`), OpenAPI 3.1 (`39` paths), rotating refresh tokens, idempotency, optimistic locking, analytics, FX, sync, JSON/CSV export (`8/8` real Docker PG integration suites).
  - `apps/mobile`: React Native + Expo SDK 58 + Expo Router native app (zero WebViews, zero P1/P2 fake controls), 5-tab/tablet responsive shell, Light/Dark/System themes (WCAG AA button contrast `7.10:1` / `8.07:1`), EN/TH localization, `expo-sqlite` cache + durable outbox + conflict modal, `expo-secure-store` refresh token only, `expo-notifications` reminders + deep links (`31/31` RNTL tests, Expo iOS & Android bundle export verified).
- **Last Successful Verification Commands:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` (`68/68`: domain 29 @ `94.41%`, API 8 on Docker PG `55432`, mobile 31), `npm run openapi:check` (`39` paths), `npm run build` (includes `expo export --platform ios --platform android`).
- **Failed Tests / Unresolved Defects:** Zero Critical/High defects. Two non-blocking Medium UX items (`M-02`, `M-05`) and 22 moderate Expo-chain `npm audit` advisories (`DEF-002`, zero high/critical) documented in `docs/testing/`.
- **Architectural Decisions:** `DEC-001`..`DEC-004` (`docs/execution/decisions.md`) and `ADR-001`..`ADR-006` (`docs/adr/`).
- **Pending Tasks:** Native iOS/Android cloud builds (EAS / Xcode / Android SDK), physical device smoke + VoiceOver/TalkBack testing, and production credentials/approvals (`BLK-001`–`BLK-003`).
- **Next Executable Task:** Owner review & merge of PR on `main`, followed by EAS cloud native builds (`apps/mobile/eas.json`) and production credential provisioning.
- **External Dependencies & Approvals:** `BLK-001` (Xcode/Apple credentials/iOS device), `BLK-002` (Android SDK/Play credentials/Android device), `BLK-003` (SMTP, FX provider, production domain, legal privacy policy).
