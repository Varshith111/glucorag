# GlucoRAG (EPS-TFT)

This project forecasts blood glucose 15–60 minutes ahead, with uncertainty bands (quantiles). One Temporal Fusion Transformer serves the whole patient population. It reimplements the software side of Zhu et al., *IEEE TBioCAS* 18(2), 2024, following `GlucoRAG_Architecture.pdf`.

> **Research use only.** This is not a medical device. See `docs/RISK_REGISTER.md` and `docs/MODEL_CARD.md`.

## Start here

| Task | Guide |
|---|---|
| Run the website and API | [Setup](#setup) and [serving](#the-app-serving-accounts-and-the-website) |
| Develop the website | [Web README](web/README.md), [design](web/DESIGN.md) |
| Build or install the phone/watch apps | [Android README](android/README.md) |
| Understand model evidence and safety limits | [Model card](docs/MODEL_CARD.md), [risk register](docs/RISK_REGISTER.md) |
| Check a change before opening a PR | [Development checks](#development) |

### Repository areas

| Directory | Contents |
|---|---|
| `glucorag/` | Python API, storage, forecasting, training and data-processing source |
| `web/` | Website source and frontend checks; builds into ignored `glucorag/api/static/` |
| `android/` | Phone, Wear OS, shared rules and shared on-device inference |
| `tests/` | Python behavior and integration tests |
| `docker/`, `.github/workflows/` | Container definitions and automated checks |
| `docs/`, `reports/` | Safety/model documentation, design history and checked-in research results |
| `assets/`, root presentation files and `build_*.py` | Research presentation material, separate from runtime application code |

Local datasets (`data/`), trained server models (`models/`), databases, logs, virtual environments
and generated builds are not source files and must not be committed. Android's bundled inference
model and documented development signing key are intentional exceptions; never use that key for
production signing. Existing presentation files are retained rather than moved or deleted.

## Layout
| Package | Responsibility |
|---|---|
| `glucorag/data` | Loaders for ShanghaiDM and OhioT1DM, chronological splits, and the dataset pipeline (`load_dataset`, `make_windows`) |
| `glucorag/preprocess` | Regular time grid, causal imputation, normalizers, sliding windows |
| `glucorag/models/tft` | GLU, GRN, VSN, interpretable attention, quantile loss, `EPSTFT` |
| `glucorag/train` | Trainer, training CLI, Optuna HyperBand tuner |
| `glucorag/core` | Config, schemas, versioned model registry, SQLite storage, JSON logging |
| `glucorag/evaluate`, `glucorag/explain` | Metrics (RMSE/MAE/MAPE/gRMSE), 6 baselines, significance tests, cross-individual CV, VSN and attention importance |
| `glucorag/inference` | `ForecastEngine`: the same preprocessing as training, run on raw CGM history |
| `glucorag/ingest`, `features`, `risk`, `notify`, `service.py`, `api` | Runtime pipeline: ingest → window buffer → engine → risk → de-duplicated alerts → store → FastAPI |
| `glucorag/sim` | In-silico predictive low-glucose suspend trial (simglucose) with CVGA |
| `glucorag/release.py` | Release gates and model promotion |
| `glucorag/export`, `edge/` | ONNX export for the phone; C export and the CMSIS-DSP model for microcontrollers |

## Setup
```bash
uv venv
uv pip install -e ".[dev]"
source .venv/bin/activate
```

Python 3.12+ is required. Install Node.js 22 for the website and JDK 17 plus the Android SDK
for mobile development. Optional research tooling is installed separately:

```bash
uv pip install -e ".[sim,export]"  # simulator and ONNX export/parity checks
```

**Data:**
- **ShanghaiDM:** public. Download it from figshare (10.6084/m9.figshare.20444397) and extract it to `data/raw/shanghai`.
- **OhioT1DM:** needs a data use agreement. Pass the XML root plus a `patient_id,age,gender` CSV (`--ohio-profiles`).
- `data/` and `models/` are never committed.

## Workflow
```bash
# Train and register a versioned model (about 7 s per epoch on CPU)
glucorag-train --dataset shanghai --data-root data/raw/shanghai --version shanghai-v1
glucorag-tune  --dataset shanghai --data-root data/raw/shanghai --trials 30   # optional HyperBand search

# Evaluate: paper-style tables, baselines, significance, explainability; 5-fold cross-individual CV
glucorag-evaluate --artifact models/shanghai-v1 --data-root data/raw/shanghai --baselines \
    --out reports/shanghai-v1
glucorag-evaluate --artifact models/shanghai-v1 --data-root data/raw/shanghai --cv 5 \
    --out reports/shanghai-v1

# In-silico trial (10 virtual adults, 90 days, about 3.5 min with 10 workers)
glucorag-sim --artifact models/shanghai-v1 --days 90 --out reports/sim

# Release gates: integrity, accuracy, significance, serving parity, in-silico result.
# Promotion writes models/CURRENT.
glucorag-release --artifact models/shanghai-v1 --data-root data/raw/shanghai \
    --sim-report reports/sim/report.json
```

## The app: serving, accounts and the website
Build the website once (output goes to `glucorag/api/static/`), then start the server:
```bash
(cd web && npm ci && npm run build)
GLUCORAG_MODEL_PATH=models/shanghai-v1 GLUCORAG_SIM_REPORT=reports/sim/report.json uv run --no-sync python -m glucorag.api
# GLUCORAG_MODEL_PATH=models serves whichever version models/CURRENT names
```
Open **http://127.0.0.1:8000/ui/** and choose **Use the website** to create an account, or **Get the Android app** for phone-only use without an account or server. Each website account gets its own forecast:
1. **Sign up** with an email and a password of at least 10 characters, and confirm you understand it is a research prototype.
2. **About you:** diabetes type, age, sex and BMI (worked out from height and weight by default, or typed). These are the model's static inputs. Choose mg/dL or mmol/L.
3. **Add your data.** The recommended way is **Live from your phone**: get the phone app (**Get the phone app**, `/ui/help/phone`) and **Connect a phone** (the pairing QR opens right there). Or:
   - preview a FreeStyle LibreView, Dexcom Clarity or generic CSV export before saving (time zone, unit and date order are shown); **Undo this import** removes only that batch’s new readings and rebuilds forecasts;
   - open the isolated **Demo workspace** and load a 48-hour steady-day, after-meal-rise or overnight-low scenario; resetting it never deletes personal readings;
   - type readings in one at a time.

   Forecasts start after 2 hours of readings. Imports may include earlier readings than ones already there; forecasts and alerts are recalculated from the earliest new reading.
4. **Overview** leads with the latest reading, age, trend and coverage-qualified daily metrics. Choose 3/6/12/24-hour chart windows and 30/60-minute estimates. **Understand this forecast** reveals all horizons, nominal model ranges and matched accuracy evidence—not guaranteed probabilities. Workspace settings show source/computation details; demo and stale-data warnings remain visible. **Glucose trends** starts with the chart, average, time in range and coverage; expand **More statistics** or **Compare weeks** for deeper analysis. GMI requires 14 days of evidence and at least 70% estimated coverage. **Create a report**, then **Print / Save PDF**, includes the selected chart, sources, timestamps, annotations and limitations.
5. **Settings:** profile, alert sensitivity (standard, cautious or very cautious band), units, CSV export, password change, deleting readings, deleting the account (password required).
6. **Daily journal** records meals, exercise, sleep, symptoms and medication events. Notes appear alongside history for their selected period; they do not enter the forecast model or provide treatment advice. **Alerts** shows actual recorded alerts; **Devices** provides phone pairing, revocation and phone/watch guidance.

The browser selects `personal` or `demo` with `X-GlucoRAG-Workspace`; the server derives the owned dataset from the authenticated account. Phone bearer uploads remain personal-only. Provenance is stored with readings and included in CSV exports. Explicitly synthetic CSVs are refused in personal mode: switch to demo before importing them. Legacy readings have unknown provenance; do not interpret them as verified sensor readings.

**Clinician accounts** see the ward, patient, alert, model and system pages instead. Self-signup never creates them; an operator does:
```bash
glucorag-admin create-clinician nurse@ward.example   # prompts for the password
glucorag-admin list-users
glucorag-admin reset-password someone@example.com
```
A person who opens a staff page gets a 403 page.

**Sessions:** the website signs in with an HttpOnly, `SameSite=Strict` session cookie; only a SHA-256 of the session token is stored. Writes made with the cookie must come from the same origin. Failed logins are throttled at 5 per 15 min per email (in process memory, so per server process). Behind TLS, set `GLUCORAG_COOKIE_SECURE=true` if the proxy does not send `X-Forwarded-Proto: https`.

**Phones** sign in once and send the returned token as `Authorization: Bearer <token>` for a year. The easy way is a pairing code: on the website, Settings > Connected devices > **Connect a phone** shows a QR code and an 8-character code (`POST /me/pairing`, browser session of a personal account). The phone scans it (the QR is a `glucorag://pair?server=…&code=…` link carrying the server address) or types the code, and redeems it with `POST /auth/pair` (`{code, device}`). Codes are single use, expire after 10 minutes, are stored only as SHA-256 hashes, and a new code cancels the previous unused one; failed redemptions are throttled at 5 per 15 min per client address. The QR's server address is `GLUCORAG_PUBLIC_URL` when set; otherwise the address the browser used, except that `localhost` is replaced by this computer's LAN address (marked as a guess on the website). Phones can also sign in with `POST /auth/token` (`{email, password, device}`, personal accounts only, same throttle as login). Bearer requests need no `Origin` check; an invalid or revoked token is a 401 even if a cookie is also present (other `Authorization` schemes, e.g. from a Basic-auth proxy, are ignored). `GET /me/devices` lists signed-in phones and `DELETE /me/devices/{id}` signs one out; `POST /auth/logout` with the bearer header ends that phone's session.

**Devices and scripts** use API keys (`X-API-Key`), which are optional: set `GLUCORAG_API_KEYS` only if something should push readings without an account. To fill the ward with a recorded series:
```bash
GLUCORAG_API_KEY=change-me glucorag-replay data/raw/shanghai/Shanghai_T1DM/1001_0_20210730.xlsx \
    --url http://127.0.0.1:8000     # run the server with GLUCORAG_API_KEYS=change-me GLUCORAG_CLOCK=data
```
For frontend development: `cd web && npm run dev` (Vite on :5173, API proxied to :8000). See `web/README.md`.

**Endpoints:**
- Accounts: `POST /auth/register`, `/auth/login`, `/auth/token`, `/auth/pair`, `/auth/logout`, `/auth/password`; `GET /auth/me`
- Personal (session or device token): `GET /me`, `PUT /me/profile`, `GET /me/status`, `GET /me/accuracy` (median 30-min error over 7 days; null below 20 matched forecasts), `GET /me/history`, `GET /me/alerts?after_id=` (with `after_id`: only newer alerts, oldest first), `POST /me/readings`, `POST /me/readings/batch` (offset-aware times, up to `max_batch`), `POST /me/import?tz=&unit=&dates=` (CSV body), `POST /me/sample`, `GET /me/export`, `DELETE /me/readings`, `DELETE /me`, `GET /me/devices`, `DELETE /me/devices/{id}`, `POST /me/pairing` (browser session only)
- Staff (clinician session or API key): `POST /patients`, `POST /readings`, `GET /patients/{id}/forecast`, `GET /patients/{id}/history`, `GET /cohort/risk`, `GET /alerts`, `GET /export`, `GET /model`, `GET /model/accuracy` (live accuracy and drift warnings, below), `GET /stats`
- App downloads (public): `GET /downloads` (where to get the apps), `GET /download/phone.apk` and `/download/watch.apk` (when configured, `application/vnd.android.package-archive`)
- `GET /metrics` (Prometheus), `GET /healthz`, `/ui/` (website)

**Website alert history** includes two separate kinds of glucose events:
- **Recorded low/high:** a stored reading at or below 70 mg/dL or at or above 180 mg/dL. These are saved even during forecast warm-up or a data gap, independently of sensitivity. Entries show the reading time and value—not a claim that an old reading is current.
- **Forecast warning:** the selected model estimate crosses a limit within the next hour while the latest reading is not already beyond that limit. High forecasts also need to reach 190 mg/dL (the default 10 mg/dL margin); low forecasts have no extra margin. The phone's on-device forecast rule is unchanged.

Repeated readings in one continuous low/high episode do not create repeated events. A recovery
and same-direction reentry is subject to a default 30-minute cooldown. A first escalation to
≤54 or ≥250 mg/dL can create an additional event independently of the initial onset cooldown.
Recorded and predicted events have separate repeat tracking. Fast changes within the limits alone
do not create a separate rate-of-change alarm.

**Alert sensitivity** offers Standard warnings, More warnings and Most warnings. These check
progressively broader forecast estimates; they do not change low/high limits, readings, treatment
or personal targets. Broader estimates can produce additional false alarms, not validated risk
probabilities or guaranteed earlier warnings.

Existing historical records are not silently rewritten on upgrade. New readings and timeline
replay record these events; reload a synthetic demo scenario to regenerate its demonstration
history. Demo and personal histories remain isolated. This website is not an emergency service
and does not deliver background notifications when closed; keep the CGM's own alarms enabled.

**Live accuracy (drift):** each stored forecast is matched to the reading nearest its 30- and 60-minute target (within half the sampling interval; forecasts without one are left out). `GET /model/accuracy` returns rolling 7- and 30-day RMSE, MAE and 50 %/80 % band coverage for the cohort, each model version and each patient, a 30-day daily series with alert counts, and a warning when the served version's 7-day RMSE is more than 25 % above its evaluation's test RMSE. The staff Model page shows it.

Everything except `/healthz`, `/downloads`, `/download/*`, `/ui/`, register, login, token, pair and logout needs a session or an API key. `/me` times carry a UTC offset; staff routes use naive server-local times. All responses carry a strict CSP and other security headers.

**Main settings (`GLUCORAG_*`):**
- `MODEL_PATH`, `DB_PATH`, `SIM_REPORT`, `API_KEYS` (optional, comma-separated)
- `ALLOW_SIGNUP` (default true), `COOKIE_SECURE` (unset = only over HTTPS), `SESSION_DAYS` (14), `IMPORT_MAX_DAYS` (30: an import keeps the last N days of its file)
- `TEMPORARY_STORAGE` (default false), `STORAGE_NOTICE` (optional): disclose ephemeral hosting to signed-in users. The Render demo image sets `GLUCORAG_TEMPORARY_STORAGE=true`; this warning does not provide persistence or backups.
- `PUBLIC_URL` (optional): the address phones use to reach the server, put in pairing QR codes, e.g. `http://192.168.1.20:8000`
- `PHONE_APK`, `WATCH_APK` (optional): paths to the phone and watch app files, offered at `/download/phone.apk` and `/download/watch.apk` and linked from the website's help pages; unset = the help pages point to the project's GitHub releases
- `CLOCK` (`wall` or `data`)
- `HYPO_QUANTILE` (default 0.25), `HYPER_QUANTILE` (default 0.75): the ward default; each person's sensitivity setting overrides them for their own alerts
- `HYPO_MG_DL` (≤ 70), `HYPER_MG_DL` (≥ 180)
- `DATA_GAP_MIN` (60), `ALERT_COOLDOWN_MIN` (30)

**Docker** (builds the website and the server into one image):
```bash
docker compose -f docker/compose.yaml up --build
# then open http://localhost:8000/ui/ ; GLUCORAG_ALLOW_SIGNUP=false closes self-signup
```

**Render free-demo packaging:** `docker/Dockerfile.render` builds the website, CPU inference service
and APK download endpoints. Use an allowlisted build directory containing `web/` (without
`node_modules`), `glucorag/` (without caches/static output), `pyproject.toml`, `README.md`,
`models/shanghai-v1/`, `reports/sim/report.json`, and `installers/` copied from
`dist/installers/`; copy the Render Dockerfile there as `Dockerfile`. Do not upload local
databases, raw datasets, `.env` files or signing keys. Route HTTPS to port8000, set the health
check to `/healthz`, and set `GLUCORAG_PUBLIC_URL` to the assigned HTTPS origin.
Secure cookies are enabled. The free service has no persistent disk: accounts and readings
can disappear on restart/redeploy, and idle instances may sleep. Use synthetic data only.
The `glucorag-phone-demo.apk` and `glucorag-wear-demo.apk` installers use the shared development
certificate for sideloaded demonstrations, not production distribution; checksums accompany them.

Live mentor demo: https://glucorag-mentor-demo.onrender.com/ui/
Phone installer: https://glucorag-mentor-demo.onrender.com/download/phone.apk
Wear OS installer: https://glucorag-mentor-demo.onrender.com/download/watch.apk
Render service `srv-dc600p56e07s73cberfg` uses the isolated
`deploy/render-demo-20261129` branch (deployment commit `96f60f6`), with automatic deploys disabled.
Verified public signup, profile setup, sample-data forecasting, health and APK checksums.

## Phone and watch (Wear OS)
The **phone app** receives readings live from Juggluco or xDrip+ and computes forecasts and alerts
on the phone. Choose **Use on this phone only** for offline use without an account or server.
The **watch app** can compute forecasts locally from clearly labelled **simulated readings** without
the phone app running. Open **Watch settings**, save your profile, then **Start simulation**.
**Compute on Phone** delegates that simulation to a reachable paired phone; **Compute on Watch**
returns it to the watch. The watch delivers simulation alerts in both modes. **Use phone-fed source**
instead displays the phone's personal forecast through complications, a tile and the app.
This is not standalone CGM acquisition: the Galaxy Watch4 Classic's built-in sensors cannot
measure glucose, and a real sensor-to-watch integration has not been verified. Initial watch
provisioning/pairing may still require a phone. See `android/README.md` for mode and battery limits.
To also see readings on the website, run a server on your home network
(`GLUCORAG_HOST=0.0.0.0 glucorag-serve`), then open Settings > Connected devices >
Connect a phone on the website and scan the QR code with the phone app. The website's help pages
(`/ui/help/phone`, `/ui/help/watch`) walk through getting and installing both apps. Build,
install and set-up steps: `android/README.md`.

## On a microcontroller (C, CMSIS-DSP)
`glucorag-export-c` writes a model as C source; `edge/` runs it with CMSIS-DSP on a Cortex-M4F,
the paper's nRF52832. With `shanghai-d24` (hidden size 24) the C model is within 0.0002 mg/dL of
PyTorch on 200 test windows, also on an emulated Cortex-M4F, and the firmware image needs
170 KB of flash and about 7.4 KB of RAM (paper: 282.4 KB and 14.7 KB). Run time and power are not
measured. See `edge/README.md`.

## Results (`shanghai-v1`, ShanghaiDM test split)
- **RMSE:** 12.04 ± 3.02 mg/dL at 30 min and 21.21 ± 6.01 at 60 min. The paper reports 12.7 ± 3.8 and 21.7 ± 6.9.
- **Significance:** the gain over the next-best baseline (LSTM) is not statistically significant.
- **In-silico predictive suspend:** time below 70 mg/dL drops from 4.6% to 3.6%.

Full results: `docs/MODEL_CARD.md`, `reports/`.

## Development

Run these from the repository root after installing the development dependencies above.
`uv run --no-sync` uses the existing environment; it does not install missing tools.

### Python

```bash
uv run --no-sync ruff check .
uv run --no-sync pyright
uv run --no-sync pytest -q
```

Simulator/export tests need the optional `sim,export` dependencies; without them those modules
are skipped. CI installs these extras. Comparison against the local trained Shanghai artifact
also requires `models/shanghai-v1/`; that private artifact is not committed. Simulator reports
need at least one full day (`--days 1`). Do not suppress diagnostics to make CI green.

### Website

```bash
cd web
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

### Android and Wear OS

With JDK 17 and the SDK configured as described in [android/README.md](android/README.md):

```bash
cd android
./gradlew :shared:testDebugUnitTest :inference:testDebugUnitTest \
  :phone:testDebugUnitTest :wear:testDebugUnitTest \
  :phone:lintDebug :wear:lintDebug :phone:assembleDebug :wear:assembleDebug
```

### Container

With Docker running, from the repository root:

```bash
docker build -f docker/Dockerfile -t glucorag:local .
```

The standard image mounts model artifacts at runtime; Render packaging uses the separate,
allowlisted staging process documented above. Do not remove the root exclusions for private
data/models simply to build the Render image from a developer checkout.

CI is in [`.github/workflows/ci.yml`](.github/workflows/ci.yml); pre-commit hooks are in
`.pre-commit-config.yaml`. Checks run for open pull requests and pushes to `main`. After a PR is
merged, create a new branch and PR for further work—pushing to the old branch does not update
`main` or reopen the merged PR.
