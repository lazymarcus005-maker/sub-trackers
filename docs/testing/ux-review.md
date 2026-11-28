# SubTrackers — Gate G5 UX/UI Implementation Review

**วันที่ตรวจ:** 2026-11-28  
**ผลปัจจุบัน:** **GATE G5 PASS — Round 3 Final Sign-Off**. ตรวจ source ยืนยัน H-05, H-08 และ H-09 ปิดครบ; High/Critical ค้าง 0.
**สถานะรอบแรก:** พบ High 9 / Medium 6; Sections 2–6 เป็น snapshot ก่อน SUB-009 ส่วนผลปัจจุบันให้ยึด Round 2 และ Round 3 ด้านบน/ด้านล่าง.

## 1. Scope and review method

ตรวจเทียบ source ที่ระบุใน `apps/mobile/app/**`, `apps/mobile/src/theme/**`, `src/i18n/**`, `src/components/**` กับ `docs/spec.md` Section 5 / Section 7 และ `docs/ux-ui-spec.md`. ตรวจเส้นทางเพิ่มเติมที่หน้าจอพึ่งพาเฉพาะเพื่อยืนยัน offline cache และ notification scheduling (`src/api/queries.ts`, `src/storage/sqlite.ts`, `src/notifications/scheduler.ts`). ใช้ source inspection และ contrast calculation; ไม่ได้แก้หรือทดสอบ source behavior บนอุปกรณ์.

**ผล Round 2 (ประวัติ):** Critical 0 · High ค้าง 3 · Medium ค้าง 2 (M-02/M-05; ไม่ใช่ gate blockers) · Low 0. Round 3 ปิด High ทั้งสามข้อที่เหลือ. แถวอ้างอิงด้านล่างเป็น path จาก repository root พร้อมเลขบรรทัดที่ตรวจพบ.

## Round 2 Re-Verification — SUB-010

ตรวจ source หลัง SUB-009 ที่ workspace ปัจจุบันโดยตรง ไม่ได้อาศัยผลทดสอบที่ Software Engineer รายงานแทน. สถานะ **PASS** หมายถึงปิด finding รอบแรกได้จาก implementation; **OPEN** หมายถึงยังไม่ผ่านเกณฑ์เดิม.

