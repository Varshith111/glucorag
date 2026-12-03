import { useQueryClient } from '@tanstack/react-query';
import { QrCode, Smartphone, Unplug, Watch } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { errorMessage } from '../api/errors';
import { DEVICES_KEY } from '../api/hooks';
import type { Device } from '../api/types';
import { useAccount, useApi } from '../auth/context';
import { describeDevice } from '../lib/devices';
import { ConfirmDialog } from './ConfirmDialog';
import { ErrorState, Skeleton } from './States';
import { ICON } from './icon';
import { PairingPanel } from './PairingPanel';
import { usePhonePairing } from './usePhonePairing';

/** Shared phone pairing and revocation workflow for Devices and Settings. */
export function DevicesSection() {
  const api = useApi();
  const queryClient = useQueryClient();
  const canPair = useAccount().role === 'person';
  const pair = usePhonePairing();
  const devices = pair.devices;
  const { hash, pathname } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const [target, setTarget] = useState<Device | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Relative times are as of the fetch; the list refetches when the window regains focus.
  const now = devices.dataUpdatedAt;

  useEffect(() => {
    if (hash === '#devices' && !devices.isPending) ref.current?.scrollIntoView({ block: 'start' });
  }, [hash, devices.isPending]);

  async function disconnect(device: Device) {
    setBusy(true);
    setError(null);
    try {
      await api.revokeDevice(device.id);
      await queryClient.invalidateQueries({ queryKey: DEVICES_KEY });
      setTarget(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section ref={ref} id="devices" className="sheet-section settings-section" aria-labelledby="devices-heading">
      <div className="settings-head">
        <h2 id="devices-heading">Connected devices</h2>
        {devices.data?.length === 0 ? (
          <p className="muted">No phone connected. Install the GlucoRAG phone app to stream readings from Juggluco or xDrip+.</p>
        ) : null}
      </div>
      <div className="device-body">
        {devices.isPending ? <Skeleton label="Loading connected devices" rows={2} /> : null}
        {devices.isError ? (
          <ErrorState error={devices.error} title="Connected devices could not be loaded." onRetry={() => void devices.refetch()} />
        ) : null}
        {devices.data?.length ? (
          <ul className="device-list">
            {devices.data.map((d) => (
              <li key={d.id} className="device-row">
                <div className="device-text">
                  <p className="device-name">{d.device}</p>
                  <p className="device-meta num">{describeDevice(d, now)}</p>
                </div>
                <button
                  type="button"
                  className="button button-danger-quiet"
                  aria-label={`Disconnect ${d.device}`}
                  onClick={() => {
                    setError(null);
                    setTarget(d);
                  }}
                >
                  <Unplug {...ICON} />
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <span role="status" className="saved">{pair.connected}</span>
        {canPair && pair.open ? <PairingPanel pairing={pair} /> : null}
        {canPair && !pair.open ? (
          <div className="device-actions">
            <button type="button" className="button button-primary" disabled={!devices.data} onClick={pair.start}>
              <QrCode {...ICON} />
              Connect a phone
            </button>
            <Link className="button" to="/help/phone" state={{ from: `${pathname}#devices` }}>
              <Smartphone {...ICON} />
              Get the phone app
            </Link>
            <Link className="button button-quiet" to="/help/watch" state={{ from: `${pathname}#devices` }}>
              <Watch {...ICON} />
              Install the watch app
            </Link>
          </div>
        ) : null}
      </div>
      <ConfirmDialog
        open={target !== null}
        title={`Disconnect ${target?.device ?? ''}?`}
        confirmLabel="Disconnect"
        busyLabel="Disconnecting"
        busy={busy}
        onConfirm={() => {
          if (target) void disconnect(target);
        }}
        onClose={() => setTarget(null)}
      >
        <p>It stops uploading readings until you sign in on it again.</p>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
