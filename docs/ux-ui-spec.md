# SubTrackers — Native Mobile & Tablet UX/UI Specification

**สถานะ:** Implementation handoff · **ขอบเขต:** P0 เท่านั้น (FR-01–FR-16) · **แพลตฟอร์ม:** React Native + Expo, iOS และ Android, native UI เท่านั้น — ห้ามใช้ WebView

อ้างอิงข้อกำหนดผลิตภัณฑ์: [`spec.md`](spec.md); ภาพและ interaction reference: [`design.html`](design.html). `spec.md` เป็นข้อกำหนดหลักหากมีข้อความขัดกัน. ห้ามทำ AI intake, Gmail import, household sharing, budget หรือ bank integration เพราะเป็น P1/P2.

## 1. Product principles and navigation

- บริหาร “ภาระผูกพันที่เกิดซ้ำ” และบันทึกการจ่ายเอง แอปไม่ดำเนินการชำระเงินและไม่ทำเครื่องหมายจ่ายจากวันครบกำหนดโดยอัตโนมัติ
- เพิ่มรายการที่ทราบข้อมูลอยู่แล้วให้เสร็จภายในเป้าหมาย ≤10 วินาที: เปิด Add → กรอก required fields ที่อยู่บนสุด → Save
- แยก `Projected/Scheduled` ออกจาก `Actual paid` ในทุกหน้าที่มียอดรวม; unknown amount/FX ต้องแสดงเป็นข้อมูลขาด ไม่แทนด้วยศูนย์
- แสดง offline, pending, conflict และ error อย่างเปิดเผย; ห้ามล้างข้อมูลผู้ใช้เงียบ ๆ
- ภาษา EN/TH; ค่าเริ่มต้นของผู้ใช้ภาษาไทยคือ THB และ `Asia/Bangkok` (แก้ไขได้)

### App shell

Bottom tab bar มี 5 destinations เท่านั้น: `Home`, `Recurring`, `Calendar`, `Insights`, `More`. หน้ารอง (Detail, Add/Edit, Record Payment, Transactions และ Auth) ใช้ native stack push/modal ตามอุปกรณ์; back gesture และ system back ต้องทำงาน. Home/Recurring มี Quick Add เด่น; ไม่แสดง FAB ซ้อน tab bar. คง search/filter/scroll position เมื่อกลับจาก Detail. ใช้ pull-to-refresh เฉพาะ list ที่รองรับ refresh และแสดงผล offline ได้ทันทีจาก cache.

### Layout breakpoints

- **Compact phone:** logical width `<768pt/dp`. หนึ่งคอลัมน์, bottom tabs, Add/Edit full-screen sheet, Detail เต็มหน้า, filter เป็น bottom sheet.
- **Tablet:** logical width `>=768pt/dp`. ใช้ sidebar (กว้าง 220–256) หรือ navigation rail + content; Home/Recurring/Insights ใช้สองคอลัมน์หรือ table; Detail เปิดเป็น side pane/modal; Add/Edit เป็น centered modal กว้าง 560–680. ไม่บังคับ orientation และไม่ยืดฟอร์มจนอ่านยาก.
- Layout ใช้ `useWindowDimensions()`; ต้อง reflow ขณะหมุนจอ/resize ไม่พึ่ง device model.

## 2. Design system and native tokens

### 2.1 Color tokens

ชื่อและค่า Light เป็น source token ตาม `spec.md` Section 5; `accent` คงค่าสี identity `#168575`; ข้อความ/ไอคอนที่ใช้ accent บนพื้นสว่างต้องใช้ accessible derived `accentText #0B6256` (contrast สูงขึ้น) แทนการเปลี่ยน identity token. ตรวจ contrast ทุกคู่จริงก่อน release.

