# SubTrackers — Product Specification v1.0

Status: implementation baseline | 2026-11-28
Companion documents: [architecture](architecture.md), [implementation plan](implement-plan.md), [interactive design](design.html).
Normative language: MUST = mandatory, SHOULD = recommended. P0 = release MVP; P1 = enhancement; P2 = future. Do not silently expand scope.

## 1. Product
A mobile-first recurring expense manager for individuals, households and professionals. Track obligations, not execute payments. Manual-first, automation-ready; original currency retained; actual spending never inferred from due dates. Primary clients: native iOS/Android using React Native. Tablet layouts adapt without creating a second product. English and Thai; default THB and Asia/Bangkok for Thai onboarding, editable. No bank credentials, payment processing, or subscription cancellation automation in MVP.

Success targets (validate with usability testing, not guarantees): add a known subscription within 10 seconds after onboarding; understand monthly obligation within 5 seconds; 95% successful first-time completion of add and mark-paid in 10-person usability test (report sample limitations). No silent data loss.

## 2. Personas and journeys
- Individual: see upcoming bills, add a subscription, record payment, cancel tracking.
- Power user: manage SaaS in multiple currencies, filter by card/category, forecast annual obligations.
- Household (P1): share a workspace with explicit roles, without exposing personal workspace.
- Journey A: launch → overview → Add → manual entry → save → updated list and next due.
- Journey B: notification → payment detail → confirm amount/date → record payment → updated actual spend.
- Journey C: recurring list → detail → change price effective next occurrence → preserve historical amounts.
- Journey D: AI Inbox (P1) → image or text → review extracted fields → confirm → create definition or transaction, never both implicitly.

## 3. Functional requirements and acceptance

| ID | Priority | Requirement / acceptance |
|---|---|---|
| FR-01 | P0 | Email sign-in, verification, reset, logout and account deletion; each account has private workspace. Unauthenticated users cannot retrieve finance data. |
| FR-02 | P0 | Overview: normalized monthly cost, annualized cost, current-month actual paid, remaining scheduled, overdue, upcoming 7/30 days, active count. Each number has label, definition and drilldown. |
| FR-03 | P0 | Create/edit/duplicate/archive recurring definitions; mandatory name, type, currency, amount or unknown estimate, cadence, first due date; category and payment method optional. |
| FR-04 | P0 | Types: subscription, fixed recurring, variable recurring, installment, annual contract, usage-based, trial. Type-specific fields appear only when needed. |
| FR-05 | P0 | Daily, weekly, monthly, quarterly, yearly and custom interval (positive integer plus day/week/month/year); preserve anchor date and month-end rule. |
| FR-06 | P0 | List search by service name, filter by type/status/category/method, sort by due date/name/normalized amount. Mobile list/cards; tablet grid or table with accessible column headings. |
| FR-07 | P0 | Detail shows next due, amount, cadence, status, owner, payment method, notes, history, future schedule. Edit, pause, resume, cancel tracking, archive actions. |
| FR-08 | P0 | Calendar month with selected-day agenda; previous/next month and today; overdue, due, paid, skipped distinguish by label/icon as well as color. |
| FR-09 | P0 | Record payment against occurrence with actual amount/currency/date, optional note. Support partial payment, reversal, corrections with audit. No automatic paid flag merely because date passed. |
| FR-10 | P0 | Category create/rename/archive; built-in AI & Software, Entertainment, Cloud Storage, Utilities, Insurance, Loan, Housing, Other. Archived category remains on history. |
| FR-11 | P0 | Payment method nickname/type/last4 optional; never full card/PAN/CVV or bank credentials. Filter and summarize by method. |
| FR-12 | P0 | Multi-currency ISO 4217; default reporting currency; FX date/source visible; missing rate shown separately, never treated as zero. |
| FR-13 | P0 | Reminder offsets configurable (default 3 days and due day); permission requested in context; notifications deep-link to relevant due item; disable in settings. |
| FR-14 | P0 | Basic insights: category distribution, actual vs projected by month, top expenses, payment method totals; accessible text alternative to charts. |
| FR-15 | P0 | Local cache, offline read and queued supported writes; pending/synced/conflict/error visibly distinguished. Reconnect must not duplicate payment. |
| FR-16 | P0 | Settings: language, currency, timezone, theme, notifications, export own data, privacy and account deletion. |
| FR-17 | P1 | Budget monthly/annual limits with warning thresholds; forecast 3/6/12 months; price change history. |
| FR-18 | P1 | Free trial reminder and conversion decision; no silent creation of actual payment. |
| FR-19 | P1 | AI screenshot, photo, PDF and natural-language intake. Extract candidate fields with evidence and confidence; editable preview required; duplicate warning. |
| FR-20 | P1 | Gmail import using explicit consent, minimum scopes, disconnect/revoke and source deduplication; no mailbox access by default. |
| FR-21 | P1 | Shared workspace invitation and roles owner/editor/viewer; personal workspace remains isolated. |
| FR-22 | P1 | CSV import with mapping, preview, validation errors per row and idempotency. |
| FR-23 | P2 | Bank integration, recurring detection, AI savings suggestions, cancellation links; separate consent and regulatory review. |

