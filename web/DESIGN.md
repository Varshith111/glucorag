# GlucoRAG: design system

This describes what is built, for both the personal app and the clinician pages. Source of truth for
values: `src/styles/tokens.css` (tokens and browser surfaces) and `src/styles/app.css` (components,
class-based, at most one level of nesting).

## Direction: personal glucose instrument

The visual centre is a reading and the context around it, not a wall of dashboard metrics.
Inspired by Pramaan's “Survey Record” and CodeGraph's “Instrument”, warm paper and charcoal
replace the blue card shell. Source Serif 4 headings provide editorial hierarchy; JetBrains Mono
sets readings and timestamps; Atkinson Hyperlegible Next retains readable instructions and forms.
Hairline section boundaries replace floating, rounded panels. Blue remains an action/forecast
colour; clinical reds, greens and ambers retain their existing meanings.

Welcome pairs an editorial headline with a visibly labelled illustration. Today places the latest
reading, age, status and chart in one primary region; quieter supporting sections follow. History
gives its chart and time controls priority. Forms use generous spacing without turning every field
into a card. The staff view retains its dense operational rows and existing role-specific routes.

### Everyday view before analysis

Reference review (December 2026), based on published product walkthroughs rather than user testing:

| Reference | Presentation pattern | Application here |
|---|---|---|
| [Dexcom G7 walkthrough](https://www.dexcom.com/en-us/all-access/dexcom-cgm-explained/g7-walkthrough) | Current glucose, direction and graph first; Clarity summaries and event history separate | One prominent reading and a simple chart; supporting summaries below |
| [FreeStyle Libre 3](https://pro.freestyle.abbott/uk-en/freestyle-portfolio/digital-health-solutions/freestyle-libre-3-app.html) | Current glucose, trend arrow and recent history; deeper statistics in reports | History leads with the chart; statistics and report context are optional |
| [mySugr Logbook](https://www.mysugr.com/support/us/how-get-started-logbook-app) | Quick logging with optional fields; deeper statistics behind “See more” | Keep Add reading direct; disclose analysis only when requested |

The previous Today repeated the same reading and forecast in a readout, status sentence and
chart, alongside three quantile ribbons and evaluation text. The default now answers what the
latest reading is, which way it is moving, and what the near-term estimate is. It does not present
the research model as equivalent to these regulated products or claim a measured usability gain.
Demo identity, temporary-storage warnings, low/high and stale-data states remain visible.
Source/computation details live in workspace settings; forecast methodology, accuracy and all
horizons live under “Understand this forecast”. No model or alert thresholds change.

## Colour tokens

Light is the default; dark applies under `prefers-color-scheme: dark`.

### Shell and text

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ground` | #FAF8F4 | #0B0F13 | Page background |
| `--paper` | #FFFDFA | #10161B | Primary surface, inputs, chips |
| `--wash` | #F2EEE7 | #171E24 | Supporting regions, row hover, table heads, skeletons |
| `--rail` | #F2EEE7 | #0E1318 | Side rail, mobile top bar and notice |
| `--line` | #E0D9CE | #2B353D | Section and row boundaries |
| `--line-strong` | #BDB4A7 | #53616A | Input and button borders, axis lines |
| `--ink` | #1A242B | #E8EDF2 | Text and readings |
| `--ink-2` | #555E62 | #A4AFB6 | Secondary text, old values, axis labels |
| `--action` | #285C83 | #95BDE1 | Links, primary button, focus ring, caret |
| `--on-action` | #FFFFFF | #0B0F13 | Text on a filled action surface |

### Forecast ribbons

| Token | Light | Dark | Quantiles |
|---|---|---|---|
| `--p-outer` | #D6E4F4 | #1C324C | q0.02–q0.98 |
| `--p-mid` | #AFCAEA | #284A72 | q0.10–q0.90 |
| `--p-inner` | #5B8FCB | #4F86C8 | q0.25–q0.75; the strip's next-hour band |
| `--p-median` | #102C46 | #E6EDF5 | Median line, strip dot and tick |

### Glucose zones

Each zone has `--zone-<name>-fill` (strip baselines, bars, urgent chips), `-text` (text on paper,
at least 4.5:1) and `-tint` (chart and strip backgrounds). The zones are the only status palette.

| Zone (mg/dL) | Fill L / D | Text L / D | Tint L / D |
|---|---|---|---|
| Very low, under 54 | #8E1B1B / #E0605C | #7A1616 / #FF9A94 | #F7E3E3 / #271D29 |
| Low, 54–69 | #D7372A / #F07A6E | #B3261E / #FFA49B | #FCEAE7 / #29202B |
| Target, 70–180 | #3C9A55 / #5CC27A | #1E6B35 / #8FDCA6 | #E9F5EC / #132A2F |
| High, 181–250 | #F0C232 / #E8C24A | #7A5900 / #F2D27A | #FDF5D7 / #252823 |
| Very high, over 250 | #E8772E / #F09A5A | #9E430E / #FFB988 | #FCEADE / #272324 |

`--on-low-fill` (light #FFFFFF, dark #0B1625) and `--on-high-fill` (#0E2742 / #0B1625) set the text
on filled Urgent chips. In CSS, a `.zone-<key>` class exposes `--z-fill`, `--z-text` and `--z-tint`;
`.zt-<key>` colours text; `.tone-hypo` uses the low text colour, `.tone-hyper` the high text colour.

Classification (`src/lib/zones.ts`): very low `v < 54`, low `54 ≤ v < 70`, target `70 ≤ v ≤ 180`,
high `180 < v ≤ 250`, very high `v > 250`. Zone colour is display only. Alert wording always comes
from the backend's flags, so an exact 70 is coloured as target while a hypo alert may still fire.
In mmol/L the thresholds display as 3.0 / 3.9 / 10.0 / 13.9 (`src/lib/units.ts`); classification
always runs on mg/dL.

## Shape, depth, motion

- Radius 3px on controls, 4px on small supporting surfaces; primary sheets are square and
  separated by horizontal rules. Round step markers communicate setup progression.
- No sheet shadows. Supporting content uses spacing and section rules, not floating cards.
- Hover, toggles, disclosures and range-strip updates use 180 ms exponential ease-out
  (`--ease-out`). Chart lines and ribbons use Recharts' 650 ms ease-out geometry transitions,
  preserving the existing data, linear segments, gaps, axes and threshold rules.
- Reading values arrive with a 500 ms slide/fade (`cubic-bezier(0.16, 1, 0.3, 1)`).
  The formatted value keys the animation, so unchanged readings do not replay it. Never count
  through invented glucose values; status and safety colors update immediately.
- Charts animate only on screen with `prefers-reduced-motion: no-preference`. Reading motion
  uses the same media condition; stale values stay still. Reduced motion and print show final
  geometry and values without transitions. There is no perpetual simulated live movement.

## Type

- Atkinson Hyperlegible Next for body/forms; Source Serif 4 for h1/h2 and wordmark;
  JetBrains Mono for `.num`, readouts and statistics. All fonts are self-hosted, latin/latin-ext.
  Source Serif and JetBrains Mono OFL notices ship beside the fonts in `public/`.
- Scale (rem): 0.75 captions; 0.8125 meta; 0.875 rows; 1 body; 1.25 h2; 2 page headings.
  Today's current value scales from 3.75 to 5.5rem; Welcome's headline from 2.75 to 4.5rem.
- Serif headings use weight500; controls600; values600–700.
- Numbers are tabular. Readout values never split across lines; units may wrap independently.
- Sentence case throughout. Dates read "27 Jan 2022, 11:33"; times on the service's current day
  read "11:33".

## Browser surfaces

`::selection` uses `--p-mid`; `caret-color` is `--action`; `scrollbar-color` is `--line-strong`
on transparent; `:focus-visible` draws a 2px `--action` outline at 2px offset (inset on ward rows
and tab bar items); links underline at 0.18em only on hover and focus. `theme-color` follows the
rail colour in each scheme.

## Icons

`lucide-react` at stroke 1.75: 16px inline, 18px in navigation, always `currentColor` and
`aria-hidden` next to visible text. Trend arrows (`src/lib/trend.ts`, mg/dL per minute):

| Rate | Icon | Label |
|---|---|---|
| > 2 | ArrowUp | rising quickly |
| 1 to 2 | ArrowUpRight | rising |
| −1 to 1 | ArrowRight | steady |
| −2 to −1 | ArrowDownRight | falling |
| < −2 | ArrowDown | falling quickly |

Status icons: TriangleAlert (needs attention, zone text of the flag), WifiOff (not reporting),
Hourglass (warming up), CircleCheck (stable, target text), CircleDashed (no readings yet). Alert
types: TrendingUp (hyper), TrendingDown (hypo), WifiOff (data gap).

## The range strip

`RangeStrip` (`src/components/RangeStrip.tsx`) is the ward's signature: one inline SVG per row.

- Scale: `x = (ln v − ln 40) / (ln 400 − ln 40)`, clamped to [0, 1]. Geometry uses SVG percentages,
  so the strip fills any width without measuring.
- Track: five zone segments in `-tint`, each with a 2px `-fill` baseline so the zone reads on
  white, separated by 1px `--paper` gaps.
- Band: `min(low)` to `max(high)` of the next hour, in the patient's alert quantiles, 10px tall,
  `--p-inner` at 0.75 opacity, 2px corners.
- 60-min median: a 2px ink tick. Current value: an 8px ink dot with a paper outline, joined to the
  tick by a 1.5px ink line.
- Without a current forecast the track fades (tints 0.6, baselines 0.35) and the last value is a
  hollow dot.
- Sizes: `row` (28px tall, ward) and `compact` (20px).
- `role="img"` with a sentence label, e.g. "Now 248 mg/dL, high. Next hour forecast band 176 to
  246 mg/dL. 60-minute median 198 mg/dL." The strip itself carries no text; `ZoneLegend` explains
  it once per page (zones with thresholds, the dot, band and tick, and "Log scale").

## Components

- **Shell.** From 900px: a 240px `--rail` with the wordmark, role-specific nav (people: Today,
  History, Add data, Settings; clinicians: Ward, Alerts with an ink count badge of active alerts,
  Model and System under a "Clinical" heading, then Settings), the research notice, the account
  email and Sign out. The active item has a paper fill, action-blue text and an inset leading rule.
  The rail scrolls independently on short viewports. Below 900px: a top bar, research notice
  and fixed 64px bottom navigation with safe-area padding and a tinted active item.
- **Auth frame.** Sign-up and sign-in use a 32rem maximum-width white sheet, a quiet blue
  ground and a ruled wordmark/switch-link header. Setup and help use a wider sheet. Setup has
  a two-step progress list; help constrains prose to 70ch. Public pages have a skip link.
- **Page header.** h1 on the left; on the right the clock status ("Replay data" chip and "Data time
  …", or "Live"), "Updated hh:mm:ss" and an icon-only pause toggle (`aria-pressed`). Pausing is
  shared by every page until resumed.
- **Ward row.** One `<li>` holding one link, a grid of Patient, Now, Next hour (strip), Assessment
  and Alerts. Not-reporting rows show the last value in `--ink-2`. On phones it stacks: ID, type,
  value, trend and chip; then the strip; then the sentence.
- **Readout.** Now (2.75rem), In 30 min, In 60 min (2rem), coloured by zone text, with the band
  range under each forecast value and the trend under Now. Old values take `--ink-2`.
- **Forecast chart.** Zone tint bands behind, q0.02–0.98, q0.10–0.90 and q0.25–0.75 ribbons,
  a dashed median, readings in ink, 70 and 180 rules labelled at the right, and a dotted t0 rule
  labelled "Now" (or "Last forecast" when the patient is not reporting). Fewer ticks below 600px.
- **TimeInRanges.** A stacked bar of zone fills, percentages under segments of 3% and more, a legend
  listing every share, and the consensus targets as caption.
- **PriorityChip.** Urgent fills with the flag's zone colour (low fill for hypo, high fill for
  hyper, ink when neutral); Soon is outlined in the zone text colour; Watch is plain text.
- **States.** Skeleton blocks in the shape of the content (pulse off under reduced motion), errors
  that name the problem and the fix with a "Try again" button, and empty states that say what to
  do next.

### Personal app

- **Status sentence.** Show low/high risk, warmup and stale-data messages beside the readout.
  When already at a flagged threshold, say “At or below/above [threshold] now” rather than
  repeating the reading and 30-minute estimate. Retain urgency styling and other risk details.
  An in-range forecast does not add a second reassuring headline.
- **Today readout.** The latest reading, age and plain-language trend lead. Show one smaller
  30-minute estimate with a numeric estimated range. Hide numeric slope, the 60-minute readout
  and quantile terminology from this compact view. Stale data says “Last value” and has no
  current estimate. Full forecast horizons remain under “Understand this forecast”.
- **Today chart.** Last 3 hours plus next hour, one q0.10–q0.90 estimated range and dashed median.
  The ribbon is nominal model output, not a calibrated probability or guarantee. Missing range
  quantiles do not silently substitute another interval. The detailed disclosure retains all
  available ribbons, forecast table, methodology and actual matched accuracy evidence.
  Historical forecasts must not be labelled “Now”. Below: one coverage-qualified daily
  time-in-range summary and collapsed recent alerts; current risk is never hidden there.
- **History.** Chart, average, time in range and coverage appear first. More statistics,
  adjacent-week comparisons and populated daily notes are disclosures. “Create a report”
  reveals report provenance and evaluation, then “Print / Save PDF”. Printing also works
  directly: report context and detail sections appear, with synthetic/research identity before
  the chart. Closing print restores each disclosure's previous state.
- **Welcome.** A static 124 mg/dL example is explicitly labelled "Illustration, not live data".
  The solid measurement line and blue forecast fan have a plain-language caption. Separate website
  and Android paths preserve offline phone use; watch guidance distinguishes simulation from CGM data.
- **Add-data choices.** "Live from your phone" is a pale-blue connection region, with Get the
  phone app (`/help/phone`) and Connect a phone, which opens pairing in place. Import, manual
  entry and demo scenarios have separate explanations. The demo workspace has persistent synthetic
  labels and never replaces personal data. Add data retains keyboard tabs, adds a non-mutating
  import preview and batch undo, and supports contextual event notes.
- **Install help.** `/help/phone` and `/help/watch` are public routes in the setup frame with a
  Back link, numbered installation steps, and download/release fallbacks. Phone-only forecasting
  does not require a server. Watch guidance explicitly distinguishes simulated Watch computation,
  Phone computation and the phone-dependent source; a watch is not a glucose sensor.
- **Settings.** Profile, display units, alert sensitivity, devices, data and account have section
  jump links, shown only when the corresponding content exists. Each section has a title/help
  column and a control column on wide screens; both stack below 1100px. Destructive actions retain
  their explicit confirmation dialogs and account deletion still requires the password.
- **Connected devices.** A Settings section (`#devices`, both roles) listing each phone as a row
  between hairlines: the device name in 600, "Connected 6 Oct 2026. Last used 4 min ago." in
  `--ink-2`, and a quiet danger Disconnect button that opens the confirm dialog.
- **Drop zone.** A 1.5px dashed `--line-strong` box on `--wash` with a "Choose a file" button;
  dragging turns the border `--action` and the fill `--p-outer`; a chosen file makes the border
  solid and shows its name. Format help is a disclosure below the time zone, unit and date-order
  selects.
- **Import result.** A count list (rows read, added, already present, older than the import window,
  unusable rows, refused), each with the reason, and, when
  the file's dates fit both day-first and month-first, an `.import-note` on `--wash` saying which
  order was used and how to change it.
- **Radio cards.** Alert sensitivity as three bordered cards in a row (stacked on phones). The
  checked card gets an `--action` border, inset ring and `--wash` fill; each card shows what the
  setting does and a preview of the latest forecast's range with that setting.
- **Confirm dialog.** A modal `<dialog>` (`showModal`, backdrop) that names the exact consequence
  ("Delete 193 readings, all forecasts and alerts. Your account and settings stay."). The confirm
  button repeats the action and is ink-filled, since zone colours are reserved for glucose. Deleting
  the account requires the password and shows "This password is not correct." in the dialog.

### Responsive and interaction requirements

- Buttons, icon controls, form inputs, options, time-window segments and disclosures target a
  minimum 44px height. Existing keyboard navigation, focus rings, field associations and error
  announcements are preserved. A visible label remains beside each functional icon.
- The primary grid collapses before the chart becomes cramped; controls wrap, long account and
  file text can break, and mobile navigation reserves bottom space including the safe area.
- Dark mode uses dark-blue surfaces with the established clinical colors, not an inverted chart.
  Reduced-motion preference disables transitions and skeleton animation. All fonts and artwork
  remain self-hosted; the Welcome illustration is inline SVG, not an external request.
- Visual and functional acceptance is a real-browser check at narrow mobile and desktop sizes,
  in both color schemes, including empty, loading, error, warming, stale and urgent states.

## Do

- Let position and zone colour carry status; keep words for what the backend decided.
- Use one primary reading surface; use whitespace, rules and quieter regions for supporting content.
- Use the copy of the ward: Needs attention, Not reporting, Warming up, Stable, No readings yet;
  Urgent, Soon, Watch; "Hyper predicted in 15 min"; "No reading for 2 h 10 min". For people say
  "low" and "high", never "hypo" and "hyper".
- Show every glucose value in the user's unit: mmol/L with one decimal, mg/dL with none.
- Give every icon a visible word beside it, and every graphic a sentence for screen readers.

## Don't

- No wall of KPI cards or decorative status colors detached from actual glucose meaning.
- No Unicode glyphs or emoji as icons; no all-caps labels, kickers above headings, or meta strings
  joined with middle dots.
- No severity word "low" on clinician pages: it reads as low glucose. People see timing, not
  severity labels.
- No colour outside the tokens, and no zone colour for anything other than glucose status.
- No inline scripts, eval or external assets: the service's CSP blocks them.
