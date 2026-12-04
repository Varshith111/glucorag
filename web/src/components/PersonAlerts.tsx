import type { StoredAlert, Unit } from '../api/types';
import { alertLabel, personAlertSentence } from '../lib/alerts';
import { formatWhen, tryParseApiTime, type WallTime } from '../lib/time';
import { AlertTypeIcon } from './StatusIcon';

interface Props {
  alerts: readonly StoredAlert[];
  unit: Unit;
  /** Times on this day show without a date. */
  today: WallTime | null;
}

/** Historical reading alerts and forecast warnings, with event time and the person's unit. */
export function PersonAlerts({ alerts, unit, today }: Props) {
  return (
    <ul className="alert-list person-alerts">
      {alerts.map((a) => {
        const raised = tryParseApiTime(a.t_raised);
        return (
          <li key={a.id} className="person-alert">
            <time className="alert-time num" dateTime={a.t_raised}>
              {formatWhen(raised, today)}
            </time>
            <span className="alert-type">
              <AlertTypeIcon type={a.type} />
              {alertLabel(a, true)}
            </span>
            <span className="alert-detail">{personAlertSentence(a, unit)}</span>
          </li>
        );
      })}
    </ul>
  );
}
