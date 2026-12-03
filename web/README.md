# GlucoRAG (web)

The GlucoRAG website: people sign up, add their glucose readings and see the next hour forecast;
clinicians see the ward. **Research prototype. Not a medical device.** Vite + React 18 +
TypeScript; charts with Recharts, icons from `lucide-react`, data fetching and polling with TanStack
Query. The production build is served by the FastAPI app under `/ui/`. Product context lives in
`PRODUCT.md`, the visual system in `DESIGN.md`, and the personal-app behavior spec in
`../docs/superpowers/specs/2026-10-05-glucorag-personal-app-design.md`. The current website uses
a teal-and-white workspace with DM Sans body text and Manrope headings.

## Commands

```sh
npm ci            # install exactly what package-lock.json pins
npm run dev       # http://localhost:5173/ui/ (API paths proxied to http://127.0.0.1:8000)
npm run lint      # eslint (flat config, typescript-eslint, react-hooks)
npm run typecheck # tsc -b (strict)
npm test          # vitest run (jsdom)
npm run build     # tsc -b && vite build → ../glucorag/api/static (index.html + hashed assets/)
```

`GLUCORAG_BACKEND=http://127.0.0.1:8765 npm run dev` points the dev proxy at another backend.

## Sign-in

The app authenticates with the server's HttpOnly session cookie (`credentials: 'same-origin'`); no
token is ever held in JavaScript or browser storage. A 401 from any request clears cached data and
goes to sign-in with "Your session ended. Sign in again." The router gates routes by role: people
reach the personal pages, clinicians the staff pages, and anyone else sees a 403 page.

## Routes

| Route | Who | Shows |
|---|---|---|
| `/welcome`, `/signup`, `/signin` | Signed out | What it does, the research notice; account forms (the sign-up acknowledgement is required) |
| `/setup`, `/setup/data` | Person | About you (diabetes type, age, sex, BMI or height and weight, units); then Import, Try sample data, Enter readings or Live from your phone |
| `/help/phone`, `/help/watch` | Public | Android installation, offline phone use, optional website connection, and watch source/computation limits |
| `/` | Person | Overview: current reading and coverage-qualified metrics, 3/6/12/24h chart, selectable 30/60-minute forecast, optional accuracy detail |
| `/history` | Person | Chart and everyday summary first; optional detailed statistics, comparisons, notes and mentor report |
| `/add` | Person | Manual entry; import preview, commit and batch undo; phone pairing; isolated demo scenarios |
| `/journal` | Person | Server-persisted daily context and confirmed note removal |
| `/notifications` | Person | Actual recorded forecast and data-gap alerts |
| `/devices` | Person | Connected phones, pairing codes, revocation and phone/watch setup guidance |
| `/research` | Both | Forecast interpretation, research limits and help |
| `/settings` | Both | Profile, alert sensitivity, units, export, delete readings, connected devices (`#devices`, disconnect a phone), password, delete account |
| `/ward`, `/patients/:id`, `/alerts`, `/model`, `/system` | Clinician | The ward with range strips, patient detail, alert feed with CSV export, release verdict, service health |

A person without a profile is sent to `/setup`; one without readings sees the add-data choices on
Today. Today and History refresh every 30 s, staff pages every 15 s; the pause toggle in the page
header stops refreshing everywhere.

## Presentation

- Teal actions, a pale canvas and rounded white panels retain clinical zone colors and forecast
  meanings. The workspace stays light regardless of the operating-system theme.
- Self-hosted DM Sans body text and Manrope headings. Overview places its chart beside the
  forecast card, with the current reading shown once and statistical coverage explicitly qualified.
- Welcome's forecast is a static illustration labelled **not live data**. Synthetic scenarios live in a separate server-owned demo workspace; provenance persists with readings and exports. Switching workspaces reloads the app to discard cached data and pending page state.
- Today keeps demo identity and stale/low/high warnings visible, without repeating a normal
  forecast in an extra status banner. “Understand this forecast” reveals methodology, evaluation,
  all horizons and the full ribbon chart. Workspace settings hold source/computation details.