## 4. Domain rules
- Definition represents an obligation; occurrence represents one expected payment; transaction represents a confirmed financial event. Keep separate IDs. Definition states active, paused, cancelled, archived; occurrence states scheduled, partial, paid, overdue, skipped. Overdue is derived from local due date and outstanding balance. A trial is a type/lifecycle phase, not a paid occurrence.
- Money: integer minor units represented as decimal strings on wire; currency exponent from ISO 4217. Never binary float for accounting. Amount nonnegative; reversal links to original and is signed in accounting projection. Currency immutable for an existing paid occurrence; corrections append reversal/replacement.
- Cadence uses calendar dates and IANA timezone, not UTC durations. Monthly anchor 31 yields Feb 28/29 then Mar 31; end-of-month mode stays end-of-month. Feb 29 annual uses Feb 28 in non-leap years then returns to Feb 29. Custom 2 months anchors original day. DST changes reminder instant, not due date. Do not silently roll weekend dates.
- Installments: count and first due required, count includes first; stop generating after N. Skipping does not extend contract automatically. Annual contract end date inclusive; no schedules beyond end date unless renewed.
- Variable/usage amount can be estimated or unknown; unknown is shown as count, excluded from numeric forecast, not zero. Actual payment may differ from expected. Partial payment leaves outstanding max(expected minus net actual,0); unknown amount requires explicit settle confirmation. Overpayment counts as actual but outstanding zero.
- Pausing suppresses future occurrences from effective date; already due/paid history remains. Resume explicitly chooses next due and anchor; no automatic catch-up. Cancellation means stop tracking future bills, not cancel provider service. Archive hides from default views, preserves history. Edits effective on future unpaid occurrences only; never rewrite posted transactions. Confirm destructive actions and show effect.
- Scheduled occurrence uniqueness (definition_id, due_date); generated rolling horizon 18 months plus on-demand bounded query. Never duplicate on retry. Date and clock injectable in tests.
- Normalized monthly run rate: amount × annual frequency /12 (weekly 52, daily 365, monthly 12, quarterly 4, yearly 1, custom corresponding division); label as estimate, exclude paused/cancelled/unknown and finite obligations with no future due. Annualized run rate = monthly ×12, not exact next-12-month forecast. Actual = net confirmed transactions by paid date. Remaining = unpaid expected amounts for selected month (including overdue in that month); older overdue shown separately. Forecast sums dated occurrences in range; no double count; show missing FX/unknown amounts.
- FX: actual stores reporting rate snapshot at posting; scheduled uses dated quote with as-of label, stale warning after 7 days. Recompute reporting views if base currency changes using historical rates when available; never mutate original money. Round per converted transaction/occurrence half-even to reporting minor units.
- Example fixture (THB): ChatGPT 720, Netflix 419, Spotify 139, Claude 720, iCloud 99, Internet 799; all monthly = 2,896 monthly, 34,752 annualized; AI 1,440, entertainment 558, cloud 99, utilities 799. November 2026 example actual 2,176 and remaining 720 assumes five recorded payments, not automatic inference.

