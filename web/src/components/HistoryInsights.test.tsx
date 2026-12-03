import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { summarizeWindow, weekComparison } from '../lib/stats';
import { DAY, MINUTE } from '../lib/time';
import { SupportedRanges, WeekComparisonPanel, WindowStatistics } from './HistoryInsights';

function readings(days: number) {
  return Array.from({ length: days * 96 }, (_, i) => ({ t: (i + 1) * 15 * MINUTE, v: i < 7 * 96 ? 100 : 200 }));
}

afterEach(cleanup);

describe('history insight presentation', () => {
  it('withholds GMI on the shorter selected window despite complete coverage', () => {
    const { container } = render(<WindowStatistics summary={summarizeWindow(readings(1), 0, DAY)} unit="mg/dL" />);
    expect(container.querySelector('details')?.open).toBe(false);
    expect(screen.getByText('More statistics')).toBeTruthy();
    expect(screen.getByText('Needs 14 days of evidence with at least 70% coverage.')).toBeTruthy();
    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.getByText('96')).toBeTruthy();
  });

  it('distinguishes in-range supported time from missing hours in the selected window', () => {
    render(<WindowStatistics summary={summarizeWindow(readings(1).slice(0, 48), 0, DAY)} unit="mg/dL" />);
    expect(screen.getByText('100.0%')).toBeTruthy();
    expect(screen.getByText('50.0%')).toBeTruthy();
    expect(screen.getByText(/12.0 of 24.0 hours/)).toBeTruthy();
    expect(screen.getByText(/Missing hours are not counted as in range/)).toBeTruthy();
  });

  it('does not turn sparse readings into time in range', () => {
    render(<SupportedRanges summary={summarizeWindow([{ t: DAY, v: 100 }], 0, DAY)} unit="mmol/L" />);
    expect(screen.getByText(/Missing data is not treated as time in range/)).toBeTruthy();
  });

  it('uses converted glucose deltas and percentage-point range changes', () => {
    render(<WeekComparisonPanel comparison={weekComparison(readings(14))} unit="mmol/L" />);
    fireEvent.click(screen.getByText('Compare weeks'));
    const rows = screen.getAllByRole('row');
    const averageChange = rows[1]?.lastElementChild?.textContent ?? '';
    const rangeChange = rows[2]?.lastElementChild?.textContent ?? '';
    expect(Math.abs(Number.parseFloat(averageChange) - 100 / 18.0182)).toBeLessThan(0.051);
    expect(Number.parseFloat(rangeChange)).toBe(-100);
  });

  it('withholds all changes for a partial week rather than comparing unequal evidence', () => {
    render(<WeekComparisonPanel comparison={weekComparison(readings(8))} unit="mg/dL" />);
    fireEvent.click(screen.getByText('Compare weeks'));
    expect(screen.getAllByText('Insufficient data')).toHaveLength(4);
    expect(screen.getByText(/both weeks need seven days of evidence and at least 70% coverage/)).toBeTruthy();
  });
});
