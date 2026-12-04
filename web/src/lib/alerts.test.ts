import { describe, expect, it } from 'vitest';
import type { StoredAlert } from '../api/types';
import { alertLabel, alertSentence, isRecordedReadingAlert, personAlertSentence, sortAlertsNewestFirst } from './alerts';

function alert(over: Partial<StoredAlert> = {}): StoredAlert {
  return {
    id: 1,
    patient_id: 'p',
    type: 'hyper',
    horizon_min: 45,
    severity: 'low',
    t_raised: '2026-10-06T04:02:00+05:30',
    t0: '2026-10-06T04:02:00+05:30',
    model_version: 'v1',
    details: { quantile: 0.75, value_mg_dl: 191, extreme_mg_dl: 205, margin_mg_dl: 25 },
    ...over,
  };
}

describe('stored alert origin and formatting', () => {
  it.each([
    { type: 'hypo' as const, horizon_min: 0, details: { value_mg_dl: 63, threshold_mg_dl: 70 } },
    { type: 'hyper' as const, horizon_min: null, details: { origin: 'reading', value_mg_dl: 198, threshold_mg_dl: 180 } },
  ])('uses the recorded value, not forecast extremes, for $type', (recorded) => {
    const a = alert({ ...recorded, details: { ...recorded.details, extreme_mg_dl: 999, quantile: 0.25 } });
    expect(isRecordedReadingAlert(a)).toBe(true);
    for (const text of [alertSentence(a), personAlertSentence(a, 'mg/dL')]) {
      expect(text).toContain(`${recorded.details.value_mg_dl} mg/dL`);
      expect(text).toContain(`${recorded.details.threshold_mg_dl} mg/dL`);
      expect(text).not.toMatch(/999|forecast|likely|in (about )?0 min|q0\./i);
    }
    expect(alertLabel(a)).not.toMatch(/predict/i);
    expect(alertLabel(a, true)).not.toMatch(/predict/i);
  });

  it('converts the actual reading and threshold into the selected unit', () => {
    const a = alert({ horizon_min: 0, details: { origin: 'reading', value_mg_dl: 198, threshold_mg_dl: 180 } });
    expect(personAlertSentence(a, 'mmol/L')).toContain('11.0 mmol/L');
    expect(personAlertSentence(a, 'mmol/L')).toContain('10.0 mmol/L');
  });

  it('does not substitute a forecast value for a missing recorded measurement', () => {
    const a = alert({ horizon_min: 0, details: { origin: 'reading', extreme_mg_dl: 999 } });
    expect(personAlertSentence(a, 'mg/dL')).not.toMatch(/999|NaN|undefined/);
    expect(alertSentence(a)).not.toMatch(/999|NaN|undefined/);
  });

  it('keeps legacy positive and unknown forecast horizons separate from readings', () => {
    for (const horizon_min of [45, null]) {
      const a = alert({ horizon_min });
      expect(isRecordedReadingAlert(a)).toBe(false);
      expect(personAlertSentence(a, 'mg/dL')).toContain('205 mg/dL');
      expect(alertSentence(a)).toContain('q0.75');
    }
    expect(personAlertSentence(alert({ details: { value_mg_dl: 191 } }), 'mg/dL')).toContain('191 mg/dL');
  });

  it('never classifies a data gap as a recorded low or high', () => {
    const a = alert({ type: 'data_gap', horizon_min: 0, details: { origin: 'reading', minutes_since_last: 75 } });
    expect(isRecordedReadingAlert(a)).toBe(false);
    expect(personAlertSentence(a, 'mg/dL')).toContain('1 h 15 min');
  });

  it('sorts by historical event time rather than origin or input order', () => {
    const older = alert({ id: 2, horizon_min: 0, t_raised: '2026-10-05T23:00:00Z' });
    const newer = alert({ id: 1, t_raised: '2026-10-06T01:00:00Z' });
    const input = [older, newer];
    expect(sortAlertsNewestFirst(input).map((a) => a.id)).toEqual([1, 2]);
    expect(input.map((a) => a.id)).toEqual([2, 1]);
  });
});
