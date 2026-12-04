import { Activity, CalendarDays, ChartNoAxesCombined, Clock3, NotebookPen, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe, useMeAccuracy, useMeAlerts, useMeHistory, useMeStatus } from '../api/hooks';
import type { MeAccuracy, MeHistory, MeInfo, MeStatus, StoredAlert, Unit } from '../api/types';
import { AddDataChoices } from '../components/AddDataChoices';
import { GlucoseFigure } from '../components/GlucoseFigure';
import { GlucoseGuidance } from '../components/GlucoseGuidance';
import { ForecastTable } from '../components/ForecastTable';
import { ForecastExplanation } from '../components/ForecastExplanation';
import { PageHeader } from '../components/PageHeader';
import { PersonAlerts } from '../components/PersonAlerts';
import { TrendIcon } from '../components/Trend';
import { ErrorState, Skeleton } from '../components/States';
import { StatusIcon } from '../components/StatusIcon';
import { ICON } from '../components/icon';
import { useRefresh } from '../components/refresh';
import { todayMode } from '../lib/access';
import { accuracyLine } from '../lib/accuracy';
import { bandAt } from '../lib/envelope';
import { buildFan, mergeChartRows, readingSeries } from '../lib/forecast';
import { noForecastDetail, personStatus, type PersonStatus } from '../lib/personStatus';
import { summarizeWindow } from '../lib/stats';
import { HOUR, formatDateTime, formatElapsed, formatWhen, parseApiTime, tryParseApiTime } from '../lib/time';
import { formatGlucose } from '../lib/units';
import { fmtNumber } from '../lib/format';
import { warmup } from '../lib/warmup';
import '../styles/insights.css';
import '../styles/v2-overview.css';

const HISTORY_HOURS = [3, 6, 12, 24] as const;
const FORECAST_MINUTES = [30, 60] as const;
const ALERTS_SHOWN = 3;

function ago(minutes: number | null): string {
  if (minutes === null) return '';
  return minutes < 1 ? 'just now' : `${formatElapsed(minutes)} ago`;
}

