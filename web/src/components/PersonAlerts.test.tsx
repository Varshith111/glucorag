import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { StoredAlert } from '../api/types';
import { AlertRow } from './AlertRow';
import { PersonAlerts } from './PersonAlerts';

const recorded: StoredAlert = {
  id: 12,
  patient_id: 'patient-1',
  type: 'hypo',
  horizon_min: 0,
  severity: 'high',
  t_raised: '2026-10-06T04:02:00+05:30',
  t0: null,
  model_version: null,
  details: { origin: 'reading', value_mg_dl: 63, threshold_mg_dl: 70 },
};

afterEach(cleanup);

describe('historical reading alert consumers', () => {
  it('keeps the stored timestamp and actual measurement in the personal row', () => {
    const { container } = render(<PersonAlerts alerts={[recorded]} unit="mmol/L" today={null} />);
    expect(container.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-06T04:02:00+05:30');
    expect(container.querySelector('.alert-detail')?.textContent).toContain('3.5 mmol/L');
    expect(container.querySelector('.alert-type')?.textContent).not.toMatch(/predict/i);
    expect(container.textContent).not.toMatch(/likely|in (about )?0 min/i);
  });

  it('keeps staff details historical even if a zero-horizon legacy entry has model metadata', () => {
    const { container } = render(<ul><AlertRow alert={{ ...recorded, details: { value_mg_dl: 63 }, t0: '2026-10-07T00:00:00Z', model_version: 'old-model' }} showPatient={false} /></ul>);
    expect(container.querySelector('time')?.getAttribute('datetime')).toBe('2026-10-06T04:02:00+05:30');
    expect(container.querySelector('.alert-detail')?.textContent).toContain('63 mg/dL');
    expect(container.querySelector('.alert-type')?.textContent).not.toMatch(/predict/i);
    const details = container.querySelector('.alert-meta');
    expect(details?.hasAttribute('hidden')).toBe(true);
    fireEvent.click(screen.getByRole('button'));
    expect(details?.hasAttribute('hidden')).toBe(false);
    expect(details?.textContent).not.toMatch(/forecast|old-model/i);
    expect(container.textContent).not.toMatch(/in (about )?0 min/i);
  });
});
