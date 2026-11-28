# SubTrackers — Technology & Compatibility Research

**งาน:** SUB-001  
**ตรวจเมื่อ:** 28 พ.ย. 2026  
**ฐานอ้างอิง:** Product Spec v1.0; ยึดเฉพาะ P0 ใน implementation  
**สภาพเครื่อง:** macOS, Node 26.8.1, npm 11.19.0, Docker Compose 5.4.0; ไม่มี Xcode เต็มรูปแบบหรือ Android SDK

## ข้อเสนอสำหรับล็อกใน Architecture

1. Mobile app: Expo SDK 58 stable, React Native 0.88.1, React 19.3, Expo Router 58, TypeScript strict; install native Expo libraries ด้วย `npx expo install` และ commit `package-lock.json`.
2. Monorepo: npm workspaces `apps/mobile`, `apps/api`, `packages/domain`; packages ใน `packages/domain` ต้องเป็น TypeScript/JavaScript ที่ไม่ import native modules, Node-only modules หรือ UI.
3. Backend: Node 26 + Fastify 5 + `fastify-type-provider-zod` + `@fastify/swagger` OpenAPI 3.1 + `pg` + SQL migrations (`node-pg-migrate`). PostgreSQL จริงใน Docker สำหรับ integration tests.
4. Dates: ใช้ `@js-temporal/polyfill` ใน shared domain สำหรับ `PlainDate` และ IANA timezone-aware reminders; due date เป็น ISO `YYYY-MM-DD`, ไม่ใช่ UTC timestamp.
5. Money: minor units เป็น integer/BigInt ภายในและ decimal string บน JSON; FX ใช้อัตราที่เก็บเป็น decimal string และปัด half-even.
6. Offline-first: `expo-sqlite` เป็น read cache + outbox ที่ durable; `expo-secure-store` เก็บ refresh token; payment mutations append-only + idempotent; definition edits ใช้ version conflict.
7. Verification บนเครื่องนี้คือ typecheck, Jest/RNTL และ `npx expo export --platform ios --platform android`. สิ่งเหล่านี้ตรวจ JS/asset bundles ได้ แต่ **ไม่เท่ากับ** compile native iOS/Android หรือ device QA; ต้องทำ EAS/CI cloud native builds และ physical-device smoke test ก่อน release.

## 1. Stable mobile stack และ Node 26 compatibility

