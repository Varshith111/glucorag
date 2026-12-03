# Watch and Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox syntax for tracking.

**Goal:** Deliver watch-local simulated forecasting with explicit phone-compute switching, and redesign the functional website.

**Architecture:** Android owns an extracted inference library plus a watch-controlled compute session. The website retains its APIs and routing and updates presentation only. Android and website are independent tracks; one integration owner runs final verification.

**Tech Stack:** Kotlin, Compose/Wear OS, ONNX Runtime, Wearable Data Layer; React, TypeScript, existing CSS tokens, Vite; FastAPI preview.

**Spec:** `docs/superpowers/specs/2026-11-28-standalone-watch-and-website-design.md`

## Global constraints

- No sensor is available: independent watch acceptance uses explicitly labelled simulation, not a claim of CGM support.
- Preserve medical research notices, existing model rules, local-only phone use and optional server sync.
- Preserve user-owned untracked files; inspect and accommodate them, do not delete or blindly overwrite them.
- No commits, pushes or release publication in this implementation.
- Shared edits have a single Android owner; website owner edits only web presentation and web documentation. Root documentation belongs to integration owner.
- No mid-flight build, lint, test or formatter runs by delegated workers. Integration owner runs verification after edits settle.

## Review focus

1. Delayed phone replies after switching back to watch must not overwrite the watch forecast.
2. Restart during handoff must not create two notification owners or lose the selected mode.
3. Simulated history must never contaminate personal readings or server uploads.
4. Missing permissions, profile or phone must produce useful visible states rather than crashes or invented forecasts.
5. Website narrow screens, long labels, stale readings and empty accounts must retain controls and truthful clinical meanings.

## Track A: Android

### A1. Extract reusable inference without changing model behavior

Files: create `android/inference/build.gradle.kts` and its Kotlin source tree; modify `android/settings.gradle.kts`, phone/wear dependency declarations, and the existing `phone/.../forecast/{ForecastEngine,Forecaster,OnnxModel,Risk}.kt` callers. Inspect `LocalProfile` before relocating its forecasting value representation. Keep device orchestration (`OnDevice`) in phone.

- [ ] Resolve symbol references before exported moves, then move inference and its data-only inputs to `org.glucorag.inference`; migrate all callers and tests, no compatibility aliases.
- [ ] Package model assets once as inference-library assets; preserve model and metadata byte content.
- [ ] Preserve `Forecaster.cycle` semantics and `CycleResult`; make the profile independent of phone storage rather than importing phone code into wear.
- [ ] Move or update parity and risk tests to the module owning those behaviors. Final verification must prove unchanged numeric parity and threshold handling.

### A2. Watch state and standalone simulation

Files: add `wear/.../data/WatchRuntimeStore.kt`, `wear/.../forecast/WatchForecast.kt`, `wear/.../source/WatchSimulation.kt`; modify `SnapshotStore.kt`, `SnapshotSync.kt`, `HomeScreen.kt`, `MainActivity.kt`, watch manifest; add a focused setup/settings screen alongside existing UI files.

- [ ] Persist watch profile, unit, source, mode, generation, alert memory and bounded simulation history with one serialized mutation path. Simulation history remains distinct from phone-fed readings.
- [ ] Add `WatchForecast.run(context, nowMs)` to calculate from the active source using shared inference and update app/tile/complications through existing snapshot publishing hooks.
- [ ] Implement watch profile entry and source selection: simulated watch source or existing phone-fed source. Label the latter phone-dependent. Require research acknowledgement and profile before forecasting.
- [ ] Start simulation with three hours of deterministic readings; schedule subsequent samples using existing Android worker conventions, catch up bounded history on wake, cancel when stopped. Display simulation on all watch surfaces that otherwise appear personal.
- [ ] Add watch-local forecast notifications with runtime permission handling and the existing cooldown rules. Stop notifications from expired input.
- [ ] Add behavioral tests covering source separation, restart, no profile, stopped simulation and stale observations.

### A3. Explicit computation handoff

Files: add `shared/.../ComputeProtocol.kt`, `wear/.../data/ComputeCoordinator.kt`, `phone/.../sync/WatchComputeService.kt`; modify watch listener, phone manifest, watch settings and appropriate notification/snapshot ownership points.

