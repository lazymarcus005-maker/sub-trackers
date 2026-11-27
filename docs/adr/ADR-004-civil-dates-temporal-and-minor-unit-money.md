# ADR-004: Civil Calendar Dates (`@js-temporal/polyfill`), Minor-Unit Money & Half-Even FX

- **Status:** Accepted
- **Date:** 2026-11-28
- **Decision Makers:** Analyst Architect Agent
- **Related Requirements:** `FR-02`, `FR-04`, `FR-05`, `FR-08`, `FR-09`, `FR-12`, `FR-14`

## Context
Recurring bills are defined by civil calendar dates (e.g., "the 31st of every month" or "Feb 29 every year") rather than fixed UTC millisecond intervals. Representing due dates as UTC timestamps causes off-by-one-day shifts across timezones and DST transitions. Similarly, binary IEEE-754 floating-point numbers introduce penny/satang rounding drift in financial totals and multi-currency conversions.

## Decision
1. **Civil Dates via `@js-temporal/polyfill`:**
   - Persist all due dates, contract dates, and paid dates as PostgreSQL `DATE` and JSON wire `YYYY-MM-DD` strings.
   - Perform all calendar arithmetic in `packages/domain` using `Temporal.PlainDate` with an injectable `Clock`.
   - Store `first_due_date`, `schedule_origin_date`, `anchor_day`, and `anchor_is_month_end` on each definition and always compute occurrence `k` from the anchor origin rather than iteratively from clamped dates (`Jan 31 → Feb 28/29 → Mar 31`; annual `Feb 29 → Feb 28 → Feb 29`). Never silently roll weekend dates or shift due dates on DST changes.
   - Store user timezone as an IANA identifier (e.g., `Asia/Bangkok`) and use `Temporal.ZonedDateTime` with `disambiguation: 'compatible'` exclusively for calculating local notification fire instants.
2. **Integer Minor-Unit Money & Locked Wire String Format:**
   - Store all monetary amounts as PostgreSQL `BIGINT` minor units according to ISO 4217 exponents (`0`, `2`, `3`).
   - Compute in `packages/domain` using `bigint` only (never JS `number` floats).
   - Serialize on JSON wire as base-10 integer minor-unit strings (e.g., `"72000"` for THB 720.00, `"-72000"` for signed reversals), validated with strict Zod regexes.
3. **Exact Rational Half-Even FX Conversion & Provenance:**
   - Store FX quotes as `NUMERIC(20, 10)` and serialize as positive decimal strings (`rateDecimal`), along with `rateDate` and `source`.
   - Convert amounts using exact `BigInt` rational arithmetic with **half-even (banker's) rounding** per transaction/occurrence, accounting for differing ISO 4217 currency exponents.
   - Snapshot the reporting conversion on actual transactions at posting time without mutating original money. Flag scheduled quotes older than 7 days as stale, and exclude missing-FX or unknown-amount items from numeric totals (reporting their counts separately, never treating them as `0`).

## Consequences
- **Positive:** Identical date and rounding behavior across Node 26 and React Native Hermes; guarantees exact parity with the `spec.md` THB fixture (`2,896` monthly / `34,752` annualized / `2,176` actual / `720` remaining) and all edge-case scenarios (`CS-01`–`CS-04`, `CS-14`–`CS-16`).
- **Negative / Trade-offs:** Adds `@js-temporal/polyfill` (~small pure JS footprint) until native `Temporal` ships universally in Hermes; clients must parse string minor units explicitly rather than relying on JSON numbers.
