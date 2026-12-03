import type { Unit } from '../api/types';
import type { ChartRow } from '../lib/forecast';
import { PERSON_RIBBONS } from '../lib/ribbons';
import { useMediaQuery } from '../lib/useMediaQuery';
import type { WallTime } from '../lib/time';
import { formatGlucose } from '../lib/units';
import { ForecastChart } from './ForecastChart';
import '../styles/simple-charts.css';

interface Props {
  rows: ChartRow[];
  start: WallTime;
  end: WallTime;
  t0: WallTime | null;
  t0Label: string;
  hypo: number;
  hyper: number;
  unit: Unit;
  withFan: boolean;
  /** Spoken description of the chart. */
  summary: string;
  height?: { wide: number; narrow: number };
  /** Reveal the full technical ribbons and quantile legend. */
  detail?: boolean;
}

/** A person's glucose chart; technical forecast detail is opt-in. */
export function GlucoseFigure({ rows, start, end, t0, t0Label, hypo, hyper, unit, withFan, summary, height = { wide: 340, narrow: 260 }, detail = false }: Props) {
  const narrow = useMediaQuery('(max-width: 599.98px)');
  const hasEstimatedRange = withFan && rows.some((row) => row.estimatedRange != null);
  return (
    <figure className={`chart${detail ? '' : ' chart-simple'}`}>
      <p className="visually-hidden">{summary}</p>
      <div className="chart-plot" aria-hidden="true">
        <ForecastChart
          rows={rows}
          start={start}
          end={end}
          t0={t0}
          t0Label={t0Label}
          low={hypo}
          high={hyper}
          height={narrow ? height.narrow : height.wide}
          maxTicks={narrow ? 4 : 7}
          unit={unit}
          ribbons={PERSON_RIBBONS}
          simple={!detail}
        />
      </div>
      <figcaption className="chart-legend">
        <span className="key key-reading">Readings</span>
        {withFan ? (
          <>
            <span className="key key-median">{detail ? PERSON_RIBBONS.median : 'Forecast'}</span>
            {detail ? (
              <>
                <span className="key ribbon-inner">{PERSON_RIBBONS.inner}</span>
                <span className="key ribbon-mid">{PERSON_RIBBONS.mid}</span>
                <span className="key ribbon-outer">{PERSON_RIBBONS.outer}</span>
              </>
            ) : hasEstimatedRange ? <span className="key ribbon-mid">Estimated range</span> : null}
          </>
        ) : null}
        <span className="key-note num">
          Target {formatGlucose(hypo, unit)}–{formatGlucose(hyper, unit)} {unit}
        </span>
      </figcaption>
      {withFan ? (
        <p className="caption">
          {detail
            ? 'Shaded ranges show nominal model quantiles, not validated probabilities or guaranteed outcomes.'
            : 'Forecasts are estimates, not readings.'}
        </p>
      ) : null}
      {!detail && hasEstimatedRange ? (
        <details className="chart-range-help">
          <summary>What does the range mean?</summary>
          <p className="caption">
            The shaded range runs from the model’s q0.10 to q0.90 estimates; the dashed line is its median estimate.
            These are model quantiles, not validated probabilities or guaranteed outcomes. Readings can fall outside the range.
          </p>
        </details>
      ) : null}
    </figure>
  );
}
