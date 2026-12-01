import type { MeInfo, MeStatus } from '../api/types';
import { formatApiTime } from '../lib/time';

export function ForecastExplanation({ me, status, warmText }: { me: MeInfo; status: MeStatus; warmText: string | null }) {
  const synthetic = me.workspace === 'demo' || me.provenance?.synthetic === true;
  return (
    <details className="sheet-section disclosure-section forecast-explanation">
      <summary>What this forecast can—and cannot—tell you</summary>
      <div className="insight-explanation">
        <p><strong>Readings are inputs; forecasts are estimates.</strong> The solid trace shows recorded glucose{synthetic ? ' generated for this synthetic demonstration' : ''}. The dashed trace and shaded ribbons estimate what may follow; they are not new measurements.</p>
        <p>The model uses approximately {status.model.lookback_min} minutes of recent glucose context to estimate up to {status.model.horizon_min} minutes ahead. Personal settings influence alert thresholds, not a guarantee of what will happen. Event notes are annotations, not proof of why glucose changed.</p>
        <p><strong>Uncertainty is nominal.</strong> Ribbon labels describe model quantiles, not validated probabilities for you. Wider ribbons indicate more model spread; even a narrow ribbon can miss the next reading.</p>
        <p><strong>{status.fresh ? 'Current forecast.' : 'No current forecast.'}</strong> {status.fresh && status.prediction ? `Made from the reading at ${formatApiTime(status.prediction.t0)}.` : status.status.stale ? 'The latest reading is stale. A historical forecast does not describe your glucose now.' : 'The model needs a recent, sufficiently continuous run of readings before a current forecast is available.'} {warmText}</p>
        <p className="caption">Research explanation only. Do not use predictions or alerts for dosing or treatment decisions.</p>
      </div>
    </details>
  );
}
