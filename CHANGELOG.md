# Changelog

## Unreleased
- **EPS-TFT in C on CMSIS-DSP** (`edge/`), the paper's edge step. `glucorag-export-c` writes an artifact's weights as `const float` arrays, a model descriptor and parity cases. `edge/src/eps_tft.c` runs the forward pass with CMSIS-DSP kernels, with no heap.
  - `shanghai-d24`: max |C − PyTorch| 0.000137 mg/dL on 200 test windows (host) and 0.000168 on an emulated Cortex-M4F (QEMU mps2-an386).
  - nRF52832 firmware image: 174,140 B flash, 6,688 B static RAM plus an 880 B stack (paper: 282.4 KB, 14.7 KB).
  - CI job `edge` checks host and Cortex-M4F parity, and that the image links within the nRF52832's 512 KB flash and 64 KB RAM.
  - Edge review fixes: reject nonfinite parity results; size GRN/GLU scratch buffers safely for hidden size 1; preserve artifact-pinned preprocessing and accept Ohio demographics for dataset cases. Firmware-fit CI now checks the hidden-size-24, four-head deployment architecture, with sanitizer coverage for the smallest model.
- **Recorded glucose alerts:** low/high readings now create timestamped history events even before a forecast is ready or when prediction fails. Recorded and forecast cooldowns are separate; continuous episodes deduplicate, level-2 escalation is retained, and replay/restart preserve episode state and provenance. Legacy ongoing episodes can raise on the next reading without fabricating past alerts. Personal/staff views distinguish recorded values from estimates. Sensitivity choices now explain warning tradeoffs, shared thresholds, symptoms and care-team context in plain language, with model details behind a disclosure.
- **Repository health:** upgrade React Router to patched 7.18.7 and remove obsolete v6 future flags while retaining `/ui` routes. Resolve the simulator's conflicting Gym requirements, point ONNX parity checks at the shared phone/watch inference assets, and install simulator/export extras in CI. Expand setup and verification navigation; exclude local environment secrets, SQLite sidecars and unrelated development outputs from Git/container contexts.
- **Python CI:** explicitly verify a migrated profile exists before accessing it and narrow split-boundary values to timestamps before chronology comparisons, preserving the assertions without type-check suppressions.
- **Alert self-care education:** source-linked food, activity, symptom, sleep, medication-safety and clinician-contact guidance on Overview and personal Alerts. Recorded readings, forecast-only risks, stale/unknown data and synthetic demonstrations are kept distinct. Includes conditional low-glucose first aid and emergency warning signs; no medication dosing or individualized treatment recommendations.
- **Integrated healthcare workspace:** teal-and-white layout with DM Sans/Manrope typography, coverage-qualified overview metrics, selectable chart windows and forecast horizons. Dedicated personal Alerts, Daily journal, Devices and research-help pages reuse the authenticated backend workflows. Existing imports, account settings, synthetic-data isolation, animated charts and printable reports are preserved.
- **Live chart and reading motion:** preserve the existing glucose graph while smoothly transitioning lines and forecast ribbons on updates. Reading values use a short slide/fade rather than a numeric count-up. Reduced-motion preferences disable animation; print uses final chart geometry. Unchanged formatted readings do not replay their transition.
- **Simpler everyday screens:** competitor-informed hierarchy puts the latest reading, plain trend and one 30-minute estimate first. Today uses one estimated-range ribbon; full forecast horizons, methodology and accuracy remain available on demand. History leads with the chart and everyday summaries, with optional statistics and reports. Demo identity, temporary-storage and stale/low/high warnings stay visible; printing includes all report context and restores closed disclosures afterward.
- **Isolated demonstration workspace:** three reproducible synthetic scenarios, persistent per-reading provenance, independent profiles and replay clocks, and source-labelled CSV exports. Synthetic-marked files cannot be imported into personal data.
- **Recoverable imports:** preview dates, units and duplicates before saving; batch-scoped undo preserves pre-existing readings and rebuilds forecasts and alerts transactionally.
- **Daily context:** timestamped meal, activity, sleep, symptom and medication notes, with ownership checks and selected-period History display; notes are not model inputs.
- **Evidence-aware insights:** actual matched evaluation dates/counts, nominal quantile explanations, cadence-aware coverage and time-in-range estimates, GMI adequacy guards, adjacent-week comparisons, and printable mentor reports with synthetic labels.
- **Deployment transparency:** data freshness/computation details and configurable temporary-storage notice; Render demo defaults to disclosing ephemeral storage.
- **Clearer onboarding:** Welcome offers website signup and the Android app as separate paths. Phone help explains account-free, offline setup before optional website pairing; simulated readings are explicitly not personal glucose readings.
- **Standalone watch simulation:** shared ONNX inference runs on Wear OS with a watch-local profile and clearly labelled simulated readings. Choose Watch or Phone computation; correlated replies prevent obsolete results replacing a newer watch session. Watch-origin alerts remain watch-owned in either mode. Real standalone CGM acquisition is not implemented.
- **Website redesign:** Pramaan/CodeGraph-inspired paper-and-ink themes, serif headings, self-hosted monospaced readouts, and flat ruled sections. Clearer onboarding, unified forecast view, and reorganized settings retain existing workflows. Narrow-screen fixes preserve whole glucose values, readable alert rows and scrollable installation commands.
- **Installation guidance:** phone and watch help identify versioned APK filenames and distinguish standalone simulation from phone-dependent readings. Watch provisioning may still require a phone.

