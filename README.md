# SubTrackers

Native iOS/Android recurring expense manager. The MVP tracks obligations and confirmed payments; it does not execute payments. All screens use React Native (no WebView). Finance math and shared validation live in `@subtrackers/domain`.

## Quickstart

Requirements: Node 26.8.1+, npm 11+, Docker Compose v5+, Expo Go or a development build.

```sh
npm install
cp .env.example apps/mobile/.env
# Start PostgreSQL and prepare its runtime role
npm run db:migrate --workspace=@subtrackers/api
npm run dev --workspace=@subtrackers/api
# In another terminal
npm run start --workspace=@subtrackers/mobile
```

The API defaults to `http://localhost:3000`; set `EXPO_PUBLIC_API_URL` to the reachable API URL (for a physical device, use your computer's LAN address). Expo Router launches native routes from `apps/mobile/app`.

## PostgreSQL and API

`docker compose up -d postgres` starts PostgreSQL 16 on host port `55432` by default. Migrations are safe to rerun:

```sh
npm run db:migrate --workspace=@subtrackers/api
npm run dev --workspace=@subtrackers/api
```

API routes use `/api/v1/*`; health is `/health`. Configure `DATABASE_URL`, `DATABASE_MIGRATION_URL`, and `JWT_ACCESS_SECRET` from `.env.example` for local service runs. Email verification/reset use the dev email adapter unless SMTP is configured.

## Mobile app

Expo SDK 58, React Native 0.88, Expo Router, native SQLite cache/outbox, SecureStore refresh token, NetInfo reconnect sync and on-device notifications. The initial notification permission prompt is deferred until the user enables reminders in context. Theme supports Light/Dark/System; language supports English/Thai (Thai defaults to THB and Asia/Bangkok). Phone and tablet layouts adapt at 768 logical pixels.

For a physical device, set `EXPO_PUBLIC_API_URL` to a LAN-reachable API address. Simulator loopback behavior differs by platform. Deep links use `subtrackers://`.

## Environment variables

See [.env.example](.env.example). Mobile only reads the public `EXPO_PUBLIC_API_URL`; never put secrets in Expo public variables. API/database/JWT/SMTP values belong in the server environment.

## Verification

```sh
npm run lint
npm run format:check
npm run typecheck
npm run test:domain
npm run test:api
npm run test:mobile
npx expo export --platform ios --platform android --project-dir apps/mobile
npm run build
```

Expo bundle export and JS tests do not verify native Xcode/Gradle compilation or device behavior. Those need EAS Build or native toolchains and iOS/Android device smoke tests.

## EAS native builds

Install EAS CLI and authenticate, then run from `apps/mobile`:

```sh
npx eas build --profile development --platform all
npx eas build --profile preview --platform all
npx eas build --profile production --platform all
```

`eas.json` includes development, preview, and production profiles. Set production API URL using EAS environment variables and configure signing credentials in EAS before distribution.

## Deployment overview

Deploy the Fastify API to a Node hosting provider and PostgreSQL to a managed PostgreSQL 16 service; use TLS, secrets management, backups, and the restricted runtime role. Build/store-distribute the native app with EAS and set its public API URL per environment. P0 does not require bank integrations or payment execution.
