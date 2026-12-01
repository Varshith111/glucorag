import { describe, expect, it } from 'vitest';
import { glucoseStats, summarizeWindow, weekComparison } from './stats';
import { DAY, MINUTE } from './time';

function trace(days: number, cadence = 15, value = 120) {
  const end = days * DAY;
  return Array.from({ length: end / (cadence * MINUTE) }, (_, i) => ({ t: (i + 1) * cadence * MINUTE, v: value }));
}

describe('selected-reading statistics', () => {
  it('calculates sample variation without treating one reading as zero variability', () => {
    expect(glucoseStats([100, 120, 140, 160])).toMatchObject({ count: 4, mean: 130 });
    expect(glucoseStats([100, 120, 140, 160])?.sd).toBeCloseTo(25.8199, 4);
    expect(glucoseStats([150])).toMatchObject({ count: 1, mean: 150, sd: null, cv: null });
    expect(glucoseStats([90, 90, 90])?.cv).toBe(0);
  });

  it('excludes invalid and nonpositive glucose values', () => {
    expect(glucoseStats([NaN, Infinity, -1, 0, 100, 200])).toMatchObject({ count: 2, mean: 150 });
    expect(glucoseStats([])).toBeNull();
  });
});

describe('evidence-aware window summaries', () => {
  it('withholds GMI for a short window even with complete coverage', () => {
    const result = summarizeWindow(trace(1), 0, DAY);
    expect(result.coverage).toBe(100);
    expect(result.gmi).toBeNull();
  });

  it('allows GMI only with fourteen days of evidence and sufficient coverage', () => {
    const result = summarizeWindow(trace(14), 0, 14 * DAY);
    expect(result.gmi).toBeCloseTo(6.1804, 4);
    expect(result.coverage).toBe(100);
    expect(result.cadenceMinutes).toBe(15);
  });

  it('does not mistake ten full days for fourteen days of evidence', () => {
    const result = summarizeWindow(trace(10), 0, 14 * DAY);
    expect(result.coverage).toBeCloseTo(71.4286, 3);
    expect(result.gmi).toBeNull();
  });

  it('enforces the seventy-percent coverage boundary without rounding up', () => {
    const all = trace(14, 5);
    const seventy = all.filter((_, i) => i % 10 < 7 || i === all.length - 1);
    const below = all.filter((_, i) => i % 10 < 6 || i === all.length - 1);
    expect(summarizeWindow(seventy, 0, 14 * DAY).gmi).not.toBeNull();
    expect(summarizeWindow(below, 0, 14 * DAY).gmi).toBeNull();
  });

  it('infers sensor cadence rather than assuming the model sampling interval', () => {
    expect(summarizeWindow(trace(1, 5), 0, DAY).coverage).toBe(100);
    expect(summarizeWindow(trace(1, 5), 0, DAY).cadenceMinutes).toBe(5);
  });

  it('does not inflate coverage with duplicates, bursts, or a long missing interval', () => {
    const sparse = trace(1).filter((r) => r.t <= DAY / 4 || r.t > DAY * 3 / 4);
    expect(summarizeWindow([...sparse, ...sparse], 0, DAY).coverage).toBe(50);
    const bursts = sparse.flatMap((r) => [r, { t: r.t + 1000, v: r.v }]);
    expect(summarizeWindow(bursts, 0, DAY).coverage).toBeLessThan(51);
  });

  it('withholds coverage and time-weighted ranges when cadence cannot be established', () => {
    const result = summarizeWindow([{ t: DAY, v: 120 }], 0, DAY);
    expect(result.coverage).toBeNull();
    expect(result.tir).toBeNull();
    expect(result.gmi).toBeNull();
  });

  it('weights only supported time, instead of equating reading counts with time', () => {
    const points = [5, 10, 15, 20, 21].map((m) => ({ t: m * MINUTE, v: m === 21 ? 250 : 100 }));
    const result = summarizeWindow(points, 0, 25 * MINUTE);
    expect(result.coverage).toBe(84);
    expect(result.tir?.pct.target).toBe(95);
    expect(result.stats?.count).toBe(5);
  });

  it('filters out-of-window and invalid times before deriving cadence or coverage', () => {
    const result = summarizeWindow([...trace(1), { t: NaN, v: 100 }, { t: 2 * DAY, v: 300 }], 0, DAY);
    expect(result.stats?.count).toBe(96);
    expect(result.coverage).toBe(100);
    expect(result.stats?.count).toBe(result.tir?.count);
  });

  it('counts each timestamp once and excludes the shared window start', () => {
    const points = [...trace(1), { t: 0, v: 300 }, { t: DAY, v: 150 }];
    const result = summarizeWindow(points, 0, DAY);
    expect(result.stats?.count).toBe(96);
    expect(result.stats?.mean).toBeCloseTo((95 * 120 + 150) / 96);
    expect(result.coverage).toBe(100);
  });

  it('uses the unrounded coverage at exactly seventy percent', () => {
    const all = trace(15);
    const supported = all.filter((_, i) => i % 10 < 7);
    supported[supported.length - 1] = all[all.length - 1]!;
    const adequate = summarizeWindow(supported, 0, 15 * DAY);
    const inadequate = summarizeWindow(supported.filter((_, i) => i !== 500), 0, 15 * DAY);
    expect(adequate.coverage).toBe(70);
    expect(adequate.gmi).not.toBeNull();
    expect(inadequate.coverage).toBeLessThan(70);
    expect(inadequate.gmi).toBeNull();
  });
});

describe('week-over-week comparison', () => {
  it('uses adjacent nonoverlapping seven-day windows ending at the latest reading', () => {
    const points = trace(14).map((r) => ({ ...r, v: r.t <= 7 * DAY ? 100 : 200 }));
    const result = weekComparison(points);
    expect(result?.previous.stats?.count).toBe(672);
    expect(result?.current.stats?.count).toBe(672);
    expect(result?.previous.stats?.mean).toBe(100);
    expect(result?.current.stats?.mean).toBe(200);
    expect(result?.current.start).toBe(result?.previous.end);
    expect(result?.current.end).toBe(14 * DAY);
    expect(result?.comparable).toBe(true);
  });

  it('does not compare a partial previous week or an empty data set', () => {
    expect(weekComparison(trace(8))?.comparable).toBe(false);
    expect(weekComparison([])).toBeNull();
  });
});