## 0.7.0 — 2026-10-08
- **Phone app 0.3.0: works without a server.** The EPS-TFT model runs on the phone (ONNX Runtime 1.21.1; `model.onnx` 1.2 MB in the APK), so forecasts, alerts, Today and the watch work offline and away from home.
  - Connect offers **Use on this phone only** (no account; details and 7 days of readings stay on the phone) or **Connect to a GlucoRAG server**. Connecting later uploads the stored readings and sends About you if the account lacks it; signing out asks whether to keep the phone's data.
  - The phone computes the forecast after every stored reading and alerts with the shared rule; server alerts are no longer notified on the phone. It also forecasts once on start, so Today recovers if the app was stopped between a reading and its forecast.
  - Plain wording: "Heading below 70 in about 40 min (could reach 61)."; notifications "Low likely in about 25 min (could reach 66 mg/dL)."; watch long-text complication "Below 70 in 14m".
  - Developer text removed from screens; the watch step links to the website's watch guide; Samsung-only steps only on Samsung phones; opening a pairing link shows only "Pairing with <host>…".
  - Watch app 0.2.0: snapshot states trimmed to ok / warming_up / needs_setup (no "needs your server" state).
- **Model export:** `glucorag-export-onnx` (extra `export`) writes `model.onnx`, `meta.json` and phone parity cases; ONNX matches PyTorch within 0.001 mg/dL, and the Kotlin engine matches Python within 0.001 mg/dL on the parity cases.
- **Foundation-model benchmark** (research only, extra `bench`, `glucorag-bench`): `reports/benchmark/report.md`. At EPS-TFT's 120-min context every foundation model tested (Chronos-Bolt, Chronos-2, TimesFM 2.5/3.0) is significantly worse; with 128 h of history TimesFM 3.0 (non-commercial licence) beats EPS-TFT (60-min RMSE 19.88 vs 21.21) and Chronos-2 (Apache-2.0) ties it at 60 min. GluFormer and GlucoFM have no public forecasting weights.
- **Fewer, more useful alerts** (server and phone, same rule). Spec: `glucorag/risk/detectors.py`.
  - No high alert while the latest reading is already ≥ 180 mg/dL, and no low alert while it is already ≤ 70; Today already says "High now" / "Low now".
  - A high alert needs the forecast (the selected upper quantile) to reach at least 190 mg/dL, 10 above the threshold, at some point in the hour; marginal highs no longer alert. Low alerts keep no margin.
  - The status ("at risk") and the Today sentence are unchanged by this.