| Token | Light | Dark | Usage |
|---|---|---|---|
| `primary` | `#183E38` | `#D5EEE6` | hero, primary actions (dark theme use as text/highlight; container `#244A40`) |
| `accent` | `#168575` | `#55B7A5` | brand fills/selected indicators |
| `accentText` | `#0B6256` | `#70D1BD` | links/labels on surfaces for AA readability |
| `background` | `#F5F7F6` | `#111916` | screen canvas |
| `surface` | `#FFFFFF` | `#1B2521` | cards, sheets, input |
| `text` | `#182723` | `#EDF4F0` | primary text |
| `muted` | `#52635D` | `#B0BDB6` | secondary labels, metadata |
| `border` | `#DDE5E1` | `#35443D` | separators, field borders |
| `danger` | `#B42318` | `#FF8A80` | destructive/error text/icon; dark container `#492522` |
| `success` | `#176B48` | `#83D3A8` | synced/paid confirmation |
| `warning` | `#805500` | `#F4C76B` | overdue/attention text |
| `warningSurface` | `#FFF3D8` | `#3A3020` | warning container |
| `successSurface` | `#E8F5EE` | `#1C3529` | positive status container |

Theme selection `Light`, `Dark`, `System`; System follows OS appearance. Theme applies to status bar, navigation bars, sheets, alerts, controls and chart labels—not only React view backgrounds. Avoid alpha-only text for disabled states; use a readable disabled token and explanatory state.

### 2.2 Spacing and shape

Use only base spacing increments `4, 8, 12, 16, 24, 32` (dp/pt logical units). Default screen gutters 16 phone / 24 tablet; section gap 24; card padding 16 phone / 20–24 tablet. Corner radii `12` (inputs/chips), `16` (cards), `24` (large hero/modal). Separator 1 logical px. Elevation: low card elevation (iOS shadow / Android elevation 1–2); modal elevation 8–12; don’t combine heavy shadow and border. Safe-area padding is additional inset, never subtracted from the touch target.

### 2.3 Typography / Dynamic Type

Use platform system fonts (`System` on iOS; Roboto on Android) with Thai fallback managed by OS. Scale labels using semantic variants and allow platform font scaling; never set `allowFontScaling={false}` on user-facing content.

| Variant | Base size / line height | Typical use |
|---|---:|---|
| `caption` | 12 / 16 | timestamps, secondary metadata (not essential instructions alone) |
| `bodySmall` | 14 / 20 | supporting text, compact list metadata |
| `body` | 16 / 24 | default copy, form input, list title |
| `titleSmall` | 20 / 28 | card/section title |
| `title` | 28 / 36 | screen title |
| `display` | 36 / 44 | primary KPI only; may wrap/scale |

Numbers use tabular digits where font supports it; align currency figures to end. Thai copy line-height >=1.45, no forced uppercase and no truncation of amounts, due dates, or errors. At 200% font scale, controls may grow vertically, lists wrap, horizontal card grids collapse, and tabs may use scrollable labels while all destinations remain reachable.

### 2.4 Touch, icons and service initials

- Minimum hit target: **44×44pt iOS**, **48×48dp Android** for all actionable items. Separate nearby destructive controls. Row can be 64–72 high; icon itself may be 20–24.
- Use one consistent outline icon family (Lucide React Native or platform-consistent set); map icon names centrally. Always pair status/category icon with visible text; status never depends on color alone.
- Service identity uses user-selected/local catalog icon when available. If absent or image fails, render circle/squircle with service initial (uppercase Latin or first Thai grapheme), neutral/brand-soft background, accessible name equal to service name. Do not require third-party brand logos.
- Icon-only buttons require localized accessibility labels and hints; decorative icons are hidden from VoiceOver/TalkBack.

### 2.5 Money/date display

Store and calculate minor units as integer/string per domain; do not use binary floating point for arithmetic. Format using selected locale and ISO-4217 currency. Keep original currency and reporting conversion visibly distinct (`THB 720` vs converted amount); show FX date/source. Use civil due dates and IANA timezone; date labels follow user locale, stored dates remain Gregorian ISO. Paid date drives actual spending.

## 3. Native implementation contract

