import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useApi } from '../auth/context';
import { ME_KEY } from '../api/hooks';
import type { HealthEvent } from '../api/types';
import { errorMessage } from '../api/errors';
import { Field } from './Field';
import { ErrorState } from './States';
import { formatDateTime, tryParseApiTime } from '../lib/time';

const KINDS: HealthEvent['kind'][] = ['meal', 'exercise', 'sleep', 'symptom', 'medication'];

export function EventTimeline() {
  const api = useApi();
  const cache = useQueryClient();
  const id = useId();
  const events = useQuery({ queryKey: [ME_KEY, 'events'], queryFn: ({ signal }) => api.events(signal) });
  const [kind, setKind] = useState<HealthEvent['kind']>('meal');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [deleting, setDeleting] = useState<number | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const timestamp = new Date(time);
    if (!time || !Number.isFinite(timestamp.getTime())) { setError('Choose a valid date and time.'); return; }
    if (!note.trim()) { setError('Add a short note describing the event.'); return; }
    setBusy(true); setError(null); setMessage('');
    try {
      await api.addEvent({ kind, timestamp: timestamp.toISOString(), note: note.trim(), label: null });
      await cache.invalidateQueries({ queryKey: [ME_KEY, 'events'] });
      setNote(''); setMessage('Event saved. It provides context only; the forecast model does not use it.');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  async function remove(eventId: number) {
    setBusy(true); setError(null); setMessage('');
    try {
      await api.deleteEvent(eventId);
      await cache.invalidateQueries({ queryKey: [ME_KEY, 'events'] });
      setDeleting(null); setMessage('Event deleted. Readings are unchanged.');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return <section className="sheet-section" aria-labelledby={`${id}-heading`}>
    <h2 id={`${id}-heading`}>Daily context</h2>
    <p>Record meals, activity, sleep, symptoms or medication events to discuss alongside your readings. These notes do not change forecasts or provide treatment advice.</p>
    <form className="form event-form" onSubmit={(e) => void save(e)}>
      <div className="form-row">
        <Field id={`${id}-kind`} label="Event type"><select id={`${id}-kind`} value={kind} onChange={(e) => setKind(e.target.value as HealthEvent['kind'])}>{KINDS.map((k) => <option key={k} value={k}>{k.charAt(0).toUpperCase() + k.slice(1)}</option>)}</select></Field>
        <Field id={`${id}-time`} label="Event time" hint="In your browser’s time zone."><input id={`${id}-time`} type="datetime-local" required value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      </div>
      <Field id={`${id}-note`} label="Note" hint="Up to 500 characters. Avoid identifying information."><textarea id={`${id}-note`} maxLength={500} required value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <button className="button" disabled={busy} type="submit">{busy ? 'Saving changes' : 'Save event'}</button>
    </form>
    {error ? <p className="form-error" role="alert">{error}</p> : null}
    <p role="status">{message}</p>
    {events.isPending ? <p>Loading events…</p> : null}
    {events.isError ? <ErrorState error={events.error} title="Events could not be loaded." onRetry={() => void events.refetch()} /> : null}
    {events.data?.length === 0 ? <p className="muted">No events yet. Add a note above to start your timeline.</p> : null}
    <ul className="event-list">{events.data?.map((event) => <li key={event.id}>
      <div><strong>{event.kind.charAt(0).toUpperCase() + event.kind.slice(1)}</strong><br /><time dateTime={event.timestamp}>{formatDateTime(tryParseApiTime(event.timestamp))}</time><p>{event.note}</p></div>
      {deleting === event.id ? <div><p>Delete this event? This cannot be undone.</p><button type="button" className="button" disabled={busy} onClick={() => void remove(event.id)}>Delete event</button> <button type="button" className="button button-quiet" disabled={busy} onClick={() => setDeleting(null)}>Cancel</button></div> : <button type="button" className="button button-quiet" onClick={() => setDeleting(event.id)}>Remove event</button>}
    </li>)}</ul>
  </section>;
}
