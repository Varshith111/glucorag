# Risk register (ISO 14971-style, research use)

**Status: RESEARCH USE ONLY — not a medical device, not cleared for clinical decisions.**
Any clinical deployment requires an IEC 62304 software lifecycle, a full ISO 14971 risk
management file, clinical validation, and regulatory clearance. Insulin-suspend logic
(`glucorag.sim`) exists only for simulation.

Severity: 1 negligible … 5 catastrophic. Probability: 1 improbable … 5 frequent.
Residual ratings assume the listed controls are in place.

| ID | Hazard / failure | Cause | Harm | S | P | Controls (implemented) | Residual |
|----|------------------|-------|------|---|---|------------------------|----------|
| R1 | Missed hypoglycaemia alert | Point forecast overestimates falling BG | Untreated hypo | 5 | 3 | Alert on lower quantile band (configurable), not the median; quantiles sorted before use; hypo threshold inclusive (≤ 70) | S5 P2 |
| R2 | Prediction from stale/insufficient data | CGM dropout, sensor warm-up | Wrong forecast | 4 | 4 | Gap guard: gaps > 60 min suspend prediction and raise `data_gap`; watchdog for silent sensors; causal imputation only for short gaps | S4 P2 |
| R3 | Train/serve skew | Different preprocessing online vs offline | Silent accuracy loss | 4 | 3 | Single `ForecastEngine` reusing training normalizers from the artifact; parity check vs dataset windows (< 0.005 mg/dL) | S4 P1 |
| R4 | Wrong or corrupted model loaded | Manual file edits, partial copy | Arbitrary output | 5 | 2 | Immutable versioned artifacts, SHA-256 weight check on load, model version pinned on every stored prediction | S5 P1 |
| R5 | Out-of-population use | Model applied to cohorts/sensors it was not trained on (e.g. 5-min sensors with 15-min model) | Degraded accuracy | 4 | 4 | Artifact pins dataset + sampling interval; model card states scope; engine requires matching interval | S4 P3 |
| R6 | Invalid sensor values | Spikes, non-numeric, out-of-range | Spurious alerts | 3 | 3 | Ingest validation; clipping to 40–400 mg/dL sensor range; non-finite rejected | S3 P2 |
| R7 | Alert fatigue or missing recorded events | Repeated warnings or suppressing alerts merely because a reading is already low/high | Alerts ignored or absent from history | 3 | 4 | Server records reading-threshold onsets separately from forecast warnings, including warm-up/gaps; continuous episodes are deduplicated, reentry uses a cooldown, and level-2 escalation has separate tracking. Forecasts retain the high margin and same-direction current-reading suppression. Stored events distinguish reading origin, value and timestamp from forecast estimates. Sensitivity changes forecast estimates, not reading thresholds; phone on-device forecast behavior is unchanged | S3 P2 |
| R8 | Data exposure | Unauthenticated access, one person seeing another's data, stolen session, logs with PHI | Privacy breach | 4 | 3 | Every route except `/healthz` authenticated (API key, or account session); people reach only `/me` (their own patient id, never client-supplied); staff routes need a clinician account created server-side; scrypt password hashes; session tokens stored only as SHA-256; HttpOnly `SameSite=Strict` cookie, plus same-origin `Origin` check on cookie writes; login throttling; strict CSP; export and full deletion available to every person; local inference only; data/ and models/ excluded from VCS | S4 P2 |
| R9 | Overfitting / optimistic evaluation | Leakage across splits | Overstated accuracy | 3 | 3 | Chronological per-series splits; normalizers fit on train only; val/test scored only on real (non-imputed) targets; cross-individual CV | S3 P1 |
| R10 | Forecast used to make treatment decisions | A person doses insulin or carbohydrate from the forecast | Hypo/hyperglycaemia | 5 | 3 | Research notice on every screen; acknowledgement required at sign-up; the forecast is shown as a band, not a single number; alert sensitivity explained in plain words; no dosing features | S5 P2 |
| R11 | Wrong units or times on import | mmol/L read as mg/dL, day/month swapped, wrong time zone | Nonsense forecasts | 4 | 3 | Unit detected from the header, then from value magnitude, and overridable; day/month resolved by the most contiguous reading; time zone sent from the browser and editable; import report shows format, unit, first/last time and every skipped count | S4 P2 |
| R12 | Stale or historic data read as current | An old export is imported | False reassurance | 4 | 3 | Status computed against wall-clock time; a past forecast is labelled with when it was made; no "now" claims without a reading inside the gap limit | S4 P1 |
| R13 | Stale data on the wrist read as current | Phone out of range, app asleep, server unreachable; a watch face shows the last value | False reassurance about a low | 4 | 3 | Every watch surface shows the reading's age (complication time-difference text, counted by the face itself) or time (tile); values grey and "No recent reading" after 15 min; a forecast is hidden an hour after it was made; "Forecast needs your GlucoRAG server" when the phone can't reach it; low/high countdowns count down live on the face; snapshots sent as urgent Data Layer items | S4 P2 |
| R14 | Readings stop without the user noticing | CGM app not set to broadcast to GlucoRAG; Samsung puts the phone app to sleep; standby buckets disable network | Missing forecasts and alerts | 3 | 3 | Source screen with exact Juggluco/xDrip+ settings and a live "Receiving…" check; checklist for Never sleeping apps, Unrestricted battery and notifications; the watch greys stale values; the phone's sync line says when the server was last reached and how many readings wait | S3 P2 |
| R15 | Token sent in clear text | Phone pointed at a plain-HTTP address outside the home network | Account takeover | 4 | 2 | `http://` accepted only for private LAN, link-local, loopback, Tailscale and `*.local` addresses (parsed without DNS); everything else must be `https://`; the API client refuses to be built for a rejected address | S4 P1 |
| R16 | Lost or stolen phone holds a long-lived token | Device token valid for a year | Someone reads or adds glucose data | 3 | 2 | Tokens stored only as SHA-256 on the server; Settings → Connected devices on the website disconnects a phone; sign-out on the phone revokes its token; app data excluded from backup | S3 P1 |
| R17 | Glucose data leaves the phone and watch | The Wear OS Data Layer routes items through Google Cloud when Bluetooth is unavailable | Privacy | 3 | 3 | End-to-end encrypted by the platform; documented in `android/README.md`; the snapshot carries readings and the forecast only, no name or email | S3 P3 |
| R18 | Fake readings from another app | Android doesn't tell a broadcast receiver who sent the broadcast | Wrong forecasts and alerts | 4 | 1 | Values outside 20–600 mg/dL and times more than 2 min ahead are dropped on the phone and the server; readings are thinned to one per ~5 min; documented as a known limit | S4 P1 |
| R19 | Someone else's phone joins the account | A pairing code or QR seen over the shoulder, in a screenshot or a photo; guessing codes | Someone reads or adds glucose data | 3 | 2 | Codes are made only from a signed-in browser session of a personal account (not with a device token); 40 random bits, single use, valid 10 min, a new code cancels the previous one; stored only as SHA-256; failed redemptions throttled per client address; a paired phone appears under Connected devices and can be disconnected | S3 P1 |
| R20 | Simulated readings taken for real ones | The phone's "Try with simulated readings" demo left on; its readings upload to the account and drive forecasts and alerts like a sensor's | False alarm, or false reassurance if someone reads the made-up trace as their glucose | 4 | 2 | Off by default; Today shows "Simulated readings, not from a sensor" with **Stop** while it runs; the source reads "Simulated" in Settings and on the Source screen; a Settings toggle; stops on sign-out, sign-in and pairing; documented in `android/README.md` | S4 P1 |
| R21 | Forecast accuracy drifts after release | New sensors, a different population, behaviour changes, a different sampling interval | Missed or false alerts | 4 | 3 | Every stored forecast is matched to the reading that arrives at its 30- and 60-min target (± half the sampling interval); `GET /model/accuracy` gives rolling 7- and 30-day RMSE/MAE and 50 %/80 % band coverage per model version and patient, with a daily series; the staff Model page warns when the served version's 7-day RMSE exceeds its test RMSE by more than 25 % (from 20 matched forecasts); each person's Today shows how close their 30-min forecast came over the last 7 days | S4 P2 |