- Use React Native components and Expo native modules (Expo Router, SecureStore, SQLite, Notifications, NetInfo, etc. according to architecture). No WebView, DOM, HTML screen embedding, or browser-only interactions.
- Render tab shell and screen controls as native accessible components; use native stack/modal presentation, platform safe area and keyboard APIs. Shared domain rules/data contracts should not be copied into UI calculations.
- Local cached reads render immediately. Sync queue indicates pending changes and uses idempotent server mutation IDs; reconnect cannot create duplicate payments.
- Forms use controlled/validated fields, native keyboard types (`decimal-pad`/`numeric`, email keyboard), inline errors and focus first invalid field. Persist draft locally when navigating away or losing connection.
- Request notification permission only after user enables/creates the first reminder, explaining value in context. Default offsets are 3 days and due day. If denied, keep reminders configured in app and offer a link to system Settings; do not repeatedly prompt. Tapping notification deep-links to the relevant due item.
- Light haptic feedback only after explicit successful save/record action; honor reduce motion and system haptics settings.

## 4. Navigation and role/state rules

Screen hierarchy:

```text
Auth stack: Sign in → Register / Verify email / Reset password
Main tabs: Home | Recurring | Calendar | Insights | More
  Home → Add/Edit, Detail → Record Payment, Transactions
  Recurring → filters/search → Detail → Add/Edit, Record Payment
  Calendar → day agenda → Detail → Record Payment
  Insights → accessible chart/table drilldown → filtered Recurring/Transactions
  More → Categories, Payment methods, Account, Notifications, Preferences, Export, Privacy
```

Every write is available only to the signed-in account’s private workspace. No shared workspace/member controls in P0. Cancel tracking is not cancellation of the provider service. Pause/resume/cancel/archive prompts state exactly which future occurrences change; history remains. Edit affects future unpaid occurrences only; posted transactions are corrected with reversal/replacement, never overwritten.

## 5. Screen-by-screen specifications

For every screen below, cached content remains visible while background refresh runs. “Tablet” means width >=768 logical units. Native controls adapt to Dynamic Type and orientation.

### 5.1 Auth & Onboarding (FR-01, FR-16)

#### Sign in

- **Phone:** centered scrollable form, top brand/name, email, password + reveal control, `Sign in`, links `Create account` and `Forgot password?`; content max width 440. Keyboard scrolls field into view; submit remains reachable through keyboard Return and a visible button.
- **Tablet:** two-pane calm brand/help area + form card (max 440), vertically centered; no decorative area blocks the form at larger text.
- Email/password labels persist; paste/password manager supported. Generic credential error avoids account enumeration. Loading disables repeated submit; offline state explains connection is required to authenticate if no cached session.

#### Register

- Fields: name, email, password, confirm password (if required by contract); visible password guidance; submit `Create account`. Inline validation; focus first invalid field; duplicate email response is safe and actionable.
- Success proceeds to email verification screen; do not imply account verified before confirmation.

#### Email verification

- State explains email sent and target masked email; actions `I verified` (recheck), `Resend email` (with cooldown), `Change email` returns to registration. Show offline retry; don't reveal verification secrets.
- Deep link opens app and confirms verified status; otherwise recheck state from server.

#### Reset password

- Email field and `Send reset link`; success uses generic confirmation. New-password form is opened only from valid secure reset link; expiry/reuse error offers request-new-link path.

#### Locale/timezone onboarding

- After account creation, choose language EN/TH (preselect device language if supported), reporting currency and timezone. For Thai language preselect THB and `Asia/Bangkok`; all are editable. Explain currency is reporting preference and original amount is retained. Save and open Home.
- Do not request notification permission during initial onboarding. Request in context after first reminder is configured (Section 5.9).

### 5.2 Home / Overview (FR-02, FR-13, FR-15)

- **Phone layout:** scroll screen with app header (greeting/title + avatar/account entry); dark teal hero `primary #183E38` contains `Normalized monthly` and large total; smaller `Annualized` comparison below. Two KPI cards in a 2-column grid: `Actual paid this month` and `Remaining scheduled this month`. Under them overdue attention card when nonzero; upcoming list with 7/30 day toggle; active count; `Quick add` accessible primary button. Offline/sync banner placed above content and remains dismissible only if it doesn't hide pending/error status.
- **Tablet:** navigation sidebar/rail; content max ~1200; hero across top or left 40%; KPI cards in 2×2 grid; upcoming agenda beside drilldown; Quick Add in page header.
- **Drilldown:** tap each KPI to open a filtered list and a “How this is calculated” disclosure. Normalized monthly = run rate, estimated; Annualized = normalized monthly ×12, not exact next 12-month schedule. Actual paid = net transactions grouped by paid date. Remaining scheduled = unpaid expectations in selected month; old overdue shown separately. Overdue derived by due date/outstanding but never changes an occurrence to paid. Upcoming 7/30 days counts/amounts are separate labels; unknown values counted separately.
- **Quick add:** opens Add/Edit with required fields first and keyboard-ready focus. No AI capture CTA in P0.
- **Sync banner:** `Offline`, `N changes pending`, `Conflict needs review`, or retryable error with action; synced state may collapse to subtle status.