/** The answer: one sentence, then why. */
function StatusSentence({ p, s, warmText, unit }: { p: PersonStatus; s: MeStatus; warmText: string | null; unit: Unit }) {
  const first = p.flags[0];
  // The value's own side when no flag fired (out of range now, no low or high likely).
  const side = first?.type ?? (p.kind === 'high' ? 'hyper' : p.kind === 'low' ? 'hypo' : undefined);
  const tone = side ? `tone-${side}` : p.kind === 'in_range' ? 'status-ok' : 'tone-neutral';
  const value = s.status.last_glucose_mg_dl;
  const lowNow = !s.status.stale && value !== null && value <= s.model.hypo_mg_dl;
  const highNow = !s.status.stale && value !== null && value >= s.model.hyper_mg_dl;
  const currentSide = lowNow ? 'hypo' : highNow ? 'hyper' : undefined;
  const headline = currentSide && (!first || first.type === currentSide)
    ? `${lowNow ? 'At or below' : 'At or above'} ${formatGlucose(lowNow ? s.model.hypo_mg_dl : s.model.hyper_mg_dl, unit)} ${unit} now.`
    : p.sentence;
  return (
    <div className="status-block">
      <h2 className={`status-sentence ${tone}${p.urgent ? ' is-urgent' : ''}`}>
        <StatusIcon status={side ? 'at_risk' : s.status.status} risk={side} />
        <span>{headline}</span>
      </h2>
      {p.details.length ? (
        <ul className="status-detail">
          {p.details.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      ) : null}
      {warmText ? <p className="status-detail">{warmText}</p> : null}
    </div>
  );
}

interface Ready {
  me: MeInfo;
  s: MeStatus;
  history: MeHistory;
  alerts: StoredAlert[] | undefined;
  alertsError: unknown;
  retryAlerts: () => void;
  /** Absent while loading or when it failed: the line is simply not shown. */
  accuracy: MeAccuracy | undefined;
}

function TodayContent({ me, s, history, alerts, alertsError, retryAlerts, accuracy }: Ready) {
  const unit = me.unit;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [chartHours, setChartHours] = useState<number>(6);
  const [forecastMinutes, setForecastMinutes] = useState<number>(30);
  const row = s.status;
  const p = personStatus(s, unit);
  const now = tryParseApiTime(s.now);
  const accuracyText = accuracy ? accuracyLine({
    ...accuracy,
    workspace: accuracy.workspace ?? me.workspace,
    provenance: accuracy.provenance ?? me.provenance,
  }, unit) : null;

  const view = useMemo(() => {
    const readings = history.readings.map((r) => ({ t: parseApiTime(r.timestamp), v: r.glucose_mg_dl }));
    const last = tryParseApiTime(row.last_reading);
    const warm = warmup(
      readings.map((r) => r.t),
      { interval_min: s.model.interval_min, lookback_min: s.model.lookback_min, data_gap_min: s.model.data_gap_min },
    );
    // Historical forecasts stay visibly dated; only fresh forecasts feed the look-ahead card.
    const showFan = Boolean(s.prediction) && (s.fresh || p.pastForecast);
    const series = readingSeries(history.readings, s.model.data_gap_min);
    const t0 = showFan && s.prediction ? parseApiTime(s.prediction.t0) : null;
    const atT0 = t0 !== null ? series.find((r) => r.t === t0)?.glucose : null;
    const fan = showFan && s.prediction ? buildFan(s.prediction, atT0) : [];
    const end = Math.max(last ?? 0, fan[fan.length - 1]?.t ?? 0);
    const start = (last ?? end) - chartHours * HOUR;
    const lastEpoch = row.last_reading ? Date.parse(row.last_reading) : NaN;
    const summary = Number.isFinite(lastEpoch)
      ? summarizeWindow(history.readings.map((r) => ({ t: Date.parse(r.timestamp), v: r.glucose_mg_dl })), lastEpoch - 24 * HOUR, lastEpoch)
      : null;
    return { rows: mergeChartRows(series.filter((r) => r.t >= start), fan), start, end, t0, fan: fan.length > 0, summary, warm, last };
  }, [history, row.last_reading, s, p.pastForecast, chartHours]);

  const warmText = noForecastDetail(p, s, view.warm);
  const t0Label = view.t0 === null ? '' : `Forecast made at ${formatWhen(view.t0, now)}`;
  const chartSummary =
    `Chart of your readings over the ${chartHours} hours to ${formatWhen(view.last, now)}` +
    (view.fan ? `, and the forecast for the hour after ${formatWhen(view.t0, now)}.` : '. No forecast is drawn.');
  const band = s.fresh && !row.stale ? row.forecast : null;
  const forecast = band ? bandAt(band, forecastMinutes) : null;
  const current = row.last_glucose_mg_dl === null ? '—' : formatGlucose(row.last_glucose_mg_dl, unit);
  const estimate = forecast ? formatGlucose(forecast.median, unit) : '—';
  const summary = view.summary;
  const stats = summary?.stats;
  const source = me.provenance?.latest_source ?? history.readings[history.readings.length - 1]?.source;
  const synthetic = me.workspace === 'demo' || me.provenance?.synthetic;
  const currentTone = row.stale ? 'is-stale' : row.last_glucose_mg_dl !== null && row.last_glucose_mg_dl <= s.model.hypo_mg_dl
    ? 'is-low' : row.last_glucose_mg_dl !== null && row.last_glucose_mg_dl >= s.model.hyper_mg_dl ? 'is-high' : '';

  return (
    <div className="v2-overview">
      <div className="overview-date-row">
        <span><CalendarDays {...ICON} />Latest reading: {formatDateTime(view.last)}</span>
        <span className="overview-source">{synthetic ? 'Synthetic demo data' : 'Your recorded data'}{source ? ` · ${source}` : ''}</span>
      </div>

      {p.kind !== 'in_range' ? (
        <section className={`overview-warning ${currentTone}`} aria-label="Reading and forecast status">
          <StatusSentence p={p} s={s} warmText={warmText} unit={unit} />
        </section>
      ) : null}

      <div className="overview-metrics" aria-label="Latest reading and 24-hour summary">
        <section className={`overview-metric overview-current ${currentTone}`} aria-labelledby="current-heading">
          <h2 id="current-heading"><Activity {...ICON} />{row.stale ? 'Last reading' : 'Current reading'}</h2>
          <div className="overview-metric-value">
            <span key={`${unit}:${current}`} className={row.stale ? undefined : 'readout-digits'}>{current}</span>
            <span className="overview-unit">{unit}</span>
            {!row.stale ? <TrendIcon rate={row.trend_mg_dl_per_min} /> : null}
          </div>
          <p>{row.stale ? 'Not current · ' : ''}{formatWhen(view.last, now)}{row.minutes_since_last !== null ? ` · ${ago(row.minutes_since_last)}` : ''}</p>
        </section>
        <section className="overview-metric" aria-labelledby="tir-heading">
          <h2 id="tir-heading"><Clock3 {...ICON} />Time in range</h2>
          <div className="overview-metric-value">{summary?.inRangePercent != null ? <>{fmtNumber(summary.inRangePercent, 0)}<span className="overview-unit">%</span></> : '—'}</div>
          <p>{summary?.inRangePercent != null ? 'Of recorded time' : 'Regular readings needed'} · {formatGlucose(70, unit)}–{formatGlucose(180, unit)} {unit}</p>
        </section>
        <section className="overview-metric" aria-labelledby="average-heading">
          <h2 id="average-heading"><ChartNoAxesCombined {...ICON} />Average glucose</h2>
          <div className="overview-metric-value">{stats ? formatGlucose(stats.mean, unit) : '—'}<span className="overview-unit">{unit}</span></div>
          <p>{stats ? `Based on ${fmtNumber(stats.count, 0)} readings` : 'No readings in this window'}</p>
        </section>
        <section className="overview-metric" aria-labelledby="variability-heading">
          <h2 id="variability-heading"><Activity {...ICON} />Glucose variability</h2>
          <div className="overview-metric-value">{stats?.cv != null ? <>{fmtNumber(stats.cv, 1)}<span className="overview-unit">%</span></> : '—'}</div>
          <p>{stats?.cv != null ? 'Coefficient of variation' : 'At least two readings needed'}</p>
        </section>
      </div>
      <p className="overview-coverage">
        Summary covers the 24 hours ending {formatDateTime(view.last)}.
        {' '}{summary?.coverage != null ? `${fmtNumber(summary.supportedMinutes / 60, 1)} of 24 hours covered (${fmtNumber(summary.coverage, 0)}%). Gaps are not counted.` : 'Coverage and time in range are unavailable until a regular reading cadence can be established.'}
        {' '}Average and variability are reading-weighted, not time-weighted.
      </p>

      <div className="overview-main-grid">
        <section className="overview-card overview-chart" aria-labelledby="glucose-heading">
          <div className="overview-card-heading">
            <div>
              <h2 id="glucose-heading">Glucose overview</h2>
              <p>Past {chartHours} hours{view.fan ? s.fresh ? ' · Next hour estimated' : ' · Past forecast shown' : ''}</p>
            </div>
            <div className="overview-segmented" role="group" aria-label="Chart history">
              {HISTORY_HOURS.map((hours) => <button key={hours} type="button" aria-pressed={chartHours === hours} onClick={() => setChartHours(hours)}>{hours}h</button>)}
            </div>
          </div>
          <GlucoseFigure
            rows={view.rows}
            start={view.start}
            end={view.end}
            t0={view.t0}
            t0Label={t0Label}
            hypo={s.model.hypo_mg_dl}
            hyper={s.model.hyper_mg_dl}
            unit={unit}
            withFan={view.fan}
            summary={chartSummary}
          />
        </section>

        <section className="overview-card overview-forecast" aria-labelledby="forecast-heading">
          <div className="overview-card-heading">
            <h2 id="forecast-heading"><ChartNoAxesCombined {...ICON} />A look ahead</h2>
            <span className="overview-model-tag">Model estimate</span>
          </div>
          <p className="overview-forecast-intro">A forecast, not a glucose measurement.</p>
          <div className="overview-segmented overview-forecast-tabs" role="group" aria-label="Forecast horizon">
            {FORECAST_MINUTES.map((minutes) => <button key={minutes} type="button" aria-pressed={forecastMinutes === minutes} onClick={() => setForecastMinutes(minutes)}>Next {minutes} min</button>)}
          </div>
          <p className="overview-forecast-value">
            <span key={`${unit}:${forecastMinutes}:${estimate}`} className={forecast ? 'readout-digits' : undefined}>{estimate}</span>
            <span className="overview-unit">{unit}</span>
          </p>
          <p className="overview-forecast-label">{forecast ? `Median estimate at +${forecastMinutes} min` : 'No current forecast'}</p>
          {forecast && band ? (
            <dl className="overview-forecast-facts">
              <div><dt>Estimated range</dt><dd>{formatGlucose(forecast.low, unit)}–{formatGlucose(forecast.high, unit)} {unit}</dd></div>
              <div><dt>Forecast origin</dt><dd>{formatWhen(tryParseApiTime(band.t0), now)}</dd></div>
            </dl>
          ) : <p className="overview-forecast-empty">{warmText ?? `A ${forecastMinutes}-minute estimate is not available for the latest reading.`}</p>}
          <p className="overview-forecast-disclaimer">Model ranges are not validated probabilities or guaranteed outcomes. Research use only; not for treatment decisions.</p>
          <a href="#overview-forecast-details" onClick={() => setDetailsOpen(true)}>Understand this forecast</a>
        </section>
      </div>
      <GlucoseGuidance me={me} status={s} />

      <div className="overview-support">
        <details id="overview-forecast-details" className="overview-card overview-details" open={detailsOpen} onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
          <summary>Forecast details and accuracy</summary>
          <ForecastExplanation me={me} status={s} warmText={warmText} />
          {accuracyText ? <p className="caption today-accuracy">{accuracyText}</p> : null}
          {detailsOpen && s.prediction && view.fan ? <>
            <h3>{s.fresh ? 'Full forecast range' : `Past forecast · ${formatDateTime(view.t0)}`}</h3>
            <GlucoseFigure rows={view.rows} start={view.start} end={view.end} t0={view.t0} t0Label={t0Label}
              hypo={s.model.hypo_mg_dl} hyper={s.model.hyper_mg_dl} unit={unit} withFan={view.fan} summary={chartSummary} detail />
            <ForecastTable prediction={s.prediction} hypoQuantile={s.hypo_quantile} hyperQuantile={s.hyper_quantile}
              hypo={s.model.hypo_mg_dl} hyper={s.model.hyper_mg_dl} unit={unit} audience="person" />
          </> : null}
          <Link to="/history">Explore your history</Link>
        </details>

        <section className="overview-card overview-alerts" aria-labelledby="alerts-heading">
          <div className="overview-card-heading">
            <h2 id="alerts-heading">Recent alerts</h2>
            <Link to="/notifications">View all alerts</Link>
          </div>
          {alertsError ? <ErrorState error={alertsError} title="Your alerts could not be loaded." onRetry={retryAlerts} /> : null}
          {!alerts && !alertsError ? <Skeleton label="Loading alerts" rows={2} /> : null}
          {alerts && alerts.length === 0 ? <p className="overview-empty-alerts">No alerts recorded in this workspace. This does not mean glucose is safe: check the latest reading and its time. Recorded lows and highs do not need a ready forecast; forecast warnings may be unavailable during warm-up or gaps. No background or emergency notifications are sent.</p> : null}
          {alerts && alerts.length ? <PersonAlerts alerts={alerts} unit={unit} today={now} /> : null}
        </section>
      </div>
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div className="sheet">
      <section className="sheet-section today-top" aria-busy="true">
        <div className="answer">
          <Skeleton label="Loading your forecast" rows={5} />
        </div>
        <div className="today-chart">
          <Skeleton label="Loading the chart" variant="block" rows={1} />
        </div>
      </section>
    </div>
  );
}

export function TodayPage() {
  const { paused } = useRefresh();
  const me = useMe();
  const hasReadings = me.data ? todayMode(me.data.readings.count) === 'forecast' : false;
  const status = useMeStatus(paused, hasReadings);
  const history = useMeHistory(24, paused, hasReadings);
  const alerts = useMeAlerts(ALERTS_SHOWN, paused, hasReadings);
  const accuracy = useMeAccuracy(paused, hasReadings);

  const updatedAt = Math.max(status.dataUpdatedAt, history.dataUpdatedAt);

  const header = (
    <div className="v2-overview v2-overview-header">
      <PageHeader title="A clearer picture of your day." refresh={hasReadings ? { updatedAt } : undefined}>
        <div className="overview-header-row">
          <p className="page-lede">Your glucose, your patterns. All in one place.</p>
          <div className="overview-actions">
            <Link className="button button-primary" to="/add"><Plus {...ICON} />Add reading</Link>
            <Link className="button" to="/journal"><NotebookPen {...ICON} />Log an event</Link>
          </div>
        </div>
      </PageHeader>
    </div>
  );

  if (me.isError) {
    return (
      <>
        {header}
        <div className="sheet sheet-pad">
          <ErrorState error={me.error} title="Your account could not be loaded." onRetry={() => void me.refetch()} />
        </div>
      </>
    );
  }
  if (me.data && !hasReadings) {
    return (
      <>
        {header}
        <div className="sheet sheet-pad">
          <h2 className="today-empty-title">No readings yet</h2>
          <p className="today-empty-lede">Add your data to see your next hour. The easiest way is live from your phone.</p>
          <AddDataChoices headingLevel={3} />
        </div>
      </>
    );
  }
  const failed = status.error ?? history.error;
  if (failed && !(status.data && history.data)) {
    return (
      <>
        {header}
        <div className="sheet sheet-pad">
          <ErrorState
            error={failed}
            title="Your forecast could not be loaded."
            onRetry={() => {
              void status.refetch();
              void history.refetch();
            }}
          />
        </div>
      </>
    );
  }
  if (!me.data || !status.data || !history.data) {
    return (
      <>
        {header}
        <TodaySkeleton />
      </>
    );
  }
  return (
    <>
      {header}
      <TodayContent
        me={me.data}
        s={status.data}
        history={history.data}
        alerts={alerts.data}
        alertsError={alerts.error}
        retryAlerts={() => void alerts.refetch()}
        accuracy={accuracy.data}
      />
    </>
  );
}