- History's “Create a report” reveals context and Print / Save PDF. Direct browser printing also
  includes provenance, synthetic/research labels, all statistics and limitations; hidden screen
  disclosures are expanded for print and restored afterward. See `DESIGN.md` for reference research.
- Desktop uses a 236px rail; mobile uses an expandable menu with every destination reachable.
  Primary controls target 44px, focus is visible, setup has a two-step progress indicator, and
  Settings retains section jump links, validation and destructive confirmations.
- Phone forecasting can work offline without a website account. Website synchronization is optional.
  Watch-local forecasting currently uses explicitly simulated history; the watch's built-in health
  sensors do not measure glucose. Phone-fed readings and Phone computation still depend on the phone.
  Device setup and installation may require a phone or computer. See the public help pages for steps.

## Integration verification

From `web/`, run `npm run lint && npm run typecheck && npm test && npm run build` after edits settle.
The build writes the FastAPI static directory. Use an isolated backend/database for browser checks:

1. At 1440px, 390px and 320px widths, inspect Welcome, signup/sign-in, both setup steps and both
   help routes in light and dark themes. Check keyboard focus, reduced motion and horizontal overflow.
2. Create a fresh account, complete its profile, load sample data, then inspect Today and History.
   Switch every history window and glucose unit; confirm sample attribution and chart labels.
3. Check empty, warming, stale, loading and request-error states. Old imports must never say their
   historical forecast is current. Confirm urgent status still uses the appropriate glucose zone.
4. Exercise manual entry, import validation/options/results, pairing controls, Settings anchors,
   profile/sensitivity saves, export and destructive-confirmation cancellation. Review staff
   pages under a clinician account, including narrow layouts and role-gated navigation.
5. Inspect browser console/network failures and capture new screenshots. Existing screenshots are
   historical evidence, not verification of this redesign.

## Notes

- Units: every value, axis, threshold label and input follows the user's unit (stored per user).
  mmol/L shows one decimal and mg/dL none; mg/dL = mmol/L × 18.0182 (`src/lib/units.ts`). Body
  measures follow the locale's region (cm/kg or ft-in/lb), independent of the glucose unit.
- Times: `/me` times carry a UTC offset and show in the browser's time zone. Staff event times are
  naive server-local wall-clock strings, shown as written (`src/lib/time.ts`). With
  `GLUCORAG_CLOCK=data` (replay) the staff header shows "Replay data" and the data time.
- Imports are previewed before saving, with interpreted dates, units and duplicates shown. Changing file/options invalidates the preview. Ambiguous auto-detected dates require an explicit order. Batch undo preserves pre-existing duplicates and refreshes derived results.
- GMI requires 14 days of evidence and at least 70% estimated coverage. Cadence is inferred from regular reading gaps, not the forecast model interval. Week comparisons use adjacent, nonoverlapping seven-day windows and withhold deltas for insufficient evidence.
- History’s Print / Save PDF uses browser printing with synthetic provenance, chart, selected-period events and evaluation limitations. Events provide context only, not model features or dosing advice.
- The page is built for the service's CSP (`script-src 'self'`, `connect-src 'self'`,
  `font-src 'self'`): no inline scripts, no eval, no external fonts or CDNs. Fonts are bundled locally.
- Pure logic (zones, units, BMI, status wording, warm-up time, statistics, time zones, access
  rules, trend arrows, time in ranges, ward sections, forecast envelope, priorities) lives in
  `src/lib/` with Vitest tests.
- `screenshots/` contains earlier browser-smoke captures at 1440×900 and 390×844 in light and dark,
  including empty, warming, stale, import and confirmation-dialog states. They predate the current
  glucose-first redesign; refresh them only after exercising the real application.
