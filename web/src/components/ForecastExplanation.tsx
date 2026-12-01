import type { MeInfo, MeStatus } from '../api/types';
import { formatApiTime } from '../lib/time';

export function ForecastExplanation({ me, status, warmText }: { me: MeInfo; status: MeStatus; warmText: string | null }) {
  const synthetic = me.workspace === 'demo' || me.provenance?.synthetic === true;
  return (
    <div className="insight-explanation">
      <p><strong>Readings show what was recorded. Forecasts estimate what comes next.</strong>{synthetic ? ' This is demo data, not a person’s glucose.' : ''}</p>
      <p>The shaded area shows a range of estimates. Actual glucose can fall outside it. A wider area means the model’s estimates are more spread out.</p>
      <p>The forecast uses the last {status.model.lookback_min} minutes of readings. Notes about meals or activity do not change it.</p>
      <p>{status.fresh && status.prediction ? `Based on the reading at ${formatApiTime(status.prediction.t0)}.` : 'There is no up-to-date forecast. Add recent readings to resume.'} {warmText}</p>
      <p className="caption">The simple chart shows the model’s q0.10–q0.90 range. These are model quantiles, not a validated probability of where your glucose will be. Do not use forecasts for treatment decisions.</p>
    </div>
  );
}
