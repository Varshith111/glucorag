import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ME_KEY, useMe, useMeAccuracy, useMeAlerts, useMeHistory, useMeStatus } from '../api/hooks';
import { useApi } from '../auth/context';
import { GlucoseFigure } from '../components/GlucoseFigure';
import { PageHeader } from '../components/PageHeader';
import { PersonAlerts } from '../components/PersonAlerts';
import { SupportedRanges, WeekComparisonPanel, WindowStatistics } from '../components/HistoryInsights';
import { ForecastEvaluation, MentorReportHeader, ReportEvents } from '../components/MentorReport';
import { ErrorState, Skeleton } from '../components/States';
import { useRefresh } from '../components/refresh';
import { mergeChartRows, readingSeries } from '../lib/forecast';
import { summarizeWindow, weekComparison } from '../lib/stats';
import { HOUR, epochToWall, formatDateTime, tryParseApiTime } from '../lib/time';
import '../styles/insights.css';

const WINDOWS = [
  { hours: 24, label: '24 h', long: 'the last 24 hours' },
  { hours: 72, label: '3 d', long: 'the last 3 days' },
  { hours: 168, label: '7 d', long: 'the last 7 days' },
  { hours: 336, label: '14 d', long: 'the last 14 days' },
] as const;

type Window = (typeof WINDOWS)[number];