- **Plain words on the website.** Today's sentence reads "198 mg/dL, steady. Likely about 185 in 30 min.", "Heading below 70 in about 25 min (could reach 68)." (when the forecast first crosses the limit, then the furthest it goes in the hour) or "In range for the next hour."; alerts read "Low likely in about 25 min (could reach 66 mg/dL)." Limits and values follow the person's unit. No more "upper edge of your forecast band" or quantile names on personal pages; staff pages keep the technical detail.
- **Getting started.**
  - Add your data (set-up step 2, empty Today) leads with one recommended way, **Live from your phone**, with **Get the phone app** and **Connect a phone**; importing a file, typing a reading and sample data follow as secondary choices. **Connect a phone** in set-up opens the pairing QR right there instead of sending you to Settings. Sample data is also on the Add data page.
  - About you works BMI out from height and weight by default.
  - The pairing panel no longer tells people to set `GLUCORAG_PUBLIC_URL`; it says "Your phone must be on the same Wi-Fi as this computer." The setting is explained on the staff System page and in the README.
  - New help pages: **Get the phone app** (`/ui/help/phone`) and **Install the watch app** (`/ui/help/watch`, Galaxy Watch steps with developer options and `adb`, explained step by step), linked from the phone card and Connected devices.
  - The server can offer the apps itself: `GLUCORAG_PHONE_APK` and `GLUCORAG_WATCH_APK` (settings `phone_apk_path`, `watch_apk_path`) point at the files, served at `/download/phone.apk` and `/download/watch.apk` as `application/vnd.android.package-archive`. Public `GET /downloads` says which are available; without them the help pages point to the GitHub releases.
