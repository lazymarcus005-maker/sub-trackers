# SubTrackers — Gate G5 UX/UI Implementation Review

**วันที่ตรวจ:** 2026-11-28  
**ผล:** **GATE G5 FAIL** — พบ High defects ที่ยังขัดกับข้อกำหนด P0, WCAG AA และ native tablet UX. ไม่ได้แก้ source code ตาม scope.

## 1. Scope and review method

ตรวจเทียบ source ที่ระบุใน `apps/mobile/app/**`, `apps/mobile/src/theme/**`, `src/i18n/**`, `src/components/**` กับ `docs/spec.md` Section 5 / Section 7 และ `docs/ux-ui-spec.md`. ตรวจเส้นทางเพิ่มเติมที่หน้าจอพึ่งพาเฉพาะเพื่อยืนยัน offline cache และ notification scheduling (`src/api/queries.ts`, `src/storage/sqlite.ts`, `src/notifications/scheduler.ts`). ใช้ source inspection และ contrast calculation; ไม่ได้แก้หรือทดสอบ source behavior บนอุปกรณ์.

**Findings summary:** Critical 0 · High 9 · Medium 6 · Low 0. แถวอ้างอิงด้านล่างเป็น path จาก repository root พร้อมเลขบรรทัดที่ตรวจพบ.

## 2. Critical / High findings — block G5

### H-01 — Dark-theme primary/danger buttons fail text contrast (High)

