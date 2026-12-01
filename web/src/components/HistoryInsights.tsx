import type { Unit } from '../api/types';
import { fmtNumber } from '../lib/format';
import type { WeekComparison, WindowSummary } from '../lib/stats';
import { epochToWall, formatDateTime } from '../lib/time';
import { TIR_ORDER } from '../lib/tir';
import { formatGlucose, toUnit, ZONE_RANGE } from '../lib/units';
import { ZONES } from '../lib/zones';
import { TimeInRanges } from './TimeInRanges';

export function WindowStatistics({ summary, unit }: { summary: WindowSummary; unit: Unit }) {
  const stats = summary.stats;
  if (!stats) return <p className="muted">No valid readings in this window.</p>;
  return (
    <>
      <dl className="stats history-summary">
        <div><dt>Average reading</dt><dd><span className="stat-value num">{formatGlucose(stats.mean, unit)}</span> <span className="unit">{unit}</span></dd></div>
        <div><dt>Time in range</dt><dd><span className="stat-value num">{summary.inRangePercent === null ? 'Unavailable' : `${fmtNumber(summary.inRangePercent, 1)}%`}</span><span className="stat-note">Of time covered by readings · {ZONE_RANGE[unit].target} {unit}</span></dd></div>
        <div><dt>Estimated coverage</dt><dd><span className="stat-value num">{summary.coverage === null ? 'Unknown' : `${fmtNumber(summary.coverage, 1)}%`}</span></dd></div>
      </dl>
      <p className="caption insight-method">{summary.coverage === null ? 'There are not enough regular readings to estimate covered hours or time in range.' : `Readings cover an estimated ${fmtNumber(summary.supportedMinutes / 60, 1)} of ${fmtNumber((summary.end - summary.start) / 3_600_000, 1)} hours. Missing hours are not counted as in range.`} These summaries are not a diagnosis.</p>
      <details className="disclosure-section history-stat-details">
        <summary>More statistics</summary>
        <dl className="stats history-summary">
        <div>
          <dt>GMI</dt>
          <dd>
            <span className="stat-value num">{summary.gmi === null ? 'Unavailable' : `${fmtNumber(summary.gmi)}%`}</span>
            <span className="stat-note">{summary.gmi === null ? 'Needs 14 days of evidence with at least 70% coverage.' : 'Glucose-derived indicator, not a laboratory HbA1c result.'}</span>
          </dd>
        </div>
        <div><dt>Variability (CV)</dt><dd><span className="stat-value num">{stats.cv === null ? 'Unavailable' : `${fmtNumber(stats.cv)}%`}</span><span className="stat-note">Sample SD ÷ average; needs two readings.</span></dd></div>
        <div><dt>Unique readings</dt><dd><span className="stat-value num">{stats.count.toLocaleString('en-US')}</span></dd></div>
        </dl>
        <p className="caption insight-method">{summary.cadenceMinutes === null ? 'Not enough regular readings to establish cadence.' : `Inferred ${fmtNumber(summary.cadenceMinutes, 1)}-minute cadence; gaps remain missing.`} Average and CV weight each selected reading equally. Coverage estimates supported time in the full window, not raw reading count. Duplicate timestamps count once. GMI is not measured HbA1c and may differ from a laboratory result.</p>
        <h3 className="history-range-heading">Estimated time in ranges</h3>
        <SupportedRanges summary={summary} unit={unit} />
      </details>
    </>
  );
}

export function SupportedRanges({ summary, unit }: { summary: WindowSummary; unit: Unit }) {
  const tir = summary.tir;
  if (!tir) return <p className="muted">Time in ranges is unavailable until a regular sampling cadence can be established. Missing data is not treated as time in range.</p>;
  return (
    <TimeInRanges
      title="Estimated time in ranges, supported time only"
      segments={TIR_ORDER.map((zone) => ({ zone, label: ZONES.find((item) => item.key === zone)?.label ?? zone, range: ZONE_RANGE[unit][zone], pct: tir.pct[zone] }))}
      caption={<>Time-weighted estimate over {fmtNumber(summary.supportedMinutes / 60, 1)} supported hours ({fmtNumber(summary.coverage ?? 0, 1)}% of the window), not the share of readings. Each reading represents at most one inferred sampling interval immediately before it; gaps are excluded, not filled. In-range means {ZONE_RANGE[unit].target} {unit}.</>}
    />
  );
}

export function WeekComparisonPanel({ comparison, unit }: { comparison: WeekComparison | null; unit: Unit }) {
  if (!comparison) return <p className="muted">Add readings to compare two adjacent weeks.</p>;
  const { previous, current, comparable } = comparison;
  const rows = [
    { label: `Average reading (${unit})`, previous: previous.stats ? toUnit(previous.stats.mean, unit) : null, current: current.stats ? toUnit(current.stats.mean, unit) : null, suffix: unit, digits: unit === 'mg/dL' ? 0 : 1 },
    { label: 'Estimated time in range (%)', previous: previous.inRangePercent, current: current.inRangePercent, suffix: 'percentage points', digits: 1 },
    { label: 'Variability, CV (%)', previous: previous.stats?.cv ?? null, current: current.stats?.cv ?? null, suffix: 'percentage points', digits: 1 },
    { label: 'Estimated coverage (%)', previous: previous.coverage, current: current.coverage, suffix: 'percentage points', digits: 1 },
  ];
  return (
    <details className="disclosure-section">
      <summary>Compare weeks</summary>
      <p className="section-lede">{comparable ? 'Two nonoverlapping seven-day windows, anchored to the latest reading, not today.' : 'Not enough data for a fair comparison yet. Available values are shown below; changes are withheld.'}</p>
      <div className="insight-table-scroll" tabIndex={0} role="region" aria-label="Week comparison table">
        <table className="insight-table">
          <caption>
            Previous: {formatDateTime(epochToWall(previous.start))} to {formatDateTime(epochToWall(previous.end))}.<br />
            Latest: {formatDateTime(epochToWall(current.start))} to {formatDateTime(epochToWall(current.end))}. Window starts are excluded; ends included.
          </caption>
          <thead><tr><th scope="col">Measure</th><th scope="col">Previous week</th><th scope="col">Latest week</th><th scope="col">Change</th></tr></thead>
          <tbody>{rows.map((row) => {
            const delta = comparable && row.previous !== null && row.current !== null ? row.current - row.previous : null;
            return <tr key={row.label}><th scope="row">{row.label}</th><td className="num">{row.previous === null ? 'Unavailable' : fmtNumber(row.previous, row.digits)}</td><td className="num">{row.current === null ? 'Unavailable' : fmtNumber(row.current, row.digits)}</td><td>{delta === null ? 'Insufficient data' : `${delta > 0 ? '+' : ''}${fmtNumber(delta, row.digits)} ${row.suffix}`}</td></tr>;
          })}</tbody>
        </table>
      </div>
      <p className="caption insight-method">{!comparable ? 'Changes are withheld: both weeks need seven days of evidence and at least 70% coverage. Partial-week values describe only available data. ' : ''}Different coverage and sampling can affect these summaries. Changes are descriptive; they do not establish a cause or a treatment effect.</p>
    </details>
  );
}