## 5. Screen inventory / native UX
| Screen | Content / behavior |
|---|---|
| Auth/onboarding | Sign in, verification, timezone/currency and optional notification permission after first reminder creation |
| Home | Dark teal hero, 2 KPI cards, upcoming list, overdue attention, quick add |
| Recurring | Search, filter chips, card/list switch; tablet table; grouped subscription/other type filters |
| Add/edit | Full-screen sheet on small phones, modal on tablet. Required fields first; collapsible advanced fields; inline errors, save above keyboard |
| Detail | Logo/initial, amount/cycle, next payment, record payment primary, history, overflow actions |
| Calendar | Month grid, day agenda, date navigation; accessible agenda fallback |
| Insights | Category chart + legend, monthly actual/forecast, top costs, missing-data notice |
| Transactions | Search/filter, actual history, correction/reversal flow |
| More/settings | Categories, payment methods, account, notifications, theme, data export, privacy |
| AI Inbox (P1) | Source choice, import progress, editable draft, reject/confirm |
| Budgets/shared (P1) | Limits and members under More; never crowd primary tabs |

Bottom tabs: Home, Recurring, Calendar, Insights, More. One prominent Add action in Home/Recurring, no duplicate floating action over tab bar. Native back gestures, safe areas, keyboard avoidance, pull to refresh, haptic only on explicit successful action. Preserve scroll/filter on navigation. At widths >=768 logical px use two-column or sidebar layouts; no forced portrait. Avoid web-only hover, tiny controls, nested scrolling. Targets >=44pt iOS /48dp Android; AA contrast, Dynamic Type/font scaling to 200%, VoiceOver/TalkBack labels, reduced motion, dark/light/system themes, no color-only statuses. Currency via locale-aware formatting; dates readable in Thai/English (storage Gregorian ISO). Loading skeleton, empty CTA, offline banner, retry state, permission denied and conflict resolution on all relevant screens. No blocking spinners for cached reads.

Design tokens: primary #183E38, accent #168575 (darken for text contrast), background #F5F7F6, surface #FFFFFF, text #182723, muted #52635D, border #DDE5E1, danger #B42318. Spacing 4/8/12/16/24/32, radius 12/16/24, typography native system 14/16/20/28/36 with scaling. Icons consistent outline; service initials fallback; no unauthorized logos required. See design.html for visual hierarchy; native accessibility takes precedence.

## 6. Nonfunctional acceptance
- NFR-01: test cold-start target <=2.5s on documented midrange device, cached home <=300ms; API p95 <=300ms for ordinary reads at 50 concurrent users in staging excluding third-party calls. Measure and report hardware/network.
- NFR-02: auth, access control and tenant isolation on every server operation; encrypted transport and backups; secure token storage; no sensitive logging. Export and deletion documented; no secrets in repo.
- NFR-03: recover from network loss, timeout and duplicate retries; payment writes atomic, idempotent, conflict-aware.
- NFR-04: screen-reader, large text, keyboard, contrast and dark mode tests; iOS and Android physical-device smoke tests required before release.
- NFR-05: CI lint/typecheck/unit/integration/build, reproducible lockfile, migration checks, dependency/secret scans. Domain coverage >=90% lines with meaningful boundary assertions; overall >=80% target.
- NFR-06: data export JSON/CSV, UTC timestamps plus local dates, deletion with disclosed backup retention; no third-party analytics by default.
- NFR-07: crash/error reports opt-in or strictly sanitized; no raw receipt content, card identifiers or tokens in telemetry.

## 7. Release boundary
MVP must satisfy P0 and tests in plan; P1/P2 behind flags or not present. No fake buttons, placeholder server, generated data in production, or claim of payment execution. Assumptions: backend choice and deployment targets proposed in architecture; no existing code at project inception. App store credentials, production domain, FX provider, AI provider and privacy policy require owner approval before release.