| Finding | สถานะ | หลักฐานจาก source รอบสอง |
|---|---|---|
| H-01 Dark button contrast | **PASS** | `Button` ใช้ `buttonPrimaryText` และ `buttonDangerFill/buttonDangerText` ตาม variant (`apps/mobile/src/components/ui.tsx:121-149`). Dark tokens ใช้ `#0B1F1B` บน `#55B7A5` และ `#FF8A80` บน `#2B0806` (`apps/mobile/src/theme/theme.tsx:32-50`); คำนวณได้ **7.10:1** และ **8.07:1** ตามลำดับ (ผ่าน 4.5:1). |
| H-02 Insights tables, payment totals, no-op | **PASS** | ปุ่มแสดง/ซ่อนเปิดตาราง Category/Amount/Share และ Month/Actual/Projected ที่มี roles `table/row/columnheader/cell`; payment method totals ใช้ข้อมูลและ format เงิน (`apps/mobile/src/components/dashboard.tsx:588-673`). ไม่พบ `onPress={() => undefined}` ใน Insights. |
| H-03 Reminder preferences and scheduling | **PASS** | hydrate `remindersEnabled/defaultOffsetsDays` จาก workspace preferences; offsets 7/3/1/0 บันทึกผ่าน API; enable ตรวจ permission, persist, โหลด occurrences และเรียก `scheduleReminders()`; disable persist แล้วเรียก `cancelAllReminders()`; denied state เรียก `Linking.openSettings()` (`apps/mobile/src/components/settings-page.tsx:40-58,300-350,398-455`). |
| H-04 Add/Edit recurring P0 fields | **PASS** | ทั้ง add/edit ใช้ shared `RecurringForm`; มี 7 type, currency options, cadence/custom interval, category/method selectors, type-specific installment/end-date fields และ valid-date check; amount โหลด/แสดง major units แล้ว `parseMajorAmount` ก่อนส่ง และ PATCH ส่ง version (`apps/mobile/src/components/recurring-form.tsx:13-37,47-80,82-229,241-279`). |
| H-05 Recurring sort + tablet semantic table | **OPEN — High** | Sort `Next due/Name/Normalized amount` ทำงานและมี control ทั้ง viewport (`apps/mobile/src/components/dashboard.tsx:228-319`). แต่ tablet header ใช้เพียง `accessibilityRole="header"`, ไม่มีกลุ่ม `table`, `row`, `columnheader`/`cell` สำหรับ Recurring; row เป็น Card และ nested text (`apps/mobile/src/components/dashboard.tsx:281-289,320-357`). ยังไม่ตรงกับ semantic table ที่ gate กำหนด. |
| H-06 Home 7/30d upcoming | **PASS** | เลือก 7/30 วันได้, query occurrence ช่วง 30 วันแล้ว filter ตามตัวเลือก, แสดงปุ่มรายการที่นำทางไป `/recurring/[id]` (`apps/mobile/src/components/dashboard.tsx:39-53,119-155`). |
| H-07 Missing finance data, formatting, FX as-of | **PASS** | Insights แสดง unknown แทนค่าขาด, format เงินผ่าน `formatMinorMoney`, มี FX as-of/source (`apps/mobile/src/components/dashboard.tsx:558-565,674-689`); Detail ก็ format ยอดและแสดง unknown/as-of/source (`apps/mobile/app/recurring/[id]/index.tsx:45-46,112-116`). ไม่พบ fallback เป็นศูนย์สำหรับค่า missing FX/unknown/category. |
| H-08 Offline, sync, error/empty, cache | **OPEN — High** | Banner แยก pending/error/conflict และ Retry (`apps/mobile/src/components/ui.tsx:222-289`); error states/Retry แยกจาก empty ใน Recurring/Calendar/Insights/Transactions/Detail; occurrences และ insights มี SQLite cache (`apps/mobile/src/api/queries.ts:36-85`). อย่างไรก็ตาม banner mount เฉพาะ `(tabs)/_layout.tsx:25`; route รองอย่าง `recurring/new`, detail/edit, `payments/*`, `settings/*` เป็น sibling screens ใน root Stack (`apps/mobile/app/_layout.tsx:32-55`) จึงไม่มี banner ระดับแอปเมื่อเปิดหน้าเหล่านั้น. ข้อกำหนด global ยังไม่ผ่าน. |
| H-09 EN/TH P0 localization | **OPEN — High** | Dictionary มีคำแปลเพิ่มและ UI labels ใช้ wrapper แปลในหลายหน้า; อย่างไรก็ตาม filter category/method ยังส่ง placeholder/accessibility label ภาษาอังกฤษตรง ๆ (`apps/mobile/src/components/dashboard.tsx:213-225`). Verify/reset password แสดง success/error messages ตรงโดยไม่ผ่าน `t()` (`apps/mobile/app/(auth)/verify-email.tsx:9,29-42`; `reset-password.tsx:27-42`); reversal alert ก็ hardcode ภาษาอังกฤษ (`apps/mobile/app/payments/index.tsx:73-78`). Workflow ภาษาไทยจึงยังปะปนภาษาอังกฤษ. |
| M-01 System theme/status bar/persistence | **PASS** | Theme mode hydrate/save ใน SQLite และ resolve ตาม OS; StatusBar ใช้ `resolvedScheme` จึงถูกต้องทั้ง explicit/system (`apps/mobile/src/theme/theme.tsx:56-78`; `apps/mobile/app/_layout.tsx:31`). ภาษา hydrate/save ด้วย local preference (`src/i18n/i18n.tsx:555-575`). |
| M-03 Destructive confirmations/action impact | **PASS** | Archive category และ payment method ใช้ `Alert.alert` พร้อมผลกระทบเฉพาะรายการ (`apps/mobile/src/components/settings-page.tsx:162-183,272-294`); Detail แยกข้อความ Pause/Resume/Cancel/Archive (`apps/mobile/app/recurring/[id]/index.tsx:130-155`). |
| M-04 Calendar status and agenda navigation | **PASS** | วันมีจำนวน occurrence และ status counts ใน accessible label; Agenda entries เป็นปุ่มเปิด Detail (`apps/mobile/src/components/dashboard.tsx:500-540`). |
| M-06 Interactive text/link semantics | **PASS** | Stat action มี button role และ minHeight 44 (`apps/mobile/src/components/dashboard.tsx:10-29`); Register sign-in navigation เป็น Pressable `link` มี label + 44pt height (`apps/mobile/app/(auth)/register.tsx:29-36`). |

### Round 2 blockers — closed in Round 3

- **H-05:** เพิ่ม native-accessible table/grid semantics ให้ column headers และ data cells บน Tablet; header และแต่ละ row ต้องสอดคล้องกัน.
- **H-08:** ย้าย OfflineBanner ไปยัง authenticated app shell ที่ครอบคลุม tab และ secondary stack routes (หรือทำให้ banner อยู่ถาวรที่ root) และคง pending/error/conflict แยก.
- **H-09:** localize filter placeholders/labels, verify/reset success + error feedback และ transaction reversal dialog ทุกข้อความที่ผู้ใช้เห็น.