## Educational self-care content

Overview and personal Alerts include general education sourced from CDC low-glucose treatment,
CDC glucose management/ketoacidosis guidance and NIDDK healthy-living guidance. This is not a
clinically validated decision-support feature or a clinician-reviewed treatment plan.

Risk: users may interpret contextual education as a personalized instruction, act on synthetic or
predicted values, delay emergency care, or change medication. Controls: explicit distinction
between recorded readings and forecasts; confirmation using a meter/CGM and the user's care plan;
synthetic-only educational framing; no current interpretation for unknown source, invalid/future
timestamps, server-stale readings or wall-clock age over 15 minutes; periodic local age updates
even while polling is paused. Historical alert rows never select the current guidance state.

Food first-aid instructions are conditional on a confirmed low, being awake and able to swallow;
children need their own plan. Emergency warning signs and unsafe-swallowing precautions are
visible without opening detail sections. Activity content does not recommend exercising away a
high or exercising with lows/ketones. No insulin or other medication dose changes are provided.
Sleep is not presented as acute treatment. Contact/report links do not claim a clinician has been
notified. Sources and lack of product-specific clinical review are disclosed in the UI.

Residual clinical risk remains unassessed; clinical review, usability evaluation and an appropriate
regulatory process are prerequisites to clinical use. The app cannot verify reported readings,
symptoms, active insulin, pregnancy, pediatric needs, comorbidities or an individual's care plan.
