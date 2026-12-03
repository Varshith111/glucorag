import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi } from '../auth/context';
import { ME_KEY } from '../api/hooks';
import { errorMessage } from '../api/errors';
import { formatDateTime, tryParseApiTime } from '../lib/time';

export function ImportBatches() {
  const api = useApi();
  const cache = useQueryClient();
  const batches = useQuery({ queryKey: [ME_KEY, 'imports'], queryFn: ({ signal }) => api.imports(signal) });
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  async function undo(id: string) {
    setBusy(true); setError(null); setMessage('');
    try {
      await api.undoImport(id);
      await cache.invalidateQueries({ queryKey: [ME_KEY] });
      setConfirm(null); setMessage('Import undone. Other readings were kept; forecasts were refreshed.');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  return <section className="sheet-section" aria-labelledby="import-batches-title">
    <h2 id="import-batches-title">Your imports</h2>
    <p>Undo removes only readings added by that import. Readings that were already present are kept.</p>
    {batches.isPending ? <p>Loading imports…</p> : null}
    {batches.isError ? <p role="alert">{errorMessage(batches.error)} <button type="button" className="button" onClick={() => void batches.refetch()}>Retry</button></p> : null}
    {batches.data?.length === 0 ? <p className="muted">No tracked imports in this workspace yet.</p> : null}
    <ul className="import-batch-list">{batches.data?.map((batch) => <li key={batch.id}>
      <div><strong>{batch.count} readings</strong><p>Imported {formatDateTime(tryParseApiTime(batch.created_at))}</p><p>{formatDateTime(tryParseApiTime(batch.first))} to {formatDateTime(tryParseApiTime(batch.last))}</p></div>
      {confirm === batch.id ? <div><p>Remove these {batch.count} readings and rebuild derived forecasts?</p><button className="button" type="button" disabled={busy} onClick={() => void undo(batch.id)}>Confirm undo</button> <button className="button button-quiet" type="button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button></div> : <button className="button" type="button" onClick={() => setConfirm(batch.id)}>Undo this import</button>}
    </li>)}</ul>
    {error ? <p className="form-error" role="alert">{error}</p> : null}<p role="status">{message}</p>
  </section>;
}