`Button` ใช้ foreground `#FFFFFF` ตายตัวกับ `colors.accent` และ `colors.danger` ที่เปลี่ยนเป็นสีสว่างใน Dark theme: [`apps/mobile/src/components/ui.tsx:82-100`](../../apps/mobile/src/components/ui.tsx#L82), [`apps/mobile/src/theme/theme.tsx:21-36`](../../apps/mobile/src/theme/theme.tsx#L21). คำนวณ contrast ได้ **2.41:1** สำหรับ white on dark accent `#55B7A5` และ **2.28:1** สำหรับ white on dark danger `#FF8A80`; ทั้งคู่ต่ำกว่า WCAG AA 4.5:1 สำหรับข้อความปุ่ม. Light accent/white ได้ 4.52:1; `accentText #0B6256` บน light background ได้ 6.74:1.

**Impact:** ปุ่มหลักและ destructive action อ่านไม่ชัดใน Dark theme; block G5. ให้เลือก foreground ที่ตัดกันพอหรือใช้ dark container สำหรับปุ่ม แล้ววัด contrast ของทุกสถานะซ้ำ.

### H-02 — Insights มีปุ่ม accessibility ที่ไม่ทำงาน (High)

ปุ่ม `View data table` ทั้งสองรายการใช้ `onPress={() => undefined}` และไม่ได้เปิดตาราง/alternate view: [`apps/mobile/src/components/dashboard.tsx:394-418`](../../apps/mobile/src/components/dashboard.tsx#L394). ข้อมูลที่เรนเดอร์เป็นข้อความต่อแถวไม่ใช่ตารางที่มี headers/controls.

**Impact:** เป็น dead control ใน P0 และไม่ทำหน้าที่ accessible data-table alternative ตาม FR-14/G5. ลบ control ถ้าไม่ต้องมี หรือทำให้เปิดตารางที่มี header และค่า series จริง; ระหว่างนี้ห้ามนับ checklist chart alternative ว่าผ่าน.

### H-03 — “Enable reminders” ขอ permission แต่ไม่เปิดใช้งานหรือกำหนดการเตือน (High)

หน้าการแจ้งเตือนเรียกเพียง `notificationPermission()` แล้วแสดงข้อความ; ไม่มีการบันทึก `remindersEnabled`/offsets หรือเรียก scheduler: [`apps/mobile/src/components/settings-page.tsx:233-261`](../../apps/mobile/src/components/settings-page.tsx#L233). ฟังก์ชัน `scheduleReminders()` มีอยู่ใน [`apps/mobile/src/notifications/scheduler.ts:18-67`](../../apps/mobile/src/notifications/scheduler.ts#L18) แต่ไม่มี call site ใน `apps/mobile/app` หรือ `src`. ไม่มี control ปรับค่า default 3 วันและวันครบกำหนด.

**Impact:** ปุ่มสื่อว่าการเตือนถูกเปิด แต่แค่ขอสิทธิ์ OS; FR-13 ไม่ครบและเป็นปุ่มที่ทำไม่ตรง label. การขอ permission ไม่อยู่ใน onboarding ซึ่งถูกต้อง แต่ flow ต้องให้ผู้ใช้ตั้ง reminder/offset ก่อน แล้ว schedule เมื่อได้รับสิทธิ์; denied state ต้องมีทางไป System Settings.

### H-04 — Add/Edit Recurring ยังไม่รองรับ required P0 fields และทางกรอกที่เชื่อถือได้ (High)

หน้า Add ใช้ free-text สำหรับ type, currency, cadence และ due date; type fields จะแสดงเมื่อข้อความตรงกับ string ภายในเท่านั้น. ไม่มีกลไกเลือก category/payment method และ date picker: [`apps/mobile/app/recurring/new.tsx:26-80`](../../apps/mobile/app/recurring/new.tsx#L26). Edit แสดงเพียง Name และ `Amount in minor units`, ไม่ใช่ localized major-unit amount, และไม่มี type/currency/cadence/category/payment/date fields: [`apps/mobile/app/recurring/[id]/edit.tsx:23-44`](../../apps/mobile/app/recurring/%5Bid%5D/edit.tsx#L23).

**Impact:** ผู้ใช้ทั่วไปต้องเดารูปแบบ enum/currency/date และแก้ข้อมูล recurring ได้ไม่ครบ; type-specific installment/annual contract อาจไม่ปรากฏหากพิมพ์ค่าคลาด; amount ที่เห็นใน Edit เป็น minor units (เช่นสตางค์) ขณะที่ Add รับ major units. ไม่ตรง FR-03..05 และเสี่ยงแก้ยอดผิด. ใช้ native pickers/selectors, โหลดค่า current form ให้ครบ, แสดงเงินเป็น major units และตรวจ type/cadence/amount ก่อน Save.

### H-05 — Recurring tablet ไม่ได้แสดง table ที่มี semantic columns และไม่มี sort control (High)

`width >= 768` แสดง heading ทั้งหมดเป็น `Text` ก้อนเดียว แล้วรายการแต่ละอันยังเป็น Card: [`apps/mobile/src/components/dashboard.tsx:191-255`](../../apps/mobile/src/components/dashboard.tsx#L191). ไม่มี sort control ทั้งบน phone หรือ tablet.

**Impact:** ไม่ผ่าน FR-06 และ native UX tablet/table-header requirement; column labels ไม่สัมพันธ์กับ cell values ใน accessibility tree และไม่สามารถ sort ตาม due date/name/normalized amount ได้. สร้าง native table/grid หรือแถวที่มี header-cell semantics และ sort selector ที่ทำงานจริง.

### H-06 — Home ขาดรายการ upcoming และมุมมอง 30 วัน (High)

Home แสดง `upcoming7Days` เป็นยอด/count card แต่ไม่แสดงรายการ due ที่กดเข้า Detail ได้ และไม่มี 30-day toggle/metric: [`apps/mobile/src/components/dashboard.tsx:42-96`](../../apps/mobile/src/components/dashboard.tsx#L42). FR-02 และ UX screen inventory กำหนด upcoming 7/30 days และ upcoming list.

**Impact:** ผู้ใช้เห็นจำนวนรวมแต่ไม่รู้ว่า obligation ใดถึงกำหนด; 30-day planning หายไป. เพิ่ม 7/30 selector พร้อมรายการ occurrence และ drilldown.

### H-07 — Insights แทนข้อมูลที่ไม่มีด้วยศูนย์ และแสดง raw minor units (High)

`missingFxItems` และ `excludedUnknownItems` ใช้ `?? 0`; category amount ก็ fallback เป็น `'0'`: [`apps/mobile/src/components/dashboard.tsx:397-403`](../../apps/mobile/src/components/dashboard.tsx#L397), [`apps/mobile/src/components/dashboard.tsx:430-435`](../../apps/mobile/src/components/dashboard.tsx#L430). ค่า actual/projected ใน chart rows แสดง `String(x.actualMinor)` / `String(x.projectedMinor)` โดยไม่ format เป็น currency/major units: [`apps/mobile/src/components/dashboard.tsx:408-418`](../../apps/mobile/src/components/dashboard.tsx#L408).

**Impact:** field ที่ไม่มี/ยังโหลดไม่เสร็จถูกนำเสนอเป็น “0 missing” และข้อมูลการเงินอาจแสดงหน่วยย่อย เช่น 72000 แทน ฿720; ผิดเงื่อนไข “missing ไม่ใช่ 0” และ Actual vs Projected อ่านเทียบไม่ได้. แยก missing/loading/known-zero และ format ด้วย reporting currency พร้อมระบุ FX as-of.

### H-08 — Error/offline/sync states ไม่ครอบคลุมหน้าจอ และ errors อาจปลอมเป็น empty state (High)

`OfflineBanner` แสดงใน Home เท่านั้น (`dashboard.tsx:45-46`); Recurring, Calendar, Insights, Payments และ Settings ไม่มี banner ที่มองเห็น. `OfflineBanner` รวม outbox `pending` กับ `error` เป็น count เดียว: [`apps/mobile/src/components/ui.tsx:175-216`](../../apps/mobile/src/components/ui.tsx#L175). Recurring แสดง empty CTA เมื่อ query ไม่ loading และ `items` ไม่มี โดยไม่เช็ก `q.error`: [`apps/mobile/src/components/dashboard.tsx:257-258`](../../apps/mobile/src/components/dashboard.tsx#L257); Insights และ Transactions ไม่แสดง loading/error/retry surface ที่ชัดเจน (`dashboard.tsx:388-437`, `payments/index.tsx:14-56`).

**Impact:** offline และ sync error ไม่บอกสถานะให้ผู้ใช้อย่างสม่ำเสมอ; การโหลดล้มเหลวอาจถูกเข้าใจว่าไม่มีข้อมูล. ทำ per-screen offline/pending/synced/conflict/error states และ actionable Retry; แยก error จาก pending. Cached overview/recurring hooks มี SQLite read (`src/api/queries.ts:6-52`), แต่ occurrences/insights ไม่ cache (`:54-67`), และ UI ไม่มี error fallback.

### H-09 — ภาษาไทยไม่ครอบคลุม workflows หลัก (High)

แม้ provider มี EN/TH dictionary เพียงชุด keys ที่จำกัด: [`apps/mobile/src/i18n/i18n.tsx:3-115`](../../apps/mobile/src/i18n/i18n.tsx#L3), หลายหน้าใช้ strings อังกฤษตรงใน JSX เช่น Sign in (`app/(auth)/sign-in.tsx:16-42`), Add/Edit (`app/recurring/new.tsx:26-80`), Detail (`app/recurring/[id]/index.tsx:14-71`), Payment (`app/payments/record.tsx:25-39`) และ Settings (`src/components/settings-page.tsx:37-287`).

**Impact:** ภาษาเริ่มต้นจาก registration เป็นไทย แต่ flow สำคัญยังเป็นอังกฤษ; ไม่ผ่าน EN/TH P0 UX. ย้าย visible strings/status/errors ไป localized dictionary รวม field labels, dialogs, filters, chart legend และ accessibility labels.

## 3. Medium findings — recommended before release

### M-01 — System theme ไม่อัปเดต status bar ให้ตาม system และ theme ไม่ persist

Root เลือก status bar style จาก `mode === 'dark'` เท่านั้น: [`apps/mobile/app/_layout.tsx:11-32`](../../apps/mobile/apps/mobile/app/_layout.tsx#L11). เมื่อ mode=`system` แต่ OS dark, status bar ยังใช้ `dark` content. `ThemeProvider` เริ่ม state เป็น `system` ทุก mount และไม่ hydrate preference: [`apps/mobile/src/theme/theme.tsx:39-52`](../../apps/mobile/src/theme/theme.tsx#L39). Preference ถูกส่ง API ตอนกด Save แต่ theme mode หลัง app restart ไม่โหลดกลับ (`settings-page.tsx:37-73`).

### M-02 — Preferences ยังเป็น text input และ onboarding มีเพียง preset สองชุด

Onboarding ให้เลือก `ไทย · THB · Asia/Bangkok` หรือ `English · USD · UTC` เท่านั้น (`app/(auth)/onboarding.tsx:11-55`); ไม่มี editable currency/timezone controls ตาม onboarding spec. Settings ใช้ text fields สำหรับ ISO currency และ timezone (`settings-page.tsx:52-57`) แทน validated ISO-4217/IANA selectors. Thai preset และการไม่ prompt notification ระหว่าง onboarding ถูกต้อง; แต่ค่าภาษาอังกฤษเป็น USD/UTC ที่ hard-code แม้ locale ของผู้ใช้จะระบุอย่างอื่น.

### M-03 — Destructive category/payment-method archive ไม่มี confirmation

Archive API ถูกเรียกตรงจากปุ่มโดยไม่มี dialog: [`apps/mobile/src/components/settings-page.tsx:121-132`](../../apps/mobile/src/components/settings-page.tsx#L121), [`:219-227`](../../apps/mobile/src/components/settings-page.tsx#L219). Detail lifecycle มี `Alert.alert` แต่ข้อความเดียวกันว่า “may change” สำหรับ pause/resume/cancel/archive และ resume ส่งวันนี้เป็น due date อัตโนมัติ: [`app/recurring/[id]/index.tsx:76-103`](../../apps/mobile/app/recurring/%5Bid%5D/index.tsx#L76). ควรระบุผลเฉพาะ action และให้ผู้ใช้เลือก effective/next due date.

### M-04 — Calendar status legend ไม่ผูกกับวัน/occurrence และ agenda ไม่เปิด Detail

Calendar แสดง status badges แยกจาก calendar grid โดยไม่มี markers/counts ต่อวัน (`dashboard.tsx:327-365`); agenda item เป็น `Text`, ไม่ใช่ pressable link (`:367-380`). Date button accessibility label เป็น ISO date อย่างเดียว ไม่มี status/count. ปุ่ม Today/เดือนเปลี่ยนได้ แต่ยังขาด status-to-date relationship และ open-detail action.

### M-05 — หลายหน้าขาด loading/error handling; มี skeleton แค่บน Home

`Skeleton` ถูกใช้เฉพาะ Overview (`dashboard.tsx:47-52`); Edit แสดง Retry card เมื่อไม่มี definition (`app/recurring/[id]/edit.tsx:15-22`), แต่ Detail/Insights/Transactions/Settings ไม่แยก loading, empty, error อย่างสม่ำเสมอ. Root คืน `null` ระหว่าง session restore (`app/_layout.tsx:24`, `app/index.tsx:5`) ทำให้เห็นหน้าว่าง. ทับซ้อนกับ H-08; ควรเพิ่ม skeleton เฉพาะ section ที่ไม่มี cache และ Retry สำหรับ query error.

### M-06 — บาง interactive text/link ไม่มี target/role หรือ keyboard semantics ชัด

`Stat` ใช้ `Text onPress` แต่ไม่มี `accessibilityRole="button"`/hint (`dashboard.tsx:20-28`); Auth navigation ใช้ `Link` เป็นข้อความธรรมดา (`sign-in.tsx:40-42`); Detail Edit เป็น `Link` ไม่มีขนาด touch ขั้นต่ำ (`recurring/[id]/index.tsx:46-48`). ปุ่ม/inputs shared component มี minHeight 48; avatar 44 (`ui.tsx:241-259,268-286`), ผ่านขั้นต่ำโดยโครงสร้าง แต่ยังควรวัด hitbox ของ Link/inline actions จริง.

## 4. Screen-by-screen P0 coverage audit

| Screen/route | Result | Evidence and observed gap |
|---|---|---|
| Auth — Sign in | Partial | มี email/password, submit/error, register/reset links. Visible copy หลายจุดเป็น English; Verify link ไม่มี email context. [`app/(auth)/sign-in.tsx:15-42`](../../apps/mobile/app/%28auth%29/sign-in.tsx#L15) |
| Auth — Register | Partial | Register ทำ API call และกำหนด `language: th`, `THB`, `Asia/Bangkok` (`:34-47`);ไม่มี confirm password/verified status UI; copy hard-coded English. [`app/(auth)/register.tsx:11-50`](../../apps/mobile/app/%28auth%29/register.tsx#L11) |
| Auth — Verify email | Partial | มี token entry, verify, resend; ไม่มี cooldown/change email และ English-only. [`app/(auth)/verify-email.tsx:9-43`](../../apps/mobile/app/%28auth%29/verify-email.tsx#L9) |
| Auth — Reset password | Partial | Request link + token/new password form; สอง flow แสดงพร้อมกันและ English-only; ไม่มี secure-link/error state ชัด. [`app/(auth)/reset-password.tsx:11-44`](../../apps/mobile/app/%28auth%29/reset-password.tsx#L11) |
| Auth — Onboarding | Partial / key check passes | ไม่มี notification permission prompt; Thai option บันทึก `THB` + `Asia/Bangkok`. มีเพียง preset Thai/English และไม่ให้แก้ timezone/currency ในขั้นนี้. [`app/(auth)/onboarding.tsx:11-55`](../../apps/mobile/app/%28auth%29/onboarding.tsx#L11) |
| Home tab | Partial | Hero แยก normalized monthly/annualized กับ actual/remaining ชัด, มี overdue, active count, quick add. ไม่มี upcoming item list หรือ 30-day view; Home มีปุ่ม Transactions เพิ่มแต่ไม่ใช่ P1. [`src/components/dashboard.tsx:31-109`](../../apps/mobile/src/components/dashboard.tsx#L31) |
| Recurring tab | Fail | Search/type/status/category/method filters และ card/list switch ทำงาน; sort หาย. Tablet ใช้ card + heading text ไม่ใช่ table/header-cell; add อยู่ใน header ไม่ซ้อน tab bar. [`src/components/dashboard.tsx:112-260`](../../apps/mobile/src/components/dashboard.tsx#L112) |
| Calendar tab | Partial | เดือนก่อน/ถัดไป/Today/selected day และ tablet two-column มี. Legend ไม่เชื่อมกับ calendar cells; agenda ไม่มี navigation to Detail. [`src/components/dashboard.tsx:274-386`](../../apps/mobile/src/components/dashboard.tsx#L274) |
| Insights tab | Fail | แสดง category + actual/projected rows + top projected expenses; raw minor units, missing counters default 0, payment-method totals absent, “View data table” 2 ปุ่ม no-op. [`src/components/dashboard.tsx:388-437`](../../apps/mobile/src/components/dashboard.tsx#L388) |
| More tab | Partial | Routes ครบ Categories, Payment methods, Notifications, Preferences, Export, Privacy/Account และ Transactions; labels mostly hard-coded. Sign out ล้าง reminder/local cache. [`app/(tabs)/more.tsx:9-48`](../../apps/mobile/app/%28tabs%29/more.tsx#L9) |
| Add recurring | Fail | Form/unknown toggle/advanced notes/offline enqueue อยู่; type/currency/cadence/date เป็น text fields, ไม่มี Category/Payment selector และ validation สำหรับ type/cadence. [`app/recurring/new.tsx:25-117`](../../apps/mobile/app/recurring/new.tsx#L25) |
| Recurring detail | Partial | Amount/cadence/next due/status/future schedule/history, payment, lifecycle actions มี. ยอดดิบเป็น minor units; cycle/status owner/method/notes incomplete; confirmation generic. [`app/recurring/[id]/index.tsx:13-103`](../../apps/mobile/app/recurring/%5Bid%5D/index.tsx#L13) |
| Edit recurring | Fail | Update ได้เฉพาะ name + amount in minor units; ยังไม่ครบ FR-03 edit. [`app/recurring/[id]/edit.tsx:23-44`](../../apps/mobile/app/recurring/%5Bid%5D/edit.tsx#L23) |
| Record payment | Partial | Actual amount/currency/date/note, unknown settle confirmation, idempotency/offline enqueue มี. ไม่มี expected occurrence context/partial balance preview; ไม่มี KeyboardAvoidingView บน route นี้. [`app/payments/record.tsx:24-73`](../../apps/mobile/app/payments/record.tsx#L24) |
| Transactions | Partial | List + correction/reversal audit flow มี; ไม่มี search/filter/date range, responsive table semantics, loading/error/empty/retry. [`app/payments/index.tsx:14-90`](../../apps/mobile/app/payments/index.tsx#L14) |
| Settings — Categories | Partial | Add/rename/archive, built-in/archive labels มี; archive ไม่มี confirmation และ query errors/empty state ไม่ชัด. [`src/components/settings-page.tsx:76-136`](../../apps/mobile/src/components/settings-page.tsx#L76) |
| Settings — Payment methods | Partial | Nickname/type/last4 only (ไม่มี PAN/CVV field); add/edit/archive มี. Archive ไม่มี confirmation; API failures บางปุ่มไม่ catch. [`src/components/settings-page.tsx:137-232`](../../apps/mobile/src/components/settings-page.tsx#L137) |
| Settings — Notifications | Fail | ไม่ถาม permission ใน onboardingและขอเมื่อกด enable; แต่ไม่ได้ persist/schedule/เลือก offset และ denied ไม่มี Open Settings action. [`src/components/settings-page.tsx:233-262`](../../apps/mobile/src/components/settings-page.tsx#L233) |
| Settings — Preferences | Partial | Light/Dark/System, EN/TH, reporting currency, timezone controls มี; theme/language/currency/timezone persistence/hydration/validation ยังไม่ครบและ strings English-only. [`src/components/settings-page.tsx:37-74`](../../apps/mobile/src/components/settings-page.tsx#L37) |
| Settings — Export | Partial | JSON/CSV endpoint + Share sheet ถูกเรียก; ไม่ตรวจ pending offline writes หรือแจ้งรายการที่ยังไม่ sync ก่อน export. [`src/components/settings-page.tsx:264-306`](../../apps/mobile/src/components/settings-page.tsx#L264) |
| Settings — Privacy/account | Partial | Password + typed `DELETE`, sign out, cancel reminders และ wipe local cache มี; ไม่มี native confirmation dialog แยกและข้อความ/API error English-only. [`src/components/settings-page.tsx:278-326`](../../apps/mobile/src/components/settings-page.tsx#L278) |

## 5. Native UX, states and accessibility checklist

| Check | Result | Evidence |
|---|---|---|
| Zero WebView in `apps/mobile` | **Pass (source scan)** | Search source returned no `<WebView>` / WebView imports. All reviewed screens use React Native/Expo. |
| Light tokens | **Pass** | `theme.tsx:4-20` matches source tokens including `accentText #0B6256`, background, surface, text, muted, border, danger. |
| Dark/System theme | **Partial** | Dark palette exists (`theme.tsx:21-37`); primary/danger button contrast fails H-01; system status bar bug M-01; theme does not hydrate persisted preference. |
| WCAG AA contrast | **Fail** | Dark primary/danger button ratios 2.41:1 / 2.28:1 (H-01); no full automated contrast matrix was run. |
| Touch target >=44pt / 48dp | **Partial pass** | Shared buttons and fields are minHeight 48, avatar 44 (`ui.tsx:241-286`). Inline Text/Links and real platform hitboxes not fully proven (M-06). |
| Dynamic Type / 200% font scale | **Source pass; device behavior unverified** | No `allowFontScaling={false}` occurrence in app source; RN Text defaults remain scalable. No 200% device run. |
| Tablet >=768 | **Partial / Fail for Recurring table** | Tabs switch to left rail at width >=768 (`app/(tabs)/_layout.tsx:14-33`); Calendar has 2-column layout (`dashboard.tsx:299`). Recurring has text-only heading + cards, not accessible table (H-05); Insights/Settings/Payments mostly stack. |
| Status icon + text + color | **Partial pass** | Badge renders glyph + label + tone (`ui.tsx:137-159`, `229-239`); Calendar status legend is not bound to occurrences/day (M-04). |
| Actual vs Projected distinction | **Partial** | Home labels normalized/annualized/actual/remaining (`dashboard.tsx:53-76`); Insights titles actual/projected but raw minor unit display (H-07). |
| Missing FX / unknown amount never zero | **Fail** | Insights uses `?? 0` for missing FX and unknown counts, category values `?? '0'` (H-07). |
| Loading skeleton / cached reads | **Partial** | Home shows skeleton while Overview query loads; Overview/Recurring have SQLite hydration. Other queries lack explicit cached hydration/loading surfaces; Root shows blank during auth restore (M-05). |
| Empty CTA | **Partial pass** | Recurring empty CTA exists; on query error it can misrepresent failure as empty (H-08). |
| Offline banner | **Fail** | Banner mounted in Home only; pending/error collapsed together. Other tabs/secondary forms do not show offline state (H-08). |
| Pending / Synced / Conflict / Error | **Partial / Fail** | Global conflict watcher/modal exists; Home banner sees pending and conflict counts but no separate sync error. Errors often lack retry and status labels outside Home (H-08). |
| Notification permission denied | **Partial** | Denial message is set when permission denied (`settings-page.tsx:243-248`); no deep link to OS settings and reminder isn't actually scheduled (H-03). |
| Destructive confirmations | **Partial** | Detail lifecycle and payment reversal use native Alert; category/payment archive are direct calls without confirmation (M-03). Account deletion requires password + `DELETE` string. |
| VoiceOver/TalkBack labels/roles | **Partial / Fail for chart alternate** | Shared Button/Field have role/label; chart “View data table” no-op (H-02); several links/Stat Text are not exposed as clearly named buttons (M-06). No VoiceOver/TalkBack device test. |
| Reduced motion | **Unverified** | No device-level reduced-motion check performed; native modal uses animation. |
| Keyboard avoidance | **Partial** | `KeyboardAvoidingView` exists on Sign in and Add only; Record Payment has no KAV/sticky save and other auth routes not wrapped (M-05 + screen notes). |
| No P1/P2 fake features | **Partial / Fail** | No AI Inbox/Gmail/budget/bank/shared-workspace controls found. The two P0 `View data table` actions are explicit no-op buttons (H-02), so “zero fake buttons” is not satisfied. |

## 6. Medium / Low findings

**Medium:** M-01 system appearance/status bar + preference persistence; M-02 onboarding and currency/timezone selector limitations; M-03 missing archive confirmation and vague lifecycle confirmation; M-04 calendar statuses/agenda navigation; M-05 inconsistent loaders/retry and keyboard handling; M-06 inline text/link accessibility/touch semantics.

**Low:** none recorded.

## 7. Verdict and verification limits

### **GATE G5 FAIL**

Gate cannot pass until H-01 through H-09 are resolved and reviewed again. Highest-risk blockers are the failing Dark-theme button contrast, no-op Insights controls, reminder enable button that does not schedule, incomplete Add/Edit P0 forms, absent recurring tablet table, missing Home upcoming range/list, zero substitution for missing financial data, incomplete offline/error status handling, and untranslated Thai workflows.

**Not verified on hardware:** `docs/execution/blockers.md` records no full Xcode/iOS device and no Android SDK/physical device. Accordingly, this review does not claim native iOS/Android binary build, safe-area/keyboard behavior, VoiceOver/TalkBack, 200% Dynamic Type, reduced-motion or physical hitbox validation. Expo bundle export and project tests were not rerun for this review; the verdict is from source-level implementation inspection plus contrast calculations.

**Files changed:** only `docs/testing/ux-review.md` (new report). No source under `apps/` or `packages/` was modified; no commit/push was run.
