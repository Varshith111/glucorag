import { describe, expect, it } from 'vitest';
import type { MeAccuracy } from '../api/types';
import { accuracyEvidence, accuracyLine, accuracyWarningText, atHorizon, fmtCoverage, sparkPath } from './accuracy';

function mine(over: Partial<MeAccuracy> = {}): MeAccuracy {
  return { days: 7, horizon_min: 30, count: 143, min_count: 20, median_abs_error_mg_dl: 11.2, ...over };
}

describe('the accuracy line on Today', () => {
  it('reports actual matching count, horizon, dates and converted median error', () => {
    const evidence = mine({
      evaluation_start: '2026-01-01T00:00:00Z',
      evaluation_end: '2026-01-02T00:00:00Z',
      evaluated_days: 1,
    });
    expect(accuracyLine(evidence, 'mg/dL')).toContain('143 matched 30-minute forecasts');
    expect(accuracyLine(evidence, 'mg/dL')).toContain('11.2 mg/dL');
    expect(accuracyLine(evidence, 'mmol/L')).toContain('0.62 mmol/L');
    expect(accuracyLine(evidence, 'mg/dL')).not.toContain('last 7 days');
  });

  it('does not turn a small error into a larger claimed bound', () => {
    expect(accuracyLine(mine({ median_abs_error_mg_dl: 0.4 }), 'mg/dL')).toContain('0.4 mg/dL');
    expect(accuracyLine(mine({ median_abs_error_mg_dl: 0 }), 'mg/dL')).toContain('0.0 mg/dL');
  });

  it('marks synthetic evidence and distinguishes requested from matched dates', () => {
    const text = accuracyLine(mine({ workspace: 'demo' }), 'mg/dL');
    expect(text).toContain('Synthetic');
    expect(text).toContain('requested 7-day window');
    expect(text).toContain('matched dates unavailable');
  });

  it('preserves matched evidence when there are too few forecasts for an error metric', () => {
    const evidence = mine({
      count: 3,
      median_abs_error_mg_dl: null,
      workspace: 'demo',
      evaluation_start: '2026-01-01T00:00:00Z',
      evaluation_end: '2026-01-02T00:00:00Z',
    });
    expect(accuracyEvidence(evidence)).toContain('Synthetic-data evaluation: 3 matched 30-minute forecasts');
    expect(accuracyEvidence(evidence)).toContain('matched readings from');
    expect(accuracyEvidence(evidence)).not.toContain('requested 7-day window');
    expect(accuracyLine(evidence, 'mg/dL')).toBeNull();
  });

  it('withholds error metrics for insufficient or invalid evidence', () => {
    expect(accuracyLine(mine({ count: 12 }), 'mg/dL')).toBeNull();
    expect(accuracyLine(mine({ median_abs_error_mg_dl: null }), 'mg/dL')).toBeNull();
    expect(accuracyLine(mine({ median_abs_error_mg_dl: NaN }), 'mg/dL')).toBeNull();
    expect(accuracyLine(mine({ median_abs_error_mg_dl: -1 }), 'mg/dL')).toBeNull();
  });
});

describe('live accuracy for staff', () => {
  it('words a warning with the 7-day RMSE, the reference and how far above it is', () => {
    expect(accuracyWarningText({ horizon_min: 30, rmse_7d_mg_dl: 24.13, reference_rmse_mg_dl: 17.5, ratio: 24.13 / 17.5 })).toBe(
      "Last 7 days' 30-min RMSE is 24.1 mg/dL, 38% above the evaluation's 17.5 mg/dL.",
    );
  });

  it('shows coverage as a whole percentage', () => {
    expect(fmtCoverage(0.4987)).toBe('50%');
    expect(fmtCoverage(1)).toBe('100%');
    expect(fmtCoverage(null)).toBe('—');
  });

  it('finds a horizon’s entry', () => {
    const row = { horizon_min: 60, count: 0, rmse_mg_dl: null, mae_mg_dl: null, median_abs_error_mg_dl: null, coverage_50: null, coverage_80: null };
    expect(atHorizon([row], 60)).toBe(row);
    expect(atHorizon([row], 30)).toBeNull();
  });
});

describe('sparkPath', () => {
  it('spreads values across the width with the maximum at the top', () => {
    expect(sparkPath([0, 10, 20], 100, 20, 20)).toBe('M0 20 L50 10 L100 0');
  });

  it('breaks the line at missing days and dots lone values', () => {
    expect(sparkPath([10, null, 10, 20, null], 100, 20, 20)).toBe('M0 10 h0 M50 10 L75 0');
  });

  it('clamps values beyond the scale and draws nothing without one', () => {
    expect(sparkPath([30, -5], 10, 10, 20)).toBe('M0 0 L10 10');
    expect(sparkPath([], 10, 10, 20)).toBe('');
    expect(sparkPath([null, null], 10, 10, 0)).toBe('');
  });
});