### 5.3 Recurring list (FR-03–FR-06, FR-11)

- **Phone:** title + search field; filter chips for Type, Status, Category, Payment method; sort menu Due date / Name / Normalized amount; Card/List segmented switch; one-column cards by default. Card order: logo/initial + name/type, amount + cadence, next due + status, category/method metadata; tapping opens Detail. Use top-right Add action (>=44pt/48dp). Search matches service name.
- **Tablet:** sidebar remains; toolbar search/filter/sort. Default accessible table with semantic header labels Name, Type, Amount, Cadence, Next due, Status, Category, Method; row action is separate Detail button. Grid switch optional if useful; table must remain keyboard/screen-reader navigable. At narrow tablet, hide nonessential category/method columns behind row details, not amount/status/date.
- Filter sheet/dialog has explicit Apply and Clear; active filters shown as removable chips and query retained after navigation. Sort retains selected sort visibly. Empty result offers clear-filter; truly empty collection offers `Add recurring item`.
- Status taxonomy follows domain: Active, Paused, Cancelled, Archived. Occurrence status labels (Scheduled, Partial, Paid, Overdue, Skipped) are distinct; Trial is a recurring type/lifecycle, not a payment status.

### 5.4 Add / Edit Recurring (FR-03–FR-05, FR-10–FR-11)

- **Phone:** full-screen native sheet/stack page on compact phones. Header has Cancel/back and `Add recurring`; scrollable body with sticky bottom Save above software keyboard. Required fields at top in this order: Name, Type, Currency, Amount or Unknown estimate, Cadence, First due date. Category and payment method are optional. Show inline errors; no multi-step wizard.
- **Tablet:** centered modal (560–680 wide) with persistent header/footer, scrollable body; if width allows, two columns for cadence/date and category/payment method; keep Name and Amount full-width. Keyboard avoids modal footer or scrolls it into view.
- **Type-dependent fields:**
  - Subscription/fixed recurring: required amount, cadence, first due date.
  - Variable/usage-based: amount can be `Unknown` or estimated; unknown excluded from numeric forecast, displayed as `Amount unknown`.
  - Installment: count + first due required; count includes first payment; stop schedule after N; skipping doesn't extend it.
  - Annual contract: inclusive contract end date; don't schedule beyond end unless renewed.
  - Trial: type/lifecycle state; no implied payment occurrence or automatic conversion.
  - Cadence selector Daily, Weekly, Monthly, Quarterly, Yearly, Custom. Custom requires positive integer + unit. Preserve original anchor and EOM behavior. Do not silently roll weekend dates.
- **Progressive fields:** `Advanced` collapsible contains notes and domain-specific optional end/estimate metadata; retain entered values when collapse/expand. Do not crowd required controls.
- **Under-10-second path:** focus Name; type, choose type/currency/amount/cadence/due date using native pickers; Save remains visible above keyboard. Use sensible defaults only where unambiguous (user reporting currency, locale timezone); never invent amount/date.
- **Edit/duplicate:** edit loads current values; only affects future unpaid occurrences. Duplicate creates a new unsaved draft and does not copy transaction history. Archive action is on Detail, not Save form.

### 5.5 Recurring Detail (FR-07)

