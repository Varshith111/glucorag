# Watch-local forecasting and glucose-first website

## Goal and confirmed constraints

Let a Galaxy Watch4 Classic compute forecasts without a nearby phone, with an explicit option to compute on the phone instead. Redesign the existing website for people reviewing their glucose rather than replace its functional flows.

The user has no glucose sensor yet. Acceptance therefore covers standalone simulated readings and local inference, not real sensor collection. Simulation must be persistently labelled and must never be mixed with real readings. Direct CGM integration is outside this deliverable until an exact sensor and a compatible collection interface are selected. The watch cannot measure glucose using its built-in health sensors. A phone may still be needed to provision the watch and install applications.

## Device architecture

Extract the existing Kotlin forecasting engine, preprocessing and ONNX model wrapper into a shared Android inference module used by phone and watch. Bundle the same model and metadata in both applications. Preserve current model inputs, thresholds, quantiles and stale-data rules.

The watch owns durable profile settings, glucose units, reading history, source selection and compute preference. Watch setup supports the model's required profile fields without needing a connected phone. A clearly labelled simulation supplies a bounded history and subsequent readings to exercise actual inference. Starting or stopping simulation must not silently overwrite personal data. Persist enough history and state to recover after process death; avoid loading an inference session for every reading.

Two computation modes:

- **Watch:** calculate locally when a new usable reading arrives; update app, tile and complications; generate local forecast notifications with permission handling.
- **Phone:** send timestamped input history, profile and model context through the Wearable Data Layer; accept a matching phone result only for the current input revision and mode. Display an unavailable state when the phone cannot compute; offer an explicit switch back to Watch.

Switching requires acknowledgement before transferring ownership. Persist the selected mode and a generation identifier so delayed messages cannot overwrite newer local results. Deduplicate alerts by forecast event across a successful handoff. Do not silently fall back or run duplicate notification owners. Keep sensor collection separate from compute selection: switching processors must not purport to switch a CGM Bluetooth connection.

Retain the existing phone-only application behavior and optional server synchronization. Existing phone-fed watch use remains a supported explicit source; it must be described as phone-dependent, not standalone.

## Website visual direction

Use a calm glucose-first visual language rather than a generic analytics dashboard. Retain self-hosted Atkinson Hyperlegible Next for accessible reading, with tabular numerals for glucose values. Base palette: white #FFFFFF, pale blue #EEF4FA, deep ink #102C46, secondary text #496079, action blue #245DA8 and muted border #D5E1EE. Preserve established clinical zone colors and distinguish forecast bands from measurements. Dark mode uses coordinated dark-blue surfaces, not inverted clinical colors.

Welcome: a concise explanation, clearly labelled illustrative forecast, distinct website and Android entry paths, and truthful watch capability guidance. No invented live measurements or testimonials.

Today: a unified primary region for the latest reading, its age, forecast status and next-hour chart. Secondary time-in-range and alert content follows. Empty, warming, stale, loading and error states retain their meaning and next actions.

History: prioritize chart and date controls; group statistical summaries with readable explanations. Add data: visually distinguish live connection, file import, manual entry and sample data. Settings: group profile, units, sensitivity, connected devices and destructive controls by purpose. Apply consistent spacing, typography, surfaces and interaction states to account, setup and help pages. Staff pages remain functional and inherit coherent shared styling without losing dense operational information.

Keep desktop navigation and mobile bottom navigation recognizable. Target 44px interactive controls, visible focus, keyboard operation, readable contrast, reduced motion and no horizontal overflow at narrow mobile widths. Preserve research notices on every screen, same-origin cookie authentication and CSP-compatible self-hosted assets.

## Verification and acceptance

- Compare shared inference outputs with existing parity fixtures; phone behavior remains compatible.
- Exercise watch-only onboarding and simulated forecasting with phone disconnected, including restart and stale data.
- Exercise Watch to Phone and Phone to Watch transitions, unavailable phone, delayed results and alert deduplication.
- Build phone and watch APKs and run relevant unit tests and lint once after integration.
- Physical Watch4 Classic sensor connectivity, battery life and latency remain unverified unless hardware is available; emulator results must not be presented as hardware proof.
- Browser-check mobile and desktop, light and dark, signup/setup, sample data, Today, History, import/manual controls, Settings and help. Use real application endpoints and isolated test data.
- Run frontend lint, type checks and build; preserve existing functional contracts. Update project documentation with exact supported sources and limitations.

## Delivery boundaries

Do not alter existing untracked user files without understanding their ownership. Do not release or claim real standalone CGM support based on simulation. No medical-device claims or treatment guidance. Changes remain local until a commit or release is explicitly requested for this work.