ข้อที่เหลือ Medium จากรอบแรก: M-02 (onboarding มี currency/timezone preset จำกัด) และ M-05 (loading/error/keyboard behavior ยังไม่สม่ำเสมอบางหน้า); M-01, M-03, M-04, M-06 ผ่านการตรวจรอบสอง. ทั้งหมดไม่ใช่ Gate G5 blocking finding.

## Round 3 Final Sign-Off — SUB-013

ตรวจ source ปัจจุบันของ `apps/mobile` เฉพาะ H-05/H-08/H-09 ที่ค้างจาก Round 2. ผลด้านล่างเป็นการตรวจ implementation จริง; ไม่ได้นับผล test report แทน source review.

| Finding | สถานะ | การยืนยันจาก source |
|---|---|---|
| H-05 Recurring Tablet semantic table | **CLOSED** | เมื่อ `width >= 768` Recurring render `accessibilityRole="table"` พร้อม label ตาราง, header เป็น `row` ที่มี label, และแต่ละหัวใช้ `columnheader`; data records เป็น `row` พร้อม label และทุก cell ใช้ `cell` พร้อมชื่อคอลัมน์ที่สอดคล้องกับค่า. คอลัมน์ทั้งเจ็ด Name/Type/Amount/Cadence/Next due/Status/Action มีลำดับเดียวกันทั้ง header และ values (`apps/mobile/src/components/dashboard.tsx:313-375`). Phone ยังคง list/card branch. |
| H-08 OfflineBanner coverage | **CLOSED** | `RootStack` วาง `AuthenticatedShell` ครอบ `<Stack>` หลัง auth guard (`apps/mobile/app/_layout.tsx:25-63`). `AuthenticatedShell` แสดง banner เมื่อ authenticated และวาง children stack ต่อด้านล่าง (`apps/mobile/src/components/authenticated-shell.tsx:6-17`); Home/Recurring/Calendar/Insights/More และ secondary screens ทั้งหมดเป็น Stack children จึงอยู่ใน shell เดียว. Tab layout ไม่ mount banner ซ้ำ. |
| H-09 EN/TH localization of Round 2 gaps | **CLOSED** | Dashboard filters ใช้ `t(...)` สำหรับ category/method labels และ placeholders (`apps/mobile/src/components/dashboard.tsx:239-255`). Verify-email เรียก `t(...)` กับ initial/success/error copy (`apps/mobile/app/(auth)/verify-email.tsx:7-45`); reset-password ทำเช่นเดียวกันกับ request/reset success/error (`apps/mobile/app/(auth)/reset-password.tsx:6-48`); transaction reversal alert ใช้ `t(...)` กับ title/body/buttons/reason (`apps/mobile/app/payments/index.tsx:75-86`). Keys ที่เกี่ยวข้องมีค่าแปลทั้ง `enExtra` และ `thExtra` (`apps/mobile/src/i18n/i18n.tsx:483-506,571-592`). |

**ผล:** H-05/H-08/H-09 ปิดครบ; High/Critical ค้าง 0. Medium M-02/M-05 เป็นข้อเสนอแนะที่ไม่บล็อก Gate G5.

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

Root เลือก status bar style จาก `mode === 'dark'` เท่านั้น: [`apps/mobile/app/_layout.tsx:11-32`](../../apps/mobile/app/_layout.tsx#L11). เมื่อ mode=`system` แต่ OS dark, status bar ยังใช้ `dark` content. `ThemeProvider` เริ่ม state เป็น `system` ทุก mount และไม่ hydrate preference: [`apps/mobile/src/theme/theme.tsx:39-52`](../../apps/mobile/src/theme/theme.tsx#L39). Preference ถูกส่ง API ตอนกด Save แต่ theme mode หลัง app restart ไม่โหลดกลับ (`settings-page.tsx:37-73`).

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

## 7. Current verdict and verification limits

### **GATE G5 PASS — Round 3 Final Sign-Off**

Round 2 confirmed H-01–H-04 and H-06–H-07 closed; Round 3 source review now confirms H-05, H-08 and H-09 closed. **No Critical or High G5 finding remains.** M-01, M-03, M-04 and M-06 are also closed; M-02 and M-05 remain non-blocking Medium recommendations.

**Hardware limits:** `docs/execution/blockers.md` records BLK-001/BLK-002: no full Xcode/iOS device and no Android SDK/physical device. This sign-off does not claim native iOS/Android binary build, safe-area/keyboard behavior, VoiceOver/TalkBack, 200% Dynamic Type, reduced-motion or physical hitbox validation. Round 3 used source inspection only; tests and Expo export were not rerun during this review.

**Scope:** only `docs/testing/ux-review.md` was edited in this review. No source under `apps/` or `packages/` was modified; no commit/push was run.