- **Phone:** top nav back + overflow; identity block logo/initial, name, type and active/paused status; amount/currency and cadence; next due date with occurrence state and payment method. Primary full-width `Record payment` when an expected occurrence is recordable; no implication that it executes a payment. Sections: schedule (next due/future dates), history (latest actual transactions), category/method, notes. Overflow actions Edit, Pause/Resume, Cancel tracking, Archive.
- **Tablet:** left detail pane ~40% identity/amount/primary action; right pane history and future schedule; on smaller tablets open as modal. Keep the same hierarchy/actions.
- **Action semantics:** Pause asks effective date; Resume asks next due date and anchor rule; Cancel tracking says future reminders/schedule stop and provider subscription is unaffected; Archive says item leaves default list while history remains. Confirm dialog names item and consequence; cancel is safe default. Posted history never disappears.
- Future schedule is clearly `Scheduled/Projected`, visually separate from actual payment history. Unknown amounts show “Unknown”, not `0`.

### 5.6 Record Payment & Transactions (FR-09, FR-11, FR-12)

#### Record payment form

- Open from Detail/occurrence or reminder deep link. Show expected amount/currency/date as context; editable actual amount, currency, paid date, optional method, optional note. Partial payment supported; amount must be positive, original currency retained. Keyboard is decimal numeric; Save remains above keyboard.
- If actual differs from expected, show both values and outstanding estimate; do not auto-adjust the recurring definition. Unknown estimate requires explicit entered actual amount and user confirms settlement if there is no known expected balance. Overpayment remains actual, outstanding is zero.
- Save is idempotent; pending state remains visible offline. Never set Paid just because due date passed. Partial state remains until net confirmed actual meets expected; reversals/corrections recalculate status.

#### Transactions list

- **Phone:** reachable from Home KPI drilldown/More or Detail history; title `Transactions`, date-range filter, search, status/type filter; rows show service, paid date, actual amount + original currency, payment method, audit badge if correction/reversal. Tap opens transaction detail.
- **Tablet:** accessible table `Date paid`, `Service`, `Actual`, `Currency`, `Method`, `Occurrence`, `Audit`; sort date and filter. Show totals as actual net totals by paid date, clearly label currency and FX state.
- **Correction/reversal:** transaction detail action opens a confirmation/form flow. Reversal creates linked compensating event; correction appends reversal plus replacement. Never mutate original row silently. Confirmation previews resulting net actual and keeps an audit badge (`Reversed`, `Corrected`, `Pending sync`).

### 5.7 Calendar (FR-08)

- **Phone:** header month/year with previous, next, Today controls; 7-column month grid with weekday headers and accessible date labels. Day cell markers pair status icon/label on selection/details: Overdue, Due, Paid, Skipped. Distinct icon + color + text; no color-only encoding. Below grid, selected-day agenda list grouped by occurrence, each opens Detail/Record Payment. Swipe month navigation is supplementary, never only means.
- **Tablet:** calendar grid in left 60–65%, selected-day agenda in right pane; maintain visible month navigation and selected date. At large text/landscape, use agenda list fallback and month grid as secondary section.
- **Accessibility:** grid cells expose full date + count + status; screen reader can navigate dates; provide an always-available agenda/list view equivalent to grid. Today and selected date have non-color outline/selection cue.
- Only occurrences exist in calendar; a due marker is not a payment. Do not roll dates over weekend or silently mark missed as paid.

### 5.8 Insights (FR-12, FR-14)

- **Phone:** period selector and reporting currency label; category distribution card with chart plus text legend and values; actual vs projected by month chart with two series and explicit legend; top expenses ranked; payment method totals. Each chart has `View data table` accessibility control. Missing FX and unknown amount appear in a dedicated notice and excluded-count summary.
- **Tablet:** two-column grid; category chart + legend on left, actual/projected time series wide on right; top expenses and payment method totals as accessible tables below. Keep chart labels/legend visible at font scale; no hover-only tooltips.
- Actual series uses recorded transaction paid dates/net amounts. Projected series uses dated scheduled obligations for selected period; may not equal normalized monthly run rate. Display both in identical reporting currency only when FX is available; missing rate rows remain listed under “Not converted” and never appear as zero. FX source/as-of date visible. Top expenses explain whether ranked by actual paid or projected obligation.
- Colors use separate palettes/pattern/marker shapes and labeled legend; screen reader receives month, series and value for every point.

### 5.9 More / Settings (FR-10–FR-16)

**More landing:** grouped native list with account header and sync status; sections `Manage`, `Preferences`, `Data & privacy`. Phone one-column; tablet settings sidebar + detail pane. Every row has title, short value/description, accessible disclosure.

