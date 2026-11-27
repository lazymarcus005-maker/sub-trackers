# ADR-006: Local Reminders, Privacy Minimization & Account Deletion Lifecycle

- **Status:** Accepted
- **Date:** 2026-11-28
- **Decision Makers:** Analyst Architect Agent
- **Related Requirements:** `FR-01`, `FR-11`, `FR-13`, `FR-16`, `NFR-02`, `NFR-06`, `NFR-07`

## Context
SubTrackers must remind users before bills are due (default 3 days before and on the due day) while respecting mobile OS privacy conventions, handling denied permissions gracefully, strictly excluding sensitive card/bank credentials, and supporting full verifiable account deletion including local device data.

## Decision
1. **Local-Only Scheduling for P0 (`expo-notifications`):**
   - P0 reminders use on-device local notification scheduling via `expo-notifications` (no APNs/FCM remote push credentials required for MVP).
   - Fire instants are computed in `packages/domain/src/reminders.ts` using `Temporal.ZonedDateTime` in the user's IANA timezone and tracked in SQLite `scheduled_notifications` keyed by `(occurrenceId, offsetDays, timezone, dueDate)` to prevent duplicates and stay within iOS 64-notification OS limits (rolling 30-day window, max 60 scheduled slots).
   - Reconcile schedules on app resume, sync completion, payment recording (cancels reminders for paid items), pause/cancel, and timezone/offset edits.
2. **Permission-in-Context & Graceful Denial (`CS-21`):**
   - Request OS notification permission ONLY after the user configures or enables their first reminder, preceded by an in-app explanation.
   - If denied, persist in-app reminder preferences, display a clear "Notifications disabled in system settings" banner with an `Open Settings` deep link, never loop permission prompts, and keep all in-app upcoming/overdue views fully functional.
3. **Authenticated Deep Links:**
   - Notification taps route via Expo Router (`subtrackers://recurring/<definitionId>?occurrenceId=<occurrenceId>`).
   - Before displaying financial data, the app verifies active auth session and workspace ownership; if signed out, it prompts Sign In and resumes the validated deep link after login.
4. **Data Minimization & Sanitized Observability:**
   - Payment methods store strictly `nickname`, `method_type`, and optional 4-digit `last4` (`/^\d{4}$/`). Full PAN, CVV, expiry, and bank credentials are rejected by strict Zod schemas and absent from DB/UI.
   - Zero third-party analytics SDKs by default; error/server logs redact Authorization headers, tokens, passwords, emails, and financial notes.
5. **Re-Authenticated Account Deletion & Local Wipe (`CS-22`):**
   - `DELETE /api/v1/auth/account` requires password re-authentication and explicit confirmation phrase, revokes all refresh token families, cascades deletion across `users → workspaces → all financial tables`, and returns a clear backup-retention notice.
   - Upon server confirmation (and on Logout for local session data), the mobile app cancels all scheduled OS notifications, deletes the SecureStore refresh token, clears in-memory JWTs, wipes all `expo-sqlite` tables (`cached_entities`, `mutation_outbox`, `scheduled_notifications`, `sync_meta`), and resets TanStack Query caches.

## Consequences
- **Positive:** Works reliably offline and in Expo Go/dev builds without remote push infrastructure; meets Apple HIG / Material 3 permission best practices and strict privacy/deletion standards (`NFR-02`, `NFR-06`, `NFR-07`).
- **Negative / Trade-offs:** Local notifications depend on OS scheduling reliability and app-resume reconciliation when recurring data changes on another device; documented transparently to users alongside in-app upcoming/overdue tracking.
