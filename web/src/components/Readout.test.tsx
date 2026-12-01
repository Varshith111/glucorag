import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ForecastBand } from '../api/types';
import { Readout } from './Readout';

afterEach(cleanup);

describe('compact readout freshness', () => {
  it('withholds the forecast and its bounds when the last reading becomes stale', () => {
    const band: ForecastBand = {
      t0: '2021-08-06T12:58:00',
      horizons: [30, 60],
      low_quantile: 0.1,
      high_quantile: 0.9,
      low: [102, 90],
      median: [137, 145],
      high: [163, 180],
    };
    const { rerender } = render(<Readout compact current={118} trend={1.2} band={band} stale={false} />);
    expect(screen.getByText('137')).toBeTruthy();
    expect(screen.getByText(/102–163/)).toBeTruthy();

    rerender(<Readout compact current={118} trend={1.2} band={band} stale />);
    expect(screen.getByText('118')).toBeTruthy();
    expect(screen.queryByText('137')).toBeNull();
    expect(screen.queryByText(/102–163/)).toBeNull();
  });
});