Expo SDK 58 เป็น stable release ล่าสุดที่พบใน official SDK timeline (15 ต.ค. 2026). Expo กำหนด React Native 0.88 และ React 19.3.0 พร้อม Node ขั้นต่ำ 22.13.x; `expo@58.1.0` ระบุ engine รองรับ `^26.0.0`, จึงครอบคลุม Node 26.8.1. หลีกเลี่ยง canary/beta และไม่ยก React Native ออกจากรุ่นที่ Expo SDK ระบุ. ([Expo SDK timeline](https://expo.dev/sdk), [SDK 58 compatibility table](https://docs.expo.dev/versions/v58.0.0/), [SDK 58 release](https://expo.dev/changelog/sdk-58))

### รุ่นที่แนะนำ ณ วันที่ตรวจ

| Dependency | รุ่นที่แนะนำ | ข้อสังเกต |
|---|---:|---|
| `expo` | `58.1.0` | stable; Node engine รองรับ Node 26 |
| `react-native` | `0.88.1` | SDK 58 target คือ `0.88`; ใช้ patch ที่ Expo doctor ยอมรับ |
| `react` | `19.3.0` | รุ่นที่ SDK 58 pin ไว้ |
| `expo-router` | `~58.0.33` | รุ่นใน SDK 58 docs; deep links ใช้ route file ตาม entity ID |
| `expo-sqlite` | `~58.0.18` | version ใน SDK 58 docs; persisted SQLite บนอุปกรณ์ |
| `expo-secure-store` | `~58.0.3` | token/key-value storage ที่ผูกกับ iOS Keychain / Android Keystore |
| `expo-notifications` | `~58.1.10` | local schedule ใช้ได้; push เป็นอีก capability ที่ต้องตั้งค่า native credentials |
| `@tanstack/react-query` | `5.108.4` | server-state cache/retry; ไม่ใช้แทน durable outbox |
| `react-hook-form` | `7.92.0` | form state |
| `@hookform/resolvers` | `7.0.9` | รองรับ RHF 7 และ Zod 3/4; ใช้ resolver กับ schema เดียว |
| `zod` | `4.6.7` | validation ที่แชร์กับ API/domain ได้ |
| `@react-native-community/netinfo` | `12.0.1` | native connectivity signal; ใช้เป็น hint เท่านั้น เพราะ network reachability อาจต่างจาก `isConnected` |
| `@expo/vector-icons` | `15.1.1` | ตัวเลือกไอคอนที่แนะนำ; peer ต้องมี `expo-font` รุ่น SDK-compatible |
| `jest` | `30.5.2` | Jest 30 engine รองรับ Node `>=24` |
| `jest-expo` | `58.0.16` | Expo SDK 58 ต้องใช้ Jest 30 |
| `@testing-library/react-native` | `14.1.0` | Expo Router testing utilities SDK 58 ต้องการ RNTL 14+ |
| `@js-temporal/polyfill` | `0.5.1` | pure JS polyfill, ไม่มี native build; ใช้ให้ domain behavior เหมือนกันระหว่าง Node/Hermes |

ตัวเลข community package คือ stable version ที่ registry แสดงในวันที่ตรวจ ไม่ใช่การรับประกัน API compatibility ตลอดไป; ลง Expo-native modules ด้วย `npx expo install ...`, ตามด้วย `npx expo install --fix`, `npx expo-doctor`, ตรวจ peer ranges และเก็บ lockfile. **อย่า pin React/RN/Expo packages แยกจาก compatibility matrix ของ SDK.** Expo docs ระบุ recommended versions แยกตาม SDK; เช่น SQLite `~58.0.18`, SecureStore `~58.0.3`, Notifications `~58.1.10`, Router `~58.0.33`. ([SDK 58 SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/), [Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/), [Router](https://docs.expo.dev/versions/v58.0.0/sdk/router/)) Registry snapshots / engine and peer metadata: [Expo 58.1.0](https://www.npmjs.com/package/expo/v/58.1.0), [React Native 0.88.1](https://www.npmjs.com/package/react-native/v/0.88.1), [Fastify 5.12.8](https://www.npmjs.com/package/fastify/v/5.12.8), [fastify-type-provider-zod 7.0.0](https://www.npmjs.com/package/fastify-type-provider-zod/v/7.0.0), [Jest 30](https://www.npmjs.com/package/jest/v/30.5.2), [RNTL 14.1.0](https://www.npmjs.com/package/@testing-library/react-native/v/14.1.0).

### npm workspaces และ Metro

- SDK 58/Expo Metro ตรวจ npm workspaces และ configure monorepo resolution อัตโนมัติ (SDK 52+). ให้ `metro.config.js` absent ถ้าไม่ต้อง customize; ถ้าจำเป็น ให้เริ่มจาก `getDefaultConfig(__dirname)` จาก `expo/metro-config`.
- **อย่าเพิ่ม** `watchFolders`, `resolver.nodeModulesPaths`, `extraNodeModules`, `disableHierarchicalLookup` แบบ manual โดยไม่พิสูจน์ว่าจำเป็น; ค่าซ้ำ/ผิด root มักทำให้ Expo load React Native/React สองชุด, stale symlink, duplicate module state หรือ bundle import fail. Metro automatic mode handles npm workspaces. ([Expo monorepo guide](https://docs.expo.dev/guides/monorepos/))
- `unstable_enablePackageExports` เปิดโดยปริยายตั้งแต่ Metro 0.82 (React Native 0.79); รักษาค่า default ใน SDK 58. ถ้าเจอแพ็กเกจ resolve ไป Node/ESM entry ที่ใช้บน native ไม่ได้ ให้แก้หรือ pin แพ็กเกจ/patch `exports` ก่อน; ปิด exports เป็น workaround เฉพาะจุดและบันทึกเหตุผล เพราะ package exports เลือก entry ตาม platform/condition. ([Metro package exports](https://metrobundler.dev/docs/package-exports/), [Expo Metro config](https://docs.expo.dev/versions/latest/config/metro/))
- `packages/domain` ต้องไม่ import `fs`, `pg`, `node:crypto` ที่ runtime ฝั่ง mobile ไม่มี, React Native UI หรือ package ที่มี native dependency. ใช้ pure types/functions และแยก adapter interfaces.

### Jest/RNTL และข้อจำกัด native build

- Expo แนะนำ `jest-expo` preset และ RNTL; SDK 58 ต้อง Jest 30 และ Router testing utilities ต้อง RNTL 14+. **ไม่ใช้ `react-test-renderer`**; ถูก deprecated และไม่รองรับ React 19 ตาม Expo guide. ([Expo Jest guide](https://docs.expo.dev/develop/unit-testing/), [Expo Router testing](https://docs.expo.dev/router/reference/testing/))
- Jest/RNTL รันใน Node จึงไม่ต้อง Xcode/Android SDK; native APIs ให้ mock via module boundaries. ทดสอบ UI interactions/state และ shared domain logic ได้ แต่ mock ไม่พิสูจน์ notification presentation, SecureStore/Keystore, SQLite native bridge, linking หรือ OS permission behavior จริง.
- `npx expo export --platform ios --platform android` รัน Metro สำหรับสอง native platforms และตรวจ resolution/transforms/assets. มัน **ไม่ compile** `.ipa`, `.apk`/`.aab`, pods, Gradle, config plugins หรือ native modules. เครื่องนี้ไม่มี Xcode 26.4+ และ Android SDK ตาม requirements ของ SDK 58; เก็บข้อจำกัดไว้ใน verification report และให้ EAS Build/CI ที่มี native toolchain สร้าง binaries ก่อน release. ([SDK 58 platform requirements](https://docs.expo.dev/versions/v58.0.0/), [Expo CLI bundler](https://docs.expo.dev/guides/customizing-metro/))
- Expo Notifications local scheduling ใช้ Expo Go ได้; remote push บนอุปกรณ์ต้อง dev/production build และ credentials, ดังนั้นอย่าผูก P0 local reminder success กับ push service. ([Expo Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/))

## 2. Backend: Node 26 + Fastify + PostgreSQL

### Stack ที่แนะนำ

| Package | รุ่นที่ตรวจ | บทบาท / compatibility |
|---|---:|---|
| `fastify` | `5.12.8` | async REST server, plugins, request lifecycle; Fastify 5 ต้อง Node 20+ |
| `fastify-type-provider-zod` | `7.0.0` | Type inference + Zod request/response validation; peer range รองรับ Fastify 5.5+, Zod 4.1.5+ |
| `@fastify/swagger` | `9.9.5` | compatible กับ Fastify 5; set `openapi.openapi: "3.1.0"` |
| `pg` | `8.23.1` | node-postgres pure JS driver (ไม่ต้อง native addon); parameterized SQL + connection pool |
| `node-pg-migrate` | `9.0.0` | versioned SQL/JS migrations |
| `zod` | `4.6.7` | schema validation; use same stable version at API/domain boundary |
| `jose` | `6.2.18` | JWT sign/verify using Node crypto/WebCrypto, no native build |

Fastify เป็น fit ที่เบาพอสำหรับ REST monolith และ plugin boundary ชัด; NestJS มี DI/decorator module overhead เกินจำเป็นสำหรับ API เดียว, Hono/Express ใช้ได้แต่ต้องต่อ OpenAPI/validation plugins เอง. OpenAPI 3.1 ทำได้ด้วย `@fastify/swagger`; Zod provider รองรับ output ใน OpenAPI 3.1 (`draft-2020-12`). แยก Zod runtime parsing ออกจาก serialization/schema transforms; เลี่ยง `.transform()` ใน route schema ที่ส่งให้ OpenAPI generator และ snapshot/validate exported spec ใน CI. ([Fastify type providers](https://fastify.dev/docs/latest/Reference/Type-Providers/), [fastify-type-provider-zod](https://github.com/turkerdev/fastify-type-provider-zod), [@fastify/swagger](https://github.com/fastify/fastify-swagger), [Fastify v5 Node requirement](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/))

ใช้ REST version prefix `/v1`, route schemas ระบุ params/query/body/response + error envelope. Shared OpenAPI contract เป็น build artifact ที่ generate แล้วตรวจ; ไม่ให้ API route เป็น owner ของ domain math. Query `pg` ด้วย `$1` placeholders เสมอ. ใช้ pool สำหรับ query เดี่ยว; transaction ต้อง checkout `client` ตัวเดียวตั้งแต่ `BEGIN` ถึง `COMMIT/ROLLBACK`, release ใน `finally`. ([node-postgres queries](https://node-postgres.com/features/queries), [transactions](https://node-postgres.com/features/transactions), [pooling](https://node-postgres.com/features/pooling))

### Auth, idempotency, locking, tenancy

- **Password:** built-in async `node:crypto.scrypt`, unique CSPRNG salt ≥16 bytes, versioned encoding ของ N/r/p/keylen, tune cost ด้วย benchmark. OWASP fallback recommendation คือ N=2^17, r=8, p=1 เมื่อไม่มี Argon2id; ต้องตั้ง `maxmem` สูงกว่า memory ที่คอนฟิกต้องใช้ (เช่น 256 MiB สำหรับชุดนี้) เพราะ Node default maxmem 32 MiB จะไม่พอ และจำกัด concurrent hash งานเพื่อกัน memory exhaustion. Async API ป้องกัน synchronous CPU stall บน event loop. Rate-limit login/reset, generic error responses, verify email, revoke sessions on password reset/account deletion. ([Node crypto scrypt](https://nodejs.org/api/crypto.html), [OWASP Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html))
- **JWT access + rotating refresh:** access JWT อายุสั้น (เช่น 5–10 นาที) มี allow-listed `alg`, `iss`, `aud`, `sub`, `exp`, `iat`, `jti`; validate ทุก claim, key rotation via `kid`, ห้ามใส่ PII/payment details. Access token อยู่ memory เท่าที่ทำได้. Refresh เป็น random opaque single-use token; เก็บ SHA-256 hash, family/session, expiry, revoked/used time ใน PostgreSQL. ทำ rotation + ตรวจ reuse ใน transaction แล้ว revoke token family; mobile เก็บเฉพาะ refresh token ใน SecureStore. RFC 9700 กำหนด rotation หรือ sender-constraining สำหรับ public clients. ([JWT guidance](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html), [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), [Expo SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/))
- **Idempotency:** ทุก write ที่ retryable โดยเฉพาะ `POST /payments` รับ `Idempotency-Key`; table unique `(workspace_id, actor_id, route, key)` เก็บ request hash, state, HTTP status/body, created/expiry. Claim key + write payment + save result ใน transaction เดียว; same key+same hash replay response, same key+different hash = 409. Payment row มี client-generated UUID/source mutation ID unique เพิ่มอีกชั้นเพื่อกัน duplicate imports.
- **Optimistic locking:** domain rows ที่แก้ได้มี integer `version`. Update `... WHERE id=$id AND workspace_id=$w AND version=$expected RETURNING version`; success เพิ่ม version. 0 rows means stale, return 409 พร้อม reload/merge guidance; ห้าม last-write-wins เขียนทับ posted transactions.
- **Workspace isolation:** P0 คือหนึ่ง private workspace ต่อ account; model `workspace`/`workspace_id` ไว้ใน recurring definitions, occurrences, transactions, categories, payment methods, FX snapshots, idempotency, export. ทุก repository query scope workspace ที่ derive จาก authenticated session (ไม่เชื่อ workspace ID ใน body). Enforce ownership/foreign keys/composite unique keys. PostgreSQL RLS เป็น defense-in-depth; ถ้าใช้ ให้ `SET LOCAL app.workspace_id` ภายใน transaction เท่านั้น และ DB app role ต้องไม่เป็น table owner/BYPASSRLS; test cross-tenant read/write deny. Shared roles/invites ยังคง P1—อย่า expose P1 UI/API ใน MVP. ([PostgreSQL Row Security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html))
- **Migrations:** migration file immutable/versioned, run one process/lock before traffic; startup API ไม่ auto-migrate concurrently. Docker Compose PostgreSQL integration tests ทำ migration จาก DB เปล่า, rerun/upgrades, transaction rollback และ workspace isolation.

## 3. Domain, recurrence, dates, financial math

### Date and timezone semantics

- Persist due dates as PostgreSQL `DATE` + wire `YYYY-MM-DD`; do not parse as UTC `Date` แล้วแปลง timezone (อาจเลื่อนไปวันก่อน/หลัง). `Temporal.PlainDate` จาก `@js-temporal/polyfill` เหมาะกับ civil date ที่ไม่มี zone; `Intl.DateTimeFormat` ใช้ format สำหรับ UI ตาม locale/timeZone เท่านั้น. เก็บ `timezone` เป็น IANA เช่น `Asia/Bangkok`, ไม่ใช่ fixed offset. ([Temporal PlainDate](https://tc39.es/proposal-temporal/docs/plaindate.html), [ZonedDateTime/DST](https://tc39.es/proposal-temporal/docs/zoneddatetime.html))
- เก็บ anchor data (`anchor_day`, `anchor_is_month_end`, original `first_due_date`) และคำนวณแต่ละ occurrence จาก anchor เดิม ไม่บวกต่อจาก occurrence ก่อน: `Jan 31 → Feb 28/29 → Mar 31`; month-end flag ให้สิ้นเดือนทุกเดือน. Leap annual `Feb 29 → Feb 28` ในปีไม่ leap และกลับ `Feb 29` เมื่อ leap year. Custom N months ยึด anchor original day; day/week interval ใช้ calendar day arithmetic, ไม่เทียบ millisecond duration.
- Due date ยังคงวันที่เดิมเมื่อ DST เปลี่ยน. สำหรับ reminder คำนวณ `dueDate - offsetDays` เป็น civil date ใน timezone ของผู้ใช้ แล้วประกอบ wall time (เช่น 09:00) เป็น `Temporal.ZonedDateTime`, จากนั้นแปลงเป็น instant สำหรับ OS schedule. กำหนดและทดสอบ disambiguation เมื่อเวลา local ซ้ำ/ไม่มีจริง (Temporal `compatible` หรือ reject แล้วเลื่อนไปเวลาถัดไป); reschedule เมื่อ timezone/offset เปลี่ยน. ไม่เลื่อน due date เพราะ weekend/DST.
- Inject clock/timezone ใน tests. ครอบคลุม Jan 31, Feb 28/29, custom 2 months, leap year, IANA timezone DST gap/overlap, เปลี่ยน timezone และ schedule dedupe `(definition_id, due_date)`.

### Money, FX และ rounding

- Domain canonical: `amount_minor` เป็น signed integer ตาม ISO 4217 exponent (0/2/3 decimals); API JSON serialize เป็น decimal string เช่น `"72000"` สำหรับ THB 720.00 ตาม spec. Parse ด้วย BigInt/Zod string schema, ไม่ผ่าน JS Number; ป้องกันยอดเกิน max digits/range. แยก expected, actual net paid, outstanding, currency.
- Currency formatting ผ่าน `Intl.NumberFormat` เป็น presentation only. FX snapshot ระบุ source/provider, rate date/as-of, base/quote, decimal-string rate; original amount/currency ไม่ถูกเขียนทับ. Missing FX เป็น unknown/missing row, **ไม่ใช่ 0**; scheduled quote stale หลัง 7 วันตาม spec.
- Conversion: treat rate as rational `numerator/denominator` จาก decimal string ที่ normalized. `product = abs(amountMinor) * numerator`; quotient/remainder; half-even เมื่อ `2*remainder == denominator` ให้ปัดไป integer คู่. Apply sign last. ใช้ rule เดียวทั้ง API/mobile/shared domain; test positive/negative ties, 0/3-decimal currency และ boundary amounts. เก็บ converted reporting amount snapshot ที่ transaction posting.

## 4. Offline persistence/sync และ local reminders

### Local SQLite, outbox, conflict policy

- `expo-sqlite` local DB เก็บ read cache ที่แสดง offline ได้ (workspace-scoped rows, last sync cursor, version, `sync_status`) และ `outbox` durable mutation queue. Write local transaction: mutate cached view + insert outbox atomically. Queue fields: `mutation_id UUID`, `idempotency_key`, entity/operation, workspace, payload, base version, dependency/sequence, createdAt, attempts, status.
- Sync when app active/network restored: serialize per workspace, send in dependency order, exponential backoff with jitter for transport/5xx, do not retry permanent 4xx blindly; server response includes canonical row/version and mutation result. NetInfo only triggers a retry/check; API call determines true reachability.
- Every mutation carries same persisted idempotency key across retries/restarts; server deduplicates. Payment/transaction is append-only event + reversal/correction; never resolve conflict by dropping or overwriting a payment. Recurring-definition edits use `base_version`; 409 becomes explicit conflict UI showing local vs server, user chooses/re-enters. Disjoint field merge is optional only if deterministic and audited. Mark conflict/error/pending/synced visibly; do not report “saved to cloud” when only local.
- Local DB is not secret storage: keep tokens/credentials only in SecureStore, no card number; minimize cached PII. Clear DB, outbox, app files and in-app caches at logout/account deletion as applicable; revoke refresh family and cancel device reminders after server deletion. Consider SQLCipher only if product security assessment requires at-rest encryption beyond OS sandbox; SQLCipher config requires native rebuild and is not validated by JS export.

### Local notifications

- Schedule local reminders per occurrence at default offsets: 3 days before and due day, at user-configured local wall time/timezone. Track notification IDs keyed by `(occurrence_id, offset, timezone/version)` to avoid duplicates; cancel+replace on date/cadence/pause/cancel/timezone/offset changes and after payment. Apply IANA timezone/DST rules above; server due-date schedule remains source of truth.
- Ask notification permission **in context** after the user creates the first reminder, not on first app launch. If denied, persist reminder preference but show “Notifications off” with settings deep link; app’s overdue/upcoming screens and sync remain functional. Keep user disable setting independent of OS permission.
- Notification tap opens Expo Router deep link to `/recurring/<definitionId>` or occurrence-specific detail; verify authentication/workspace and fetch fresh state before rendering sensitive data. If signed out, route through login then continue validated pending deep link. ([Expo Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/), [Expo Router](https://docs.expo.dev/versions/v58.0.0/sdk/router/))
- In Expo Go, local notifications can be exercised but remote push needs development build and platform credentials. No remote push is needed for P0 local reminder offsets. Validate reminder schedule, denied-permission state, deep-link fallback and app restart in native device/simulator later.

## 5. Security, licensing, performance and maintainability risks

### Lock these decisions in `docs/architecture.md` and ADRs

1. **ADR — SDK/toolchain:** SDK 58 / RN 0.88 / React 19.3 on Node 26; dependency lockfile and Expo doctor required. Never hand-pick mismatched Expo native package versions. Record local verification boundary: bundle+Jest do not prove native compilation; EAS/CI + device smoke gate is mandatory.
2. **ADR — monorepo boundary:** npm workspaces + Expo default Metro monorepo detection; pure shared domain only; no custom watchFolders/nodeModulesPaths unless test evidence shows need; package exports stays enabled by default.
3. **ADR — API/auth/tenant:** Fastify+Zod+OpenAPI 3.1; async scrypt; short access JWT + server-stored hashed rotating refresh family/reuse detection; SecureStore refresh only; workspace-scoped SQL/RLS defense-in-depth; account deletion/revoke flow.
4. **ADR — dates/money:** `DATE`+`YYYY-MM-DD`, IANA zone, stored anchor/EOM rule; Temporal polyfill in shared recurrence engine; integer minor units, decimal wire strings, exact FX and half-even rule.
5. **ADR — offline semantics:** durable outbox, stable idempotency key, server unique idempotency/payment source key; append-only actual transactions; optimistic version conflict with visible resolution, no silent LWW.
6. **ADR — reminder/privacy:** local schedules default 3d and due day, in-context permission, deny fallback, deep-link access recheck; no full PAN/CVV/bank credentials; scrub logs; deletion clears server and local state plus tokens/scheduled notifications.

### Principal risks and mitigations

- **Native compatibility risk:** SDK export is bundling only; New Architecture native linking/config plugins/SDK 58 platform deployment targets remain unverified on this host. Keep P0 dependency count small, prefer Expo SDK packages, no arbitrary native libraries; request EAS cloud builds with pinned Xcode image and Android toolchain before release.
- **Metro/ESM risk:** workspace symlinks or package `exports` may resolve an unsupported native entry. Keep one React/RN copy (npm lockfile, no direct Metro overrides); run `expo-doctor` and export both platforms on every PR.
- **Offline integrity risk:** duplicate/overwritten payments or tenant leakage. Require DB transaction + idempotency + source mutation unique key + workspace condition on every write; test simultaneous retries/conflict and cross-workspace API cases against Docker Postgres.
- **Sensitive data risk:** finance history, emails, notes and refresh tokens. No tokens in logs, analytics, URL, localStorage or SQLite; use SecureStore for refresh token, TLS, rotation/revocation, PII minimization, encrypted production DB backups and deletion/retention policy. Never store full PAN, CVV or bank login. Payment method stores nickname/type/last4 only.
- **Abuse/auth risk:** brute force, verification/reset token reuse and enumeration. Rate limit auth/reset/export, store only hashed single-use tokens, generic responses, short expiry, audit security events.
- **Postgres isolation risk:** missing workspace predicate or RLS bypass due app role ownership. Centralize `workspaceId` in request context/repository; use restricted runtime DB role and transaction-local RLS context; integration test RLS with the actual runtime role.
- **Local cache risk:** Expo SQLite default file is not automatically app-level encrypted; SecureStore does not encrypt the DB. Cache only necessary fields, OS sandbox, wipe on logout/account deletion and app privacy screens; assess SQLCipher native config separately.
- **Notification risk:** OS can deny, delay or remove notifications; local schedule is a reminder best-effort, not a payment guarantee. Show in-app upcoming/overdue and permission state; reconcile schedule on app resume.
- **Performance risk:** large outbox and long SQLite sync work can stall UI; batch sync/page reads, WAL/transactions/indexes, use async SQLite APIs, bounded retries, compact acknowledged outbox; measure NFR targets on documented midrange devices and 50-user API load test.
- **License/dependency risk:** validate licenses for every package, transitive module and icon asset during lockfile review. Pin via lockfile, scan vulnerabilities, use Dependabot/Renovate in controlled batches, and avoid dependencies whose native code cannot be built/tested in CI.

## Sources

- [Expo SDK release timeline](https://expo.dev/sdk), [SDK 58 changelog](https://expo.dev/changelog/sdk-58), [SDK 58 version matrix](https://docs.expo.dev/versions/v58.0.0/)
- [Expo SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/), [Notifications](https://docs.expo.dev/versions/v58.0.0/sdk/notifications/), [Expo Router](https://docs.expo.dev/versions/v58.0.0/sdk/router/)
- [Expo monorepos](https://docs.expo.dev/guides/monorepos/), [Expo Jest/RNTL](https://docs.expo.dev/develop/unit-testing/), [Expo Router testing](https://docs.expo.dev/router/reference/testing/), [Metro package exports](https://metrobundler.dev/docs/package-exports/)
- [Fastify type providers](https://fastify.dev/docs/latest/Reference/Type-Providers/), [Zod type provider](https://github.com/turkerdev/fastify-type-provider-zod), [@fastify/swagger](https://github.com/fastify/fastify-swagger), [Fastify v5 migration/Node support](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/)
- [node-postgres queries](https://node-postgres.com/features/queries), [transactions](https://node-postgres.com/features/transactions), [pooling](https://node-postgres.com/features/pooling), [PostgreSQL RLS](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [Node crypto](https://nodejs.org/api/crypto.html), [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [OWASP JWT](https://cheatsheetseries.owasp.org/cheatsheets/JSON_Web_Token_Cheat_Sheet.html), [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html)
- [Temporal PlainDate](https://tc39.es/proposal-temporal/docs/plaindate.html), [Temporal ZonedDateTime](https://tc39.es/proposal-temporal/docs/zoneddatetime.html), [Temporal polyfill](https://github.com/js-temporal/temporal-polyfill)

**Version note:** package versions above are a registry/docs snapshot from 28 Nov 2026. For Expo-native packages, SDK-matched range from `npx expo install` takes precedence; re-check versions and compatibility before creating the lockfile.