- **Accuracy monitoring (drift).**
  - Each stored forecast is matched to the reading nearest its 30- and 60-minute target, within half the sampling interval (7.5 min for 15-min models; ties go to the earlier reading). Forecasts without such a reading are left out. New module `glucorag.evaluate.live`, `GlucoseService.accuracy()`.
  - Staff `GET /model/accuracy`: rolling 7- and 30-day RMSE, MAE, median absolute error and coverage of the 50 % and 80 % bands with counts, for the cohort, each model version and each patient; a 30-day daily series with alert counts per type; and a warning when the served version's 7-day RMSE is more than 25 % above its evaluation's test RMSE (from 20 matched forecasts). The Model page shows it as a table, sparklines and warnings.
  - Personal `GET /me/accuracy`: Today adds "Over the last 7 days, your 30-minute forecast was usually within N mg/dL" (median absolute error, in the person's unit), shown from 20 matched forecasts.
  - Docs: model card "Monitoring in use"; risk register R7 (alert fatigue) updated and R21 (accuracy drift) added.

## 0.6.0 — 2026-10-08
- **Pair a phone with a QR code.** No typing of server addresses or passwords on the phone.
  - Server: `POST /me/pairing` (browser session of a personal account) makes an 8-character code (`ABCD-EFGH`, no 0/O/1/I) valid for 10 minutes, with a `glucorag://pair?server=…&code=…` link and its QR code drawn as SVG on the server (new dependency: `segno`). `POST /auth/pair` (`{code, device}`) redeems it for the same one-year device token as `POST /auth/token`. Codes are single use, stored only as SHA-256, and a new code cancels the previous unused one; failed redemptions are throttled per client address (5 per 15 min). Deleting the account deletes its codes.
  - The QR carries the server address: `GLUCORAG_PUBLIC_URL` when set (new setting); otherwise the address the browser used, with `localhost` replaced by this computer's LAN address.
  - Database schema version 2 adds the `pairing_codes` table (applied on start).
  - Website: Settings > Connected devices gains **Connect a phone**: the QR, the code in large type, the server address (with a hint to set `GLUCORAG_PUBLIC_URL` when it was guessed), a countdown and **Make a new code**. The list refreshes every 5 s while the panel is open and says "Phone connected" when the phone appears. Connected devices now also shows before the profile is set up, since the phone app can set it up. "Live from your phone" on Add data links to it.
  - Phone app (0.2.0): Connect leads with **Scan QR code** (Google's code scanner, no camera permission) and **Enter pairing code**; email and password move behind **Sign in with email instead**. A `glucorag://pair` link (the phone's camera app scanning the QR) opens the app and pairs, asking first when another account is signed in; switching accounts revokes the old device token.
- **Phone app: set up without the website.**
  - **About you** in the app replaces "Finish setup on the website": diabetes type, age, sex, BMI from height and weight (cm/kg, or ft-in/lb in the US, Liberia and Myanmar) or typed directly, and the glucose unit (default from the phone's region); saved with `PUT /me/profile`. Today offers **Enter your details** when the account still lacks them.
  - Where your readings come from lists installed CGM apps first, with **Open Juggluco** / **Open xDrip+** (copies `org.glucorag.app`, then opens the app); with neither installed, **Get Juggluco** (Google Play) and **Get xDrip+** (GitHub releases). It re-checks on return and moves on by itself once the first reading arrives.
  - **Try with simulated readings**: a made-up trace (a meal rise, then a slow fall to just under 70 mg/dL) fed through the same queue and upload as real readings: the last 3 hours at once, then one every 5 minutes. Today labels it "Simulated readings, not from a sensor" with **Stop**; Settings has a switch; sign-out stops it.

## 0.5.0 — 2026-10-07
- **Wear OS watch app and Android phone app** (`android/`). Design: `docs/superpowers/specs/2026-10-06-glucorag-wear-design.md`; set-up: `android/README.md`.
  - The phone receives readings live from Juggluco (`glucodata.Minute`) or xDrip+ (`BgEstimate`), uploads about one every 5 minutes, queues them while the server is out of reach, posts alerts for predicted lows and highs (medium or high severity, once each), and sends the watch a snapshot.
  - The watch (Wear OS 3+, tested on Wear OS 6 at the Galaxy Watch4 Classic's 450 and 396 px) shows "Glucose now" and "Next hour" complications, a tile and an app. Ages and low/high countdowns are counted by the watch face itself, so they stay right between updates.
  - Phone screens: Connect, Where your readings come from, Keep readings flowing, Today, Settings.
- **Server:**
  - Device sign-in: `POST /auth/token` returns a one-year bearer token for a phone; `GET /me/devices` and `DELETE /me/devices/{id}` list and disconnect phones; `POST /auth/logout` with the bearer token signs a phone out.
  - `POST /me/readings/batch` uploads many readings at once (offset-aware times) through the backfill; `GET /me/alerts?after_id=` returns only newer alerts.
  - Database schema versions (`PRAGMA user_version`), applied on start.
- **Website:** Settings gains Connected devices (with Disconnect); Add data gains "Live from your phone".
- **Fixed:**
  - With readings every 1–5 minutes, the forecast used readings up to 5 minutes away from each 15-minute slot; each slot now takes the reading nearest its time (15-minute data is unchanged).
  - With readings every 1–5 minutes, the trend arrow was missing; it now compares with the reading nearest one interval earlier.
  - The sample CSV file was left open after loading sample data.

## 0.4.0 — 2026-10-06
- **Personal app.** People can now sign up, add their own readings and see their next hour forecast. Spec: `docs/superpowers/specs/2026-10-05-glucorag-personal-app-design.md`.
  - Pages: welcome, sign-up (research acknowledgement required), sign-in, two-step setup (about you; add your data), Today, History, Add data, Settings.
  - Today leads with one sentence ("In range for the next hour", "Low predicted in 25 min", "High now"), the current value and trend, the 30 and 60 min forecast, and the last 3 h with the next hour's band.
  - mmol/L and mg/dL throughout, stored per user; BMI from height and weight in metric or imperial.
  - Alert sensitivity per person: standard (q0.25/q0.75), cautious (q0.10/q0.90), very cautious (q0.02/q0.98).
  - Export as CSV; delete readings; delete the account (password required).
- **Accounts.** `POST /auth/register|login|logout|password`, `GET /auth/me`. Sessions are HttpOnly `SameSite=Strict` cookies, stored as SHA-256 hashes; cookie writes must be same-origin; failed logins are throttled. Passwords are hashed with scrypt.
  - Self-signup creates person accounts only. `glucorag-admin create-clinician | list-users | reset-password` manages staff.
  - The website no longer takes an API key. API keys are optional and remain for devices and scripts.
  - Staff pages moved: the ward is at `/ui/ward`; people who open a staff page get a 403 page.
- **Personal API** under `/me` (status, history, alerts, readings, import, sample, export, deletes); its times carry a UTC offset.
- **Imports.** FreeStyle LibreView, Dexcom Clarity and generic CSV, with time zone, unit and date order (`dates=auto|dmy|mdy`). When a file's dates fit both orders, the order whose span is plausible and ends nearest to now wins, and the result says so.
  - Imports backfill: readings earlier than ones already stored are merged, and forecasts and alerts are recalculated from the earliest new reading. Previously, an import after a few manual readings added nothing.
  - A 48-hour sample trace (CC BY 4.0, see `glucorag/data/sample/README.md`) can be loaded into an empty account.
- **Settings:** `GLUCORAG_ALLOW_SIGNUP`, `GLUCORAG_COOKIE_SECURE`, `GLUCORAG_SESSION_DAYS`, `GLUCORAG_IMPORT_MAX_DAYS`.
- **Fixed:** signing in while the account was being deleted returned 500; it now returns 401.

## 0.3.0 — 2026-10-05
- **Dashboard redesign** in the Ambulatory Glucose Profile (AGP) report language, aimed at ward clinicians.
  - Patients are grouped into Needs attention, Not reporting, Warming up, Stable and No readings yet, so at-risk patients are no longer listed below sensor gaps.
  - Every patient row shows the current value, the trend arrow, and a range strip: the next hour's forecast band drawn across the five consensus glucose zones on a log scale.
  - The patient page leads with Now / In 30 min / In 60 min readings, an AGP-style percentile chart and a time-in-ranges bar.
  - The model page leads with the release verdict and the comparison against the paper.
  - Self-hosted Atkinson Hyperlegible Next with tabular numerals; drawn icons (lucide) replace Unicode glyphs.
  - Design records: `web/PRODUCT.md`, `web/DESIGN.md`, `docs/superpowers/specs/2026-10-05-dashboard-agp-redesign-design.md`.
- **API:** `GET /cohort/risk` rows gain three fields, added without changing existing ones:
  - `last_glucose_mg_dl`;
  - `trend_mg_dl_per_min` (over the latest sampling interval; null across a gap);
  - `forecast`: the latest fresh forecast reduced to the patient's own alert band (low and high quantiles plus the median, at each horizon).

## 0.2.0 — 2026-10-05
- **Monitoring website** (`web/`): React + TypeScript single-page app served by the API at `/ui/`.
  - Pages: cohort overview, patient detail with forecast fan chart, alert feed with CSV export, model/evaluation/release page, system health page.
  - Login with the API key, which is kept in session storage only.
- **API:** new `GET /model` and `GET /stats` for the dashboard; SPA serving with immutable asset caching; security headers (CSP, frame and nosniff) on every response.
- **Ops:**
  - multi-stage Docker build (Node stage builds the website);
  - `docker/compose.yaml`;
  - CI job for web lint, type-check, test and build;
  - the website ships inside the Python wheel.

## 0.1.0 — 2026-10-05
- **Data:**
  - ShanghaiDM and OhioT1DM loaders;
  - regular-grid resampling, causal imputation with a 60-min gap limit, clipping to the sensor range;
  - chronological splits per segment; normalizers fitted on training data only.
- **Model:** EPS-TFT (VSN, GRN/GLU, static covariate encoder, LSTM encoder and decoder, interpretable causal attention, 7-quantile head). Covariate-encoder outputs can be precomputed. Ablation switches.
- **Training:**
  - training CLI;
  - Optuna HyperBand tuner;
  - versioned registry with a SHA-256 weights check;
  - `shanghai-v1` trained, plus two ablation models.
- **Evaluation:**
  - RMSE, MAE, MAPE, gRMSE (Del Favero 2012);
  - LR, SVR, XGBoost, LSTM, N-BEATS, N-HiTS baselines;
  - Shapiro–Wilk and paired t-test;
  - 5-fold cross-individual CV;
  - VSN and attention explainability.
- **Runtime:**
  - `ForecastEngine` (parity with offline predictions);
  - ingest validation, window buffer, risk engine (quantile bands, gap guard, watchdog), alert de-duplication;
  - SQLite storage;
  - FastAPI service with API-key auth and Prometheus metrics;
  - dataset replay adapter.
- **In-silico:** predictive low-glucose suspend trial on simglucose, with CVGA.
- **Release:** gate CLI (integrity, accuracy, significance, parity, in-silico) and a promotion pointer `models/CURRENT`.
- **Ops:** CI workflow, pre-commit hooks, Docker image, model card, risk register.