#### Categories (FR-10)

- List built-ins: AI & Software, Entertainment, Cloud Storage, Utilities, Insurance, Loan, Housing, Other. Create, rename, archive; don't delete a used category or remove its label from historical entries. Create/edit form has name and Save; archive confirmation explains it is removed from new-item choices but remains on history. Empty custom list has Add category CTA.

#### Payment methods (FR-11)

- List nickname, method type and optional last four digits only. Add/edit form allows nickname/type/last4; input enforces max 4 digits. No PAN, CVV, bank login, routing/account credentials fields. Archive unused method; history continues to show prior method label. Do not imply stored credentials.

#### Account and authentication (FR-01)

- Account profile: name/email, verification status, sign out. Password reset/change uses secure auth flow. Delete account requires re-authentication, explicit confirmation, clear data/deletion/export notice, then removes account data per retention policy and wipes local cache/queued private data. Cancel option is safe; never make delete a one-tap row action.

#### Notifications / reminders (FR-13)

- Toggle reminders and offsets (default 3 days before + due day); permission prompt only after first reminder configured, with explainer. Permission granted: show active device status. Denied/restricted: show `Notifications disabled in system settings`, in-app reminder schedule still editable, `Open Settings` deep link when platform supports. No repeated unsolicited prompt. Notification tap opens relevant occurrence/Detail. Disable removes future scheduled local notifications.

#### Theme, language, currency, timezone (FR-12, FR-16)

- Theme segmented/radio list Light/Dark/System; apply immediately and persist.
- Language EN/TH; apply screen copy immediately, persist, dates/numbers format accordingly. Changing language does not silently change currency/timezone.
- Reporting currency select ISO 4217; default THB when Thai onboarding. Original values remain unchanged. Explain conversion rate/source/date and missing-rate state.
- Timezone selector uses IANA names/search (e.g. Asia/Bangkok). Due dates are civil dates; timezone changes reminder instant calculations, not due dates.

#### Export / privacy (FR-16)

- Export own data: choose JSON or CSV, show included records and currency/date caveat; generate file with native share/save sheet. Pending writes must sync or be explicitly disclosed before export; export failure offers retry. No fake “cloud backup” claim.
- Privacy screen explains stored finance data, offline cache and deletion; account deletion flow as above. Do not add third-party analytics consent or AI upload controls because no P0 AI intake exists.

## 6. Screen state matrix (all P0 screens)

Global shell, tabs, auth, lists, forms, charts, and settings use the following states as applicable. Cached read never blocks on a spinner.

| State | UX behavior | Required screens |
|---|---|---|
| Initial loading / cached read | Render cached data immediately; skeleton only for unavailable sections; no blocking spinner over cached Home/List | Home, Recurring, Detail, Calendar, Insights, Transactions, Settings |
| Empty | Explain why empty and offer relevant P0 CTA (`Add`, clear filters, configure reminder); no fake/disabled feature button | Home, Recurring, Calendar agenda, Transactions, category/method lists, Insights |
| Offline | Persistent compact banner; cached reads remain usable; supported writes queue durably and show pending count; auth requiring server says connection required | All signed-in screens, Add/Edit, Record Payment, Settings export |
| `synced` | Subtle confirmation/timestamp in sync details; don't show success banner that crowds content | Home, list, detail, settings |
| `pending` | Label item/transaction `Pending sync` with icon/text; prevent duplicate tap; allow safe navigation | Add/Edit, payment, transactions, lists, Home |
| `conflict` | Block ambiguous overwrite; show local/server values and last-updated times; user chooses Keep mine / Use server / Review; explain consequence; preserve both until resolved | Edits, payment corrections, category/method/settings sync |
| `error` | Inline actionable explanation + Retry; retain typed data; distinguish validation vs network vs server; never display raw stack/token | Every server interaction |
| Permission denied | Explain feature is unavailable by OS choice; link system Settings, retain app-side settings, no repeated prompt loop | Reminders/settings |
| Validation | Inline field errors, `aria` equivalent native error announcement; focus first invalid; preserve all values | Auth, Add/Edit, payment, settings forms |
| Destructive confirmation | Name target + exact effect; cancel is default; preserve past transactions/history | Pause/resume/cancel/archive/delete account/reversal |

