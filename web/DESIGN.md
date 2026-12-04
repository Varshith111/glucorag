# GlucoRAG: design system

## Direction

A calm healthcare workspace: teal actions, pale canvas, white panels and restrained borders. DM Sans carries body text; Manrope carries headings. Keep the current glucose reading prominent without duplicating it in the forecast card. Preserve the distinction between measured readings and estimated future values.

The active theme is loaded after base styles in `src/main.tsx`. The overview has its own scoped layout stylesheet. Existing form, chart, report and clinical components retain their behavioral contracts. The workspace stays light regardless of operating-system appearance.

## Structure

- Desktop: 236px sidebar, breadcrumb/account header, real workspace identity, and main content.
- Mobile: native expandable navigation with all routes reachable; chart and forecast stack vertically.
- Overview: current reading, time in range, average and variability cards; coverage qualification; chart left and forecast right. Chart windows are 3/6/12/24 hours; forecast horizons are 30/60 minutes.
- History: chart and basic summaries first; detailed statistics, comparisons and reports on demand.
- Dedicated personal Alerts, Daily journal, Devices and Help & research routes. Staff routes retain role gating.
- Forms retain validation, explicit errors and destructive confirmations. No hardcoded patient identity, fixed sample date or client-generated forecast fallback.

## Data and safety hierarchy

Synthetic identity, stale readings, warmup and current low/high risk remain visible. Do not present a stale forecast as current. The journal provides context only; it does not affect inference. Device registration does not establish a live sensor connection.

Statistics disclose evidence coverage and missing data. The 70–180 mg/dL statistical band is explicitly labelled and must not be confused with configurable alert thresholds. GMI requires adequate evidence; week comparisons withhold changes when evidence is insufficient.

Forecast ribbons are nominal model quantiles, not validated probabilities or guarantees. Full horizons, methodology and actual matched accuracy evidence are optional disclosures rather than default dashboard prose. Research notices must not be hidden by the new visual hierarchy.

“What you can do next” provides source-linked general education on Overview and personal Alerts.
It is not generated treatment advice. Detailed food/activity/symptom/sleep/medication/clinician
topics are disclosed on demand; emergency warning signs remain visible. Historical alerts never
select current guidance. Synthetic data receives educational-only context; unknown provenance,
future/invalid timestamps and readings older than 15 minutes cannot select recorded-reading
guidance. A local clock expires that context even if polling is paused. A prediction is not a
confirmed low/high and never authorizes sugar, exercise or medication changes. Content requires
clinical review before any patient-facing clinical deployment.

## Motion and accessibility

Chart lines and ribbons use 650ms ease-out geometry transitions. Reading values use a 500ms slide/fade, keyed by the formatted value; unchanged values do not replay motion. Never count through invented glucose values. Status and safety colors update immediately.

Animation is enabled only on screen with `prefers-reduced-motion: no-preference`. Reduced motion and print show final values and paths. Stale reading values remain still. No perpetual simulated live movement.

Maintain visible focus, labelled controls, semantic headings, native disclosures/dialogs and approximately 44px primary control targets. Avoid page-wide horizontal overflow; tables may scroll within their own containers. Glucose units must remain legible with their values.

## Print

Reports begin with synthetic/research identity, then selected period, source inventory, model and chart. Print includes statistical and evaluation limitations even when screen disclosures are closed; disclosure states restore afterward. Application navigation and controls are excluded. Verify actual PDF pages, not merely the existence of an SVG element.

## Reference research

These references inform information hierarchy, not clinical equivalence or a claimed usability-study result:

- [Dexcom G7 walkthrough](https://www.dexcom.com/en-us/all-access/dexcom-cgm-explained/g7-walkthrough): current glucose, direction and graph before deeper summaries.
- [FreeStyle Libre 3](https://pro.freestyle.abbott/uk-en/freestyle-portfolio/digital-health-solutions/freestyle-libre-3-app.html): current state and recent history, with deeper statistics in reports.
- [mySugr Logbook](https://www.mysugr.com/support/us/how-get-started-logbook-app): quick logging and optional deeper statistics.

## Verification

Run lint, TypeScript, frontend tests and the production build, then exercise the built site against the actual API/model. Check desktop/mobile navigation, account setup, personal/demo isolation, manual entry, CSV preview/save/undo, journal persistence, pairing controls, unit changes, chart controls, stale states and printed reports. Synthetic browser demonstrations do not establish clinical accuracy or physical device connectivity.
