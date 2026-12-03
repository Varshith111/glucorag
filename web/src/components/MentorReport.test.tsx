import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HealthEvent, MeAccuracy, MeInfo } from '../api/types';
import { summarizeWindow } from '../lib/stats';
import { DAY } from '../lib/time';
import { ForecastEvaluation, MentorReport, MentorReportHeader, ReportEvents } from './MentorReport';

const me: MeInfo = {
  email: 'person@example.com', role: 'person', unit: 'mg/dL', profile: null,
  workspace: 'demo', readings: { count: 0, first: null, last: null },
  model: { version: 'test-model', interval_min: 15, lookback_min: 120, horizon_min: 60, data_gap_min: 60, hypo_mg_dl: 70, hyper_mg_dl: 180 },
};
const accuracy: MeAccuracy = {
  days: 7, horizon_min: 30, count: 3, min_count: 20, median_abs_error_mg_dl: null,
  window_start: '2026-01-01T00:00:00Z', window_end: '2026-01-08T00:00:00Z',
  evaluation_start: '2026-01-02T00:00:00Z', evaluation_end: '2026-01-03T00:00:00Z',
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('mentor report', () => {
  it('reveals report context without printing before the reader is ready', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { container } = render(<MentorReport synthetic><div className="report-details" id="history-report-details">Report context</div></MentorReport>);
    const create = screen.getByRole('button', { name: 'Create a report' });
    expect(create.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.report-expanded')).toBeNull();
    fireEvent.click(create);
    expect(screen.getByRole('button', { name: 'Close report' }).getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.report-expanded')).toBeTruthy();
    expect(print).not.toHaveBeenCalled();
  });

  it('includes closed disclosures when printing and restores the screen afterward', () => {
    const { container } = render(<MentorReport synthetic>
      <details><summary>More statistics</summary><p>Detailed statistics</p></details>
      <details open><summary>Compare weeks</summary><p>Comparison</p></details>
    </MentorReport>);
    const details = container.querySelectorAll('details');
    window.dispatchEvent(new Event('beforeprint'));
    expect([...details].every((detail) => detail.open)).toBe(true);
    window.dispatchEvent(new Event('afterprint'));
    expect(details[0]?.open).toBe(false);
    expect(details[1]?.open).toBe(true);
  });

  it('keeps synthetic provenance and model metadata with the print action', () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<MentorReportHeader me={me} summary={summarizeWindow([], 0, DAY)} updatedAt={DAY} />);
    expect(screen.getByText(/SYNTHETIC DATA/)).toBeTruthy();
    expect(screen.getByText('test-model')).toBeTruthy();
    expect(screen.getByText(/Source counts describe the workspace/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Print / Save PDF' }));
    expect(print).toHaveBeenCalledOnce();
  });

  it('retains actual evidence bounds, horizon and synthetic labels below the minimum count', () => {
    render(<ForecastEvaluation me={me} accuracy={accuracy} loading={false} failed={false} />);
    expect(screen.getByText(/Synthetic-data evaluation: 3 matched 30-minute forecasts/).textContent).toContain('matched readings from');
    expect(screen.getByText(/at least 20 matched forecasts/)).toBeTruthy();
    expect(screen.getByText(/Evaluation query window/)).toBeTruthy();
    expect(screen.getByText(/not a future error bound/)).toBeTruthy();
  });

  it('does not report an error estimate when evaluation failed', () => {
    render(<ForecastEvaluation me={me} accuracy={{ ...accuracy, count: 30, median_abs_error_mg_dl: 12 }} loading={false} failed />);
    expect(screen.getByText(/Evaluation could not be loaded/)).toBeTruthy();
    expect(screen.queryByText(/Median absolute error 12/)).toBeNull();
  });

  it('shows read-only events only within the selected elapsed-time window', () => {
    const start = Date.parse('2026-01-01T00:00:00Z');
    const event = (id: number, timestamp: string, note: string): HealthEvent => ({ id, timestamp, note, kind: 'meal', label: null });
    render(<ReportEvents start={start} end={start + DAY} loading={false} failed={false} events={[
      event(1, '2026-01-01T00:00:00Z', 'Excluded start'),
      event(2, '2026-01-01T12:00:00Z', 'Lunch note'),
      event(3, '2026-01-02T00:00:00Z', 'Included end'),
      event(4, '2026-01-02T00:01:00Z', 'Outside window'),
    ]} />);
    expect(screen.queryByText('Excluded start')).toBeNull();
    expect(screen.getByText('Lunch note')).toBeTruthy();
    expect(screen.getByText('Included end')).toBeTruthy();
    expect(screen.queryByText('Outside window')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/do not change forecasts/)).toBeTruthy();
  });
});