### Sync conflict dialog

Native alert/sheet with title `Resolve sync conflict`, record name and two values (local vs server), timestamps, action explanation, buttons `Review`, `Keep mine`, `Use server`; destructive/overwriting choice is never preselected. For financial transactions, never discard a committed server transaction through generic overwrite—use reversal/correction flow and idempotency key. Keep conflict state visible until server confirms resolution.

## 7. Accessibility & release checklist — Gate G5

- [ ] **Contrast:** all text meets WCAG AA (4.5:1 normal, 3:1 large); controls/focus boundaries at least 3:1 where applicable. Validate exact foreground/background pair for Light and Dark, including muted, disabled, badges, chart series.
- [ ] **VoiceOver/TalkBack:** every control has localized label, role, state and hint where needed; reading order follows layout; charts expose data table/point values; calendar dates expose full date/status/count.
- [ ] **Font scaling:** screen usable at 200% / largest supported Dynamic Type; no clipping, overlapping amount, hidden Save, truncated destructive effect, or inaccessible tab; content scrolls and actions reflow.
- [ ] **Touch:** iOS target >=44pt, Android >=48dp; destructive and primary controls separated; no swipe-only essential action.
- [ ] **Status:** Paid/Overdue/Due/Skipped/Synced/Pending/Conflict/Error communicated by icon + label + color/shape; legend text remains visible.
- [ ] **Keyboard:** software keyboard types match input; Return advances/submits appropriately; focus moves to first error; save is reachable and isn't covered by keyboard; Escape/back dismisses only when safe and prompts before losing dirty data.
- [ ] **Reduce motion:** respect OS Reduce Motion; avoid flashing/parallax; essential state changes announced without animation.
- [ ] **Thai/English:** verify wraps, fonts, date/currency formats and screen-reader pronunciation; no text in screenshot assets; no accidental Buddhist/Gregorian year ambiguity (specify year where necessary).
- [ ] **Safe areas:** notch, Dynamic Island, home indicator, Android edge-to-edge/status/navigation bars, landscape and keyboard inset verified; bottom tabs and sticky Save never overlap system controls.
- [ ] **Privacy:** no PAN/CVV fields; secrets and financial records never appear in accessibility labels beyond what is necessary, logs, or notification preview without user OS controls.

## 8. Acceptance criteria for engineering handoff

1. All 5 primary tabs and every P0 screen in Section 5 are native React Native/Expo screens with no WebView.
2. At `<768` and `>=768` widths, layouts follow this spec; tablet uses usable two-column/sidebar/table rather than a stretched phone page.
3. Fixture in `design.html` visibly distinguishes **normalized/projected THB 2,896 monthly and THB 34,752 annualized** from **THB 2,176 recorded actual paid** and **THB 720 remaining scheduled**.
4. Add/edit required fields are top-first, type-dependent fields are conditional, advanced fields collapse, and Save remains keyboard-accessible.
5. Record payment supports partial amount/currency/date/note; reversal/correction appends auditable events; due date alone never marks paid.
6. Calendar statuses and analytics charts have accessible text/table equivalents; missing FX/unknown amount are explicitly excluded, never zeroed.
7. Light/Dark/System, EN/TH, THB + Asia/Bangkok onboarding defaults, reminder context permission, offline queue, sync state matrix and conflict review are implemented.
8. P1/P2 controls and flows are absent: no AI inbox/receipt import, Gmail, shared workspace, budgets, bank integration, automatic cancellation/payment.
9. G5 checklist is verified with VoiceOver/TalkBack, 200% font scaling, contrast, reduced motion, safe-area and keyboard tests on real platform builds during release QA.

**Terms:** `normalized monthly` = recurring run-rate estimate normalized to a monthly amount; `annualized` = monthly run rate ×12, not next-year cash forecast; `actual paid` = net recorded transactions grouped by paid date; `remaining scheduled` = expected unpaid amount due in selected month; `occurrence` = one expected payment date; `pending sync` = locally saved change awaiting server acknowledgement.
