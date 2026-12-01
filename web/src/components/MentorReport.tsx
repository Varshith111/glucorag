import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { HealthEvent, MeAccuracy, MeInfo, MeStatus } from '../api/types';
import { accuracyEvidence, accuracyLine } from '../lib/accuracy';
import { epochToWall, formatApiTime, formatDateTime } from '../lib/time';
import type { WindowSummary } from '../lib/stats';

interface ReportProps {
  me: MeInfo;
  summary: WindowSummary;
  updatedAt: number;
}

export function MentorReport({ synthetic, children }: { synthetic: boolean; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const report = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let closedDetails: HTMLDetailsElement[] = [];
    const beforePrint = () => {
      closedDetails = Array.from(report.current?.querySelectorAll<HTMLDetailsElement>('details:not([open])') ?? []);
      closedDetails.forEach((detail) => { detail.open = true; });
    };
    const afterPrint = () => {
      closedDetails.forEach((detail) => { detail.open = false; });
      closedDetails = [];
    };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, []);

  return (
    <div ref={report} className={`sheet history-sheet mentor-report${expanded ? ' report-expanded' : ''}`}>
      <div className="sheet-section history-report-controls report-screen-only">
        <p className="caption">{synthetic ? 'Synthetic data · not a patient record.' : 'Research prototype · not a clinical report.'} Not for treatment decisions.</p>
        <button type="button" className="button button-secondary" aria-expanded={expanded} aria-controls="history-report-details" onClick={() => setExpanded((value) => !value)}>
          {expanded ? 'Close report' : 'Create a report'}
        </button>
      </div>
      {children}
    </div>
  );
}

export function MentorReportHeader({ me, summary, updatedAt }: ReportProps) {
  const synthetic = me.workspace === 'demo' || me.provenance?.synthetic === true;
  const sources = Object.entries(me.provenance?.sources ?? {});
  return (
    <section className="sheet-section report-context" aria-labelledby="report-heading">
      <p className="report-watermark">{synthetic ? 'SYNTHETIC DATA · NOT A PATIENT RECORD' : 'RESEARCH PROTOTYPE · NOT A CLINICAL REPORT'}</p>
      <div className="section-head">
        <h2 id="report-heading">Mentor review report</h2>
        <button type="button" className="button button-secondary report-print" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      <dl className="report-facts">
        <div><dt>Workspace</dt><dd>{me.workspace === 'demo' ? 'Isolated demo' : 'Personal'}</dd></div>
        <div><dt>Selected period</dt><dd>{formatDateTime(epochToWall(summary.start))} to {formatDateTime(epochToWall(summary.end))}</dd></div>
        <div><dt>Time zone</dt><dd>{Intl.DateTimeFormat().resolvedOptions().timeZone} (browser local; durations use elapsed time)</dd></div>
        <div><dt>Source inventory</dt><dd>{sources.length ? sources.map(([source, count]) => `${source}: ${count.toLocaleString('en-US')}`).join(' · ') : 'Source metadata unavailable'}</dd></div>
        <div><dt>Data retrieved</dt><dd>{formatDateTime(epochToWall(updatedAt))}</dd></div>
        <div><dt>Model</dt><dd>{me.model.version}</dd></div>
      </dl>
      <p className="caption">Source counts describe the workspace, not just this selection. {synthetic ? 'Synthetic readings demonstrate software behavior; they do not validate performance on people. ' : ''}For research discussion only, never diagnosis, dosing or medical advice.</p>
      <p className="caption report-print">Print uses this selection, chart and evaluation context. Choose “Save as PDF” in the browser print dialog. Review the preview before sharing: glucose history may be sensitive.</p>
    </section>
  );
}

export function ForecastEvaluation({ me, status, accuracy, loading, failed }: {
  me: MeInfo;
  status?: MeStatus;
  accuracy?: MeAccuracy;
  loading: boolean;
  failed: boolean;
}) {
  const evidence = accuracy ? { ...accuracy, provenance: accuracy.provenance ?? me.provenance, workspace: accuracy.workspace ?? me.workspace } : undefined;
  const line = evidence ? accuracyLine(evidence, me.unit) : null;
  return (
    <section className="sheet-section report-evaluation" aria-labelledby="evaluation-heading">
      <h2 id="evaluation-heading">Forecast evaluation & limitations</h2>
      {failed ? <p>Evaluation could not be loaded. No accuracy conclusion is available in this report.</p> : loading ? <p>Evaluation is still loading. Wait before printing to include it.</p> : line ? <p>{line}</p> : <p>{evidence ? `${accuracyEvidence(evidence)} Median absolute error unavailable${evidence.count < evidence.min_count ? `: at least ${evidence.min_count} matched forecasts are required` : ''}.` : 'No forecast evaluation is available.'}</p>}
      {accuracy?.window_start && accuracy.window_end ? <p className="caption">Evaluation query window: {formatApiTime(accuracy.window_start)} to {formatApiTime(accuracy.window_end)}. This is separate from the selected chart period; only matched forecasts contribute.</p> : null}
      <p className="caption">{status ? `Latest forecast: ${status.prediction ? formatApiTime(status.prediction.t0) : 'not available'}. ${status.fresh ? 'Current for the latest reading.' : 'No current forecast; any stored forecast is historical.'}` : 'Forecast freshness unavailable.'}</p>
      <ul className="insight-limitations">
        <li>Median absolute error describes past matched predictions, not a future error bound. Unmatched predictions are not evaluated.</li>
        <li>Forecast ribbons are nominal model quantiles, not calibrated guarantees or measured glucose. This report does not claim interval probabilities.</li>
        <li>Coverage, data gaps and source quality affect interpretation. Week-to-week changes cannot establish causation. GMI is not laboratory HbA1c.</li>
        <li>This prototype has not established clinical safety or effectiveness. Do not use it to make treatment decisions.</li>
      </ul>
    </section>
  );
}

export function ReportEvents({ events, start, end, loading, failed, onRetry }: {
  events?: HealthEvent[];
  start: number;
  end: number;
  loading: boolean;
  failed: boolean;
  onRetry?: () => void;
}) {
  const selected = (events ?? []).filter((event) => {
    const timestamp = Date.parse(event.timestamp);
    return timestamp > start && timestamp <= end;
  }).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.id - b.id);
  return (
    <section className="sheet-section report-events" aria-labelledby="report-events-heading">
      <h2 id="report-events-heading">Daily context</h2>
      <p className="caption">Your read-only notes for this period. They do not change forecasts or explain what caused a change.</p>
      {failed ? <p>Event notes could not be loaded.{onRetry ? <> <button className="button button-quiet report-print" type="button" onClick={onRetry}>Try again</button></> : null}</p> : loading ? <p>Event notes are still loading. Wait before printing to include them.</p> : selected.length ? (
        <details className="disclosure-section history-event-details">
          <summary>{selected.length} {selected.length === 1 ? 'note' : 'notes'} in this period</summary>
          <ul className="report-event-list">{selected.map((event) => (
          <li key={event.id}>
            <time dateTime={event.timestamp}>{formatApiTime(event.timestamp)}</time>
            <div><strong>{event.kind.charAt(0).toUpperCase() + event.kind.slice(1)}{event.label ? ` — ${event.label}` : ''}</strong><p>{event.note}</p></div>
          </li>
          ))}</ul>
        </details>
      ) : <p className="muted">No event notes in this period.</p>}
    </section>
  );
}
