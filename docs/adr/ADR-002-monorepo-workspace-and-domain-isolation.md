# ADR-002: npm Workspaces Monorepo & Pure Domain Isolation

- **Status:** Accepted
- **Date:** 2026-11-28
- **Decision Makers:** Analyst Architect Agent
- **Related Requirements:** `FR-02`–`FR-09`, `FR-12`, `FR-14`, `NFR-05`

## Context
Financial math (minor-unit arithmetic, half-even FX conversion, recurrence anchor rules, normalized run-rate vs actual/remaining analytics) is needed by both `apps/api` and `apps/mobile` (especially for offline projections and instant UI feedback). Duplicating formulas across backend and mobile risks subtle divergence (e.g., month-end clamping or rounding mismatches), while poorly configured monorepo Metro overrides frequently break React Native bundling with duplicate React instances.

## Decision
1. **Single npm Workspaces Monorepo:** Structure the repository with `packages/domain`, `apps/api`, and `apps/mobile` under a single root `package.json` and single committed `package-lock.json`.
2. **Strict Purity of `packages/domain`:** `packages/domain` contains only pure TypeScript functions, domain types, and shared Zod v4 contracts. Its only permitted runtime dependencies are `@js-temporal/polyfill` and `zod`. It MUST NOT import Node-only built-ins (`node:fs`, `node:crypto`, `pg`), Fastify, React, React Native, or any `expo-*` native module.
3. **Default Expo Metro Monorepo Resolution:** Rely on Expo SDK 58's automatic npm workspace detection and default `unstable_enablePackageExports: true`. Do **not** add custom `watchFolders`, `resolver.nodeModulesPaths`, `extraNodeModules`, or `disableHierarchicalLookup` overrides in `metro.config.js` unless concrete failing bundle evidence requires a targeted, documented exception.
4. **Domain Coverage Threshold:** Enforce `>=90%` line coverage on `packages/domain` in CI with boundary assertions covering all recurrence, installment, FX, and fixture rules.

## Consequences
- **Positive:** Single source of truth for accounting and scheduling math; fast domain tests running in milliseconds without Docker or simulators; prevents duplicate React/RN copies in Metro.
- **Negative / Trade-offs:** Any shared utility needed by both API and Mobile must remain runtime-agnostic (no Node crypto inside `packages/domain`).
