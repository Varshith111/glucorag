import { Link } from 'react-router-dom';
import { useMe, useMeStatus } from '../api/hooks';
import { openWorkspace } from '../lib/workspace';
import { formatDateTime, tryParseApiTime } from '../lib/time';
import { SampleDataButton } from './AddDataChoices';
import { useRefresh } from './refresh';
import '../styles/workspace.css';

export function WorkspaceStatus() {
  const { paused } = useRefresh();
  const me = useMe();
  const status = useMeStatus(paused);
  const info = me.data;
  if (!info) return null;
  const demo = info.workspace === 'demo';
  const source = info.provenance?.latest_source ?? 'unknown';
  return <section className={`workspace-status${demo ? ' workspace-demo' : ''}`} aria-label="Dataset and connection status">
    <div className="workspace-heading">
      <strong>{demo ? 'Demo — synthetic readings' : 'Personal readings'}</strong>
      <button className="button button-quiet" type="button" onClick={() => openWorkspace(demo ? 'personal' : 'demo')}>
        {demo ? 'Return to personal data' : 'Open demo workspace'}
      </button>
    </div>
    {demo ? <p>Not your glucose. Scenarios and annotations here are separate from your personal data.</p> : null}
    {info.deployment?.temporary_storage ? <p className="hosting-notice">{info.deployment.notice ?? 'Temporary demonstration: stored data may be lost on restart or deployment. Keep your own export; do not use this site as your health record.'}</p> : null}
    <details>
      <summary>Data source and connection details</summary>
      <dl className="workspace-facts">
        <div><dt>Reading source</dt><dd>{demo ? 'Synthetic demonstration' : source === 'phone' ? 'Uploaded by your phone' : source === 'manual' ? 'Manually entered' : source === 'import' ? 'Imported file' : 'Not recorded'}</dd></div>
        <div><dt>Latest reading</dt><dd>{info.readings.last ? formatDateTime(tryParseApiTime(info.readings.last)) : 'No readings yet'}</dd></div>
        <div><dt>Forecast computation</dt><dd>Server (this website)</dd></div>
        <div><dt>Forecast state</dt><dd>{status.data ? status.data.fresh ? 'Based on recent readings' : 'Not current — add recent readings to resume' : 'Status unavailable'}</dd></div>
        <div><dt>Forecast based on</dt><dd>{status.data?.prediction ? formatDateTime(tryParseApiTime(status.data.prediction.t0)) : 'No forecast yet'}</dd></div>
        <div><dt>Reading age</dt><dd>{status.data?.status.minutes_since_last != null ? `${Math.max(0, Math.floor(status.data.status.minutes_since_last))} minutes` : 'No reading time available'}</dd></div>
      </dl>
      <p>The phone and watch can compute locally. This website cannot verify their current computation mode or sensor connection. A phone upload does not prove a sensor is connected now.</p>
      <p><Link to="/settings#devices">Manage connected devices</Link> or <Link to="/add">add readings</Link>.</p>
    </details>
    {demo ? <details><summary>Choose or reset a demo scenario</summary><p>Replaces this demo’s readings and annotations. Personal data is unchanged.</p><SampleDataButton /></details> : null}
  </section>;
}
