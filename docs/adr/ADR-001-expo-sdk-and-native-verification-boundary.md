# ADR-001: Expo SDK 58 Toolchain & Local Native Verification Boundary

- **Status:** Accepted
- **Date:** 2026-11-28
- **Decision Makers:** Analyst Architect Agent (informed by Research `SUB-001` and Host Audit `BLK-001`/`BLK-002`)
- **Related Requirements:** `NFR-01`, `NFR-04`, `NFR-05`

## Context
SubTrackers must be delivered as a native iOS and Android React Native application (no WebView) built on a macOS host running Node `26.8.1` and npm `11.19.0`, where full Xcode (`xcodebuild` SDKs) and Android SDK (`ANDROID_HOME`/`adb`) are not installed locally. Selecting mismatched React Native / Expo / Jest packages causes immediate Metro or peer-dependency failures on Node 26.

## Decision
1. **Standardize on Expo SDK 58 (stable):** Use `expo@58.x`, `react-native@0.88.x`, `react@19.3.0`, `expo-router@~58.x`, `expo-sqlite@~58.x`, `expo-secure-store@~58.x`, `expo-notifications@~58.x`, `@expo/vector-icons`, `jest@30.x`, `jest-expo@58.x`, and `@testing-library/react-native@14.x`.
2. **SDK-Matched Installation Rule:** Install and align all Expo-managed native modules strictly via `npx expo install` and verify with `npx expo-doctor`. Commit `package-lock.json`; never manually pin React/RN versions outside the SDK 58 matrix. Do not use deprecated `react-test-renderer`.
3. **Explicit Local Verification Boundary:** On this host, mobile verification consists of strict TypeScript (`tsc --noEmit`), ESLint, Jest 30 + RNTL 14 behavioral tests, and `npx expo export --platform ios --platform android` (Metro JS/asset bundling for both platforms). We explicitly record that JS bundle export **does not prove** native Xcode/Gradle binary compilation, CocoaPods/Gradle linking, or physical-device runtime behavior (Keychain/Keystore, OS notifications, VoiceOver/TalkBack).
4. **Release Native Build Gate:** Provide `apps/mobile/eas.json` and CI documentation requiring EAS Build (or macOS Xcode 26.4+ / Android SDK runners) plus physical-device iOS/Android smoke tests before store release (tracked in `docs/execution/blockers.md` as `BLK-001` and `BLK-002`).

## Consequences
- **Positive:** Reliable Node 26 compatibility, zero unnecessary native config plugin churn, fast deterministic unit/UI/bundle checks in CI.
- **Negative / Trade-offs:** Final native `.ipa`/`.aab` verification and physical-device QA remain gated on cloud/native toolchain availability and must be reported honestly as environment-blocked in Gate G6.
