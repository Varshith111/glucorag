import { DAY, MINUTE } from './time';
import { roundToHundred, TIR_ORDER, type TimeInRanges } from './tir';
import { zoneOf, type ZoneKey } from './zones';

export interface ReadingPoint {
  /** Absolute epoch milliseconds, not display wall-clock time (DST must not change duration). */
  t: number;
  v: number;
}

export interface GlucoseStats {
  count: number;
  mean: number;
  /** Sample standard deviation; unavailable with fewer than two readings. */
  sd: number | null;
  cv: number | null;
}

/** Reading-weighted statistics, not time-weighted estimates. */
export function glucoseStats(values: readonly number[]): GlucoseStats | null {
  const xs = values.filter((v) => Number.isFinite(v) && v > 0);
  const n = xs.length;
  if (!n) return null;
  const mean = xs.reduce((sum, v) => sum + v, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (n - 1)) : null;
  return { count: n, mean, sd, cv: sd === null ? null : (sd / mean) * 100 };
}

function uniqueReadings(points: readonly ReadingPoint[]): ReadingPoint[] {
  const byTime = new Map<number, ReadingPoint>();
  for (const point of points) {
    if (Number.isFinite(point.t) && Number.isFinite(point.v) && point.v > 0) byTime.set(point.t, point);
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

/**
 * Infer cadence from at least three sensor-like gaps, not the model's resampling interval.
 * Sub-minute bursts and gaps over 30 minutes do not establish cadence. A lower-quartile
 * estimate resists missing samples; the median of its nearby gaps tolerates timestamp jitter.
 */
function cadenceOf(points: readonly ReadingPoint[]): number | null {
  const gaps: number[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const current = points[i];
    const previous = points[i - 1];
    if (!current || !previous) continue;
    const gap = (current.t - previous.t) / MINUTE;
    if (gap >= 1 && gap <= 30) gaps.push(gap);
  }
  if (gaps.length < 3) return null;
  gaps.sort((a, b) => a - b);
  const candidate = gaps[Math.floor(gaps.length / 4)];
  if (candidate === undefined) return null;
  const nearby = gaps.filter((gap) => Math.abs(gap - candidate) <= candidate * 0.2);
  if (nearby.length < 3 || nearby.length < gaps.length / 2) return null;
  return nearby[Math.floor(nearby.length / 2)] ?? null;
}

export interface WindowSummary {
  start: number;
  end: number;
  stats: GlucoseStats | null;
  cadenceMinutes: number | null;
  /** Share of the full requested window supported by readings, not a raw count ratio. */
  coverage: number | null;
  supportedMinutes: number;
  tir: TimeInRanges | null;
  /** Unrounded share of supported time in the consensus 70–180 mg/dL range. */
  inRangePercent: number | null;
  evidenceDays: number;
  gmi: number | null;
}

/**
 * Window is (start, end], so adjacent windows never count a boundary reading twice.
 * A reading represents at most one inferred cadence immediately before its timestamp;
 * support is clipped at the previous reading and the window boundary. Gaps stay missing.
 * GMI (3.31 + 0.02392 × mean mg/dL) requires 14 days spanned and >=70% coverage.
 */
export function summarizeWindow(points: readonly ReadingPoint[], start: number, end: number): WindowSummary {
  const selected = uniqueReadings(points.filter((r) => r.t > start && r.t <= end));
  const stats = glucoseStats(selected.map((r) => r.v));
  const cadenceMinutes = cadenceOf(selected);
  const minutes: Record<ZoneKey, number> = { very_low: 0, low: 0, target: 0, high: 0, very_high: 0 };
  let supportedMinutes = 0;
  if (cadenceMinutes !== null && end > start) {
    let previous = start;
    for (const point of selected) {
      const supportStart = Math.max(start, previous, point.t - cadenceMinutes * MINUTE);
      const duration = Math.max(0, (point.t - supportStart) / MINUTE);
      minutes[zoneOf(point.v)] += duration;
      supportedMinutes += duration;
      previous = point.t;
    }
  }
  const coverage = cadenceMinutes !== null && end > start ? Math.min(100, supportedMinutes / ((end - start) / MINUTE) * 100) : null;
  const rounded = roundToHundred(TIR_ORDER.map((zone) => minutes[zone]));
  const pct = Object.fromEntries(TIR_ORDER.map((zone, i) => [zone, rounded[i] ?? 0])) as Record<ZoneKey, number>;
  const first = selected[0];
  const last = selected[selected.length - 1];
  const evidenceDays = first && last && cadenceMinutes !== null
    ? Math.min(end - start, last.t - first.t + cadenceMinutes * MINUTE) / DAY : 0;
  return {
    start, end, stats, cadenceMinutes, coverage, supportedMinutes,
    tir: supportedMinutes > 0 && stats ? { count: stats.count, pct } : null,
    inRangePercent: supportedMinutes > 0 ? minutes.target / supportedMinutes * 100 : null,
    evidenceDays,
    gmi: stats && evidenceDays >= 14 && coverage !== null && coverage >= 70
      ? 3.31 + 0.02392 * stats.mean : null,
  };
}

export interface WeekComparison {
  previous: WindowSummary;
  current: WindowSummary;
  comparable: boolean;
}

export function weekComparison(points: readonly ReadingPoint[]): WeekComparison | null {
  const valid = uniqueReadings(points);
  const latest = valid[valid.length - 1];
  if (!latest) return null;
  const previous = summarizeWindow(valid, latest.t - 14 * DAY, latest.t - 7 * DAY);
  const current = summarizeWindow(valid, latest.t - 7 * DAY, latest.t);
  const comparable = previous.evidenceDays >= 7 && (previous.coverage ?? 0) >= 70
    && current.evidenceDays >= 7 && (current.coverage ?? 0) >= 70;
  return { previous, current, comparable };
}
