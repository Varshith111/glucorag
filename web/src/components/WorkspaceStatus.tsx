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
  return <section className={`workspace-status workspace-compact${demo ? ' workspace-demo' : ''}`} aria-label="Data settings">
    <div className="workspace-heading">
      <strong>{demo ? 'Demo data — not your glucose' : 'Personal data'}</strong>
      {info.deployment?.temporary_storage ? <span className="workspace-storage">Temporary storage · Keep your original readings</span> : null}
    </div>
    <details>
      <summary>{demo ? 'Demo & data settings' : 'Data & connection settings'}</summary>
      <p>{demo ? 'This demo is separate from your personal readings.' : 'Your own readings and connected devices.'}</p>
      <button className="button" type="button" onClick={() => openWorkspace(demo ? 'personal' : 'demo')}>
        {demo ? 'Return to personal data' : 'Try demo data'}
      </button>
      {info.deployment?.temporary_storage ? <p className="hosting-notice">{info.deployment.notice ?? 'Stored data may be lost on restart or deployment. Keep your own export; this is not a permanent health record.'}</p> : null}
      <dl className="workspace-facts">
        <div><dt>Reading source</dt><dd>{demo ? 'Demo data' : source === 'phone' ? 'Your phone' : source === 'manual' ? 'Entered by you' : source === 'import' ? 'Imported file' : 'Not recorded'}</dd></div>
        <div><dt>Latest reading</dt><dd>{info.readings.last ? formatDateTime(tryParseApiTime(info.readings.last)) : 'No readings yet'}</dd></div>
        <div><dt>Forecast calculated on</dt><dd>This website’s server</dd></div>
        <div><dt>Forecast status</dt><dd>{status.data ? status.data.fresh ? 'Up to date' : 'Needs recent readings' : 'Unavailable'}</dd></div>
        <div><dt>Forecast based on</dt><dd>{status.data?.prediction ? formatDateTime(tryParseApiTime(status.data.prediction.t0)) : 'No forecast yet'}</dd></div>
      </dl>
      <p>Your phone and watch can calculate forecasts separately. This website cannot check whether their sensor is connected now.</p>
      <p><Link to="/settings#devices">Manage devices</Link> · <Link to="/add">Add readings</Link></p>
      {demo ? <details><summary>Change or reset demo</summary><SampleDataButton /></details> : null}
    </details>
  </section>;
}
