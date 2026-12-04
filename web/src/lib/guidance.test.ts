import { describe, expect, it } from 'vitest';
import { guidanceState } from './guidance';

const now = Date.parse('2026-12-04T12:00:00Z');
const fresh = { glucose: 110, timestamp: '2026-12-04T11:59:00Z', stale: false, synthetic: false, source: 'manual', forecastFresh: true, risks: [] as ('hypo' | 'hyper')[] };

describe('educational guidance state', () => {
  it('never treats synthetic or unknown-source data as a personal measurement', () => {
    expect(guidanceState({ ...fresh, glucose: 45, synthetic: true }, now)).toBe('demo');
    expect(guidanceState({ ...fresh, glucose: 45, source: 'unknown' }, now)).toBe('unavailable');
  });
  it('withholds current interpretation for stale, missing, future or invalid readings', () => {
    for (const patch of [{ stale: true }, { timestamp: null }, { timestamp: 'invalid' }, { timestamp: '2026-12-04T12:01:00Z' }, { timestamp: '2026-12-04T11:44:59Z' }, { glucose: null }, { glucose: NaN }]) {
      expect(guidanceState({ ...fresh, glucose: 45, ...patch }, now)).toBe('unavailable');
    }
  });
  it('keeps a predicted low distinct from a recorded low, and ignores an expired forecast', () => {
    expect(guidanceState({ ...fresh, risks: ['hypo'] }, now)).toBe('predicted-low');
    expect(guidanceState({ ...fresh, risks: ['hypo'], forecastFresh: false }, now)).toBe('general');
    expect(guidanceState({ ...fresh, glucose: 69, risks: ['hyper'] }, now)).toBe('recorded-low');
  });
  it('uses published educational boundaries, not model-configured alert thresholds', () => {
    expect(guidanceState({ ...fresh, glucose: 70 }, now)).toBe('general');
    expect(guidanceState({ ...fresh, glucose: 180 }, now)).toBe('general');
    expect(guidanceState({ ...fresh, glucose: 181 }, now)).toBe('recorded-high');
    expect(guidanceState({ ...fresh, glucose: 250 }, now)).toBe('recorded-very-high');
    expect(guidanceState({ ...fresh, risks: ['hyper'] }, now)).toBe('predicted-high');
  });
  it('prioritizes the current measurement over an opposing forecast and low risk over high risk', () => {
    expect(guidanceState({ ...fresh, glucose: 260, risks: ['hypo'] }, now)).toBe('recorded-very-high');
    expect(guidanceState({ ...fresh, risks: ['hyper', 'hypo'] }, now)).toBe('predicted-low');
  });
});