Interfaces: serializable `ComputeRequest` carries protocol version, session/generation, input revision, profile, unit, timezone, ordered readings and alert memory. `ComputeReply` echoes session/generation and revision and contains model identity, snapshot and resulting alert memory. Use separate versioned Data Layer paths from existing phone snapshots. Reject unknown versions, invalid payloads and replies from the wrong session/revision.

- [ ] Watch owns the desired/active mode and generation. Prepare Phone mode with a matching successful inference reply before committing it; retain Watch mode while pending or unavailable.
- [ ] Phone computes watch requests in an isolated inference cycle; never insert simulation into its personal readings or server queue. Return results without raising a second independent notification.
- [ ] Watch remains the notification delivery owner for watch-origin sessions in both compute modes. This removes cross-device duplicate alerts while transferring computation. Existing independent phone-source alerts must not be mirrored twice into the watch-origin session.
- [ ] Explicit switch to Watch increments generation and invalidates pending replies. Persist transitions and make them idempotent. Show Phone unavailable rather than silently changing modes once Phone is active.
- [ ] Preserve existing companion behavior only when its source is selected; phone snapshot listeners must not overwrite standalone sessions.
- [ ] Test stale reply rejection, repeated acknowledgements, disconnected phone, process restart and duplicate alert suppression.
- [ ] Document supported modes and simulation limits in `android/README.md`.

## Track B: Website

### B1. Shared visual foundation and navigation

Files: `web/src/styles/tokens.css`, `web/src/styles/app.css`, `web/src/components/Layout.tsx` and existing shared presentation components as needed.

- [ ] Use the approved blue/white palette and coordinated dark palette; retain clinical zone colors and self-hosted Atkinson typography.
- [ ] Establish clearer type hierarchy, purposeful spacing and rounded primary surfaces without making every section a card. Retain form/error/focus semantics.
- [ ] Refine desktop rail and mobile navigation while preserving all existing route targets, role gates and sign-out behavior.

### B2. Public and personal page redesign

Files: existing `WelcomePage.tsx`, `TodayPage.tsx`, `HistoryPage.tsx`, `AddDataPage.tsx`, `SettingsPage.tsx`, `AuthPages.tsx`, `SetupPages.tsx`, `HelpPages.tsx`; associated components and CSS. Do not change API contracts or forecast calculations.

- [ ] Welcome: strong editorial hierarchy, labelled illustrative forecast, website/Android options and truthful watch information. No fictional patient testimonials or live readings.
- [ ] Today: visually unify reading age, status, readout and chart; subordinate supporting statistics and alerts. Preserve loading, warming, empty, stale and error states.
- [ ] History and Add data: clear chart/date controls and differentiated ingestion choices. Preserve import options, validation and sample safeguards.
- [ ] Settings: distinct profile, display, device and data sections; retain explicit destructive confirmations.
- [ ] Apply matching forms and reading widths to signup, sign-in, setup and help. Keep clinical screens usable through shared styles.
- [ ] Update `web/DESIGN.md` and `web/README.md` to match the implemented design and routes.

## Integration verification

- [ ] Run frontend `npm run lint && npm run typecheck && npm run build`; no permanent copy/wiring tests. If existing tests are broken by a real contract change, resolve that contract rather than pinning wording.
- [ ] Run Android shared/inference/phone/wear unit tests, phone/wear lint and release assemblies after all Android edits finish. Confirm available SDK/JDK and emulator ABIs first.
- [ ] Launch actual watch app in an isolated emulator: acknowledge, profile, start simulation, inspect forecast, restart, stop, stale state. Exercise phone handoff with paired devices if supported; otherwise exercise the real protocol/coordinator through a throwaway runtime harness and explicitly report the unverified Data Layer transport.
- [ ] Browser smoke against an isolated server/database: new account, setup, sample loading, Today, History, Add data, Settings, public help; inspect mobile/desktop and light/dark screenshots and browser errors.
- [ ] Review implementation against the spec, including alert ownership and simulation labelling. Update root README and CHANGELOG after runtime proof. Report only exercised verification and exact hardware limits.