function WindowControl({ value, onChange }: { value: Window; onChange: (w: Window) => void }) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className="visually-hidden">Time window</legend>
      {WINDOWS.map((w) => (
        <label key={w.hours}>
          <input type="radio" name={name} checked={value.hours === w.hours} onChange={() => onChange(w)} />
          <span>{w.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function HistoryPage() {
  const api = useApi();
  const { paused } = useRefresh();
  const [win, setWin] = useState<Window>(WINDOWS[0]);
  const me = useMe();
  const hasReadings = (me.data?.readings.count ?? 0) > 0;
  const events = useQuery({ queryKey: [ME_KEY, 'events'], queryFn: ({ signal }) => api.events(signal), enabled: hasReadings });
  const history = useMeHistory(336, paused, hasReadings);
  const status = useMeStatus(paused, hasReadings);
  const alerts = useMeAlerts(500, paused, hasReadings);
  const accuracy = useMeAccuracy(paused, hasReadings);
  const unit = me.data?.unit ?? 'mg/dL';
  const model = me.data?.model;

  const view = useMemo(() => {
    if (!history.data || !model || !history.data.until) return null;
    const endEpoch = Date.parse(history.data.until);
    if (!Number.isFinite(endEpoch)) return null;
    const startEpoch = endEpoch - win.hours * HOUR;
    const start = epochToWall(startEpoch);
    const end = epochToWall(endEpoch);
    const points = history.data.readings.map((r) => ({ t: Date.parse(r.timestamp), v: r.glucose_mg_dl }));
    return {
      start,
      end,
      rows: mergeChartRows(readingSeries(history.data.readings.filter((r) => {
        const timestamp = Date.parse(r.timestamp);
        return timestamp > startEpoch && timestamp <= endEpoch;
      }), model.data_gap_min), []),
      summary: summarizeWindow(points, startEpoch, endEpoch),
      comparison: weekComparison(points),
    };
  }, [history.data, model, win.hours]);

  const windowAlerts = useMemo(() => {
    if (!view || !alerts.data) return [];
    return alerts.data.filter((a) => {
      const t = Date.parse(a.t_raised);
      return t > view.summary.start && t <= view.summary.end;
    });
  }, [alerts.data, view]);

  const today = tryParseApiTime(status.data?.now);
  const header = (
    <PageHeader title="History" refresh={hasReadings ? { updatedAt: history.dataUpdatedAt } : undefined}>
      <p className="page-lede">Look back at your readings and the patterns between them.</p>
      {hasReadings ? (
        <div className="history-controls">
          <WindowControl value={win} onChange={setWin} />
          {view ? (
            <p className="num muted">
              {formatDateTime(view.start)} to {formatDateTime(view.end)}
            </p>
          ) : null}
        </div>
      ) : null}
    </PageHeader>
  );

  if (me.isError || history.isError) {
    const err = me.error ?? history.error;
    return (
      <>
        {header}
        <div className="sheet sheet-pad">
          <ErrorState
            error={err}
            title="Your history could not be loaded."
            onRetry={() => {
              void me.refetch();
              void history.refetch();
            }}
          />
        </div>
      </>
    );
  }
  if (me.data && !hasReadings) {
    return (
      <>
        {header}
        <div className="sheet sheet-pad prose-block">
          <h2>No readings yet</h2>
          <p>
            Your history fills in as readings arrive. <Link to="/add">Add data</Link> to start.
          </p>
        </div>
      </>
    );
  }
  if (!view || !me.data) {
    return (
      <>
        {header}
        <div className="sheet">
          <section className="sheet-section">
            <Skeleton label="Loading your history" variant="block" rows={1} />
          </section>
          <section className="sheet-section">
            <Skeleton label="Loading statistics" rows={3} />
          </section>
        </div>
      </>
    );
  }

  const reportLoading = accuracy.isPending || status.isPending;
  return (
    <>
      {header}
      <div className="sheet history-sheet mentor-report">
        <MentorReportHeader me={me.data} summary={view.summary} updatedAt={history.dataUpdatedAt} />
        <section className="sheet-section history-chart" aria-labelledby="readings-heading">
          <h2 id="readings-heading">Readings, {win.long}</h2>
          <GlucoseFigure
            rows={view.rows}
            start={view.start}
            end={view.end}
            t0={null}
            t0Label=""
            hypo={me.data.model.hypo_mg_dl}
            hyper={me.data.model.hyper_mg_dl}
            unit={unit}
            withFan={false}
            summary={`Chart of your readings from ${formatDateTime(view.start)} to ${formatDateTime(view.end)}.`}
          />
          <p className="caption history-note">The window ends at your latest reading, so older imports still show.</p>
        </section>

        <ReportEvents
          events={events.data}
          start={view.summary.start}
          end={view.summary.end}
          loading={events.isPending}
          failed={events.isError}
          onRetry={() => void events.refetch()}
        />

        <section className="sheet-section history-stats" aria-labelledby="stats-heading">
          <h2 id="stats-heading">The window at a glance</h2>
          <p className="section-lede">These summaries describe the selected data, not a diagnosis. Dates use the browser’s time zone.</p>
          <WindowStatistics summary={view.summary} unit={unit} />
        </section>

        <section className="sheet-section" aria-labelledby="tir-heading">
          <h2 id="tir-heading">Estimated time in ranges</h2>
          <SupportedRanges summary={view.summary} unit={unit} />
        </section>

        <section className="sheet-section" aria-labelledby="comparison-heading">
          <h2 id="comparison-heading">Week over week</h2>
          <WeekComparisonPanel comparison={view.comparison} unit={unit} />
        </section>

        <ForecastEvaluation
          me={me.data}
          status={status.isError ? undefined : status.data}
          accuracy={accuracy.data}
          loading={reportLoading}
          failed={accuracy.isError}
        />

        <section className="sheet-section report-screen-only" aria-labelledby="alerts-heading">
          <h2 id="alerts-heading">Alerts, {win.long}</h2>
          {alerts.isError ? <ErrorState error={alerts.error} title="Your alerts could not be loaded." onRetry={() => void alerts.refetch()} /> : null}
          {alerts.isPending ? <Skeleton label="Loading alerts" rows={2} /> : null}
          {alerts.data && windowAlerts.length === 0 ? <p className="muted">No alerts in this window.</p> : null}
          {windowAlerts.length ? <PersonAlerts alerts={windowAlerts} unit={unit} today={today} /> : null}
        </section>
      </div>
    </>
  );
}
