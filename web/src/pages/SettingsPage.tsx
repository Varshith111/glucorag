import { useQueryClient } from '@tanstack/react-query';
import { Download, LogOut, Trash2 } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, errorMessage } from '../api/errors';
import { ME_KEY, useMe } from '../api/hooks';
import type { MeInfo, ProfileInput, Sensitivity, Unit } from '../api/types';
import { useAccount, useApi, useAuth } from '../auth/context';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field, FieldError, PasswordInput } from '../components/Field';
import { describedBy } from '../lib/aria';
import { PageHeader } from '../components/PageHeader';
import { ProfileForm, type ProfileValues } from '../components/ProfileForm';
import { ErrorState, Skeleton } from '../components/States';
import { ICON } from '../components/icon';
import { DevicesSection } from '../components/DevicesSection';
import { saveBlob } from '../lib/download';
import { fmtInt, fmtQuantile } from '../lib/format';
import { formatDateTime, tryParseApiTime } from '../lib/time';
import { UNITS, formatGlucose } from '../lib/units';

const SENSITIVITIES: { key: Sensitivity; label: string; q: [number, number]; text: string }[] = [
  {
    key: 'standard',
    label: 'Standard warnings',
    q: [0.25, 0.75],
    text: 'Checks the narrower estimates. Fewer forecast warnings than the other options, but may miss a possible low or high they flag.',
  },
  {
    key: 'cautious',
    label: 'More warnings',
    q: [0.1, 0.9],
    text: 'Checks broader estimates. May warn when Standard warnings does not, including warnings that turn out to be false alarms.',
  },
  {
    key: 'very_cautious',
    label: 'Most warnings',
    q: [0.02, 0.98],
    text: 'Checks the broadest estimates. Can produce additional warnings that turn out not to happen.',
  },
];

/** Saves the full profile with one part changed; every section uses it. */
function useSaveProfile(me: MeInfo) {
  const api = useApi();
  const { refresh } = useAuth();
  const queryClient = useQueryClient();
  return async (patch: Partial<ProfileInput>) => {
    const p = me.profile;
    if (!p) throw new Error('Set up your profile first.');
    await api.saveProfile({
      age: p.age,
      gender: p.gender,
      bmi: p.bmi,
      diabetes_type: p.diabetes_type,
      sensitivity: p.sensitivity ?? 'standard',
      unit: me.unit,
      ...patch,
    });
    await queryClient.invalidateQueries({ queryKey: [ME_KEY] });
    await refresh();
  };
}

function Saved({ text }: { text: string | null }) {
  return (
    <span role="status" className="saved">
      {text}
    </span>
  );
}

function ProfileSection({ me }: { me: MeInfo }) {
  const save = useSaveProfile(me);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  async function submit(v: ProfileValues) {
    setError(null);
    setSaved(null);
    try {
      await save({ age: v.age, gender: v.gender, bmi: v.bmi, diabetes_type: v.diabetes_type });
      setSaved('Saved. New forecasts use these details.');
    } catch (err) {
      setError(errorMessage(err));
    }
  }
  return (
    <section className="sheet-section settings-section" aria-labelledby="profile-heading">
      <div className="settings-head">
        <h2 id="profile-heading">About you</h2>
        <p className="muted">The four facts the model reads with your readings.</p>
      </div>
      <ProfileForm
        initial={me.profile}
        unit={me.unit}
        withUnits={false}
        submitLabel="Save changes"
        busyLabel="Saving"
        onSubmit={submit}
        error={error}
        footer={<Saved text={saved} />}
      />
    </section>
  );
}


function SensitivitySection({ me }: { me: MeInfo }) {
  const save = useSaveProfile(me);
  const name = useId();
  const current = me.profile?.sensitivity;
  const [choice, setChoice] = useState<Sensitivity>(current ?? 'standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const unit = me.unit;
  const lowLine = formatGlucose(me.model.hypo_mg_dl, unit);
  const highLine = formatGlucose(me.model.hyper_mg_dl, unit);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await save({ sensitivity: choice });
      setSaved('Saved. New forecast warnings use this setting. Recorded-reading alerts are unchanged.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sheet-section settings-section" aria-labelledby="sensitivity-heading">
      <div className="settings-head">
        <h2 id="sensitivity-heading">Alert sensitivity</h2>
        <p className="muted">
          Choose how broadly the model checks for a possible low or high in the next hour. Broader estimates can produce more warnings,
          including false alarms; no option guarantees an earlier warning.
        </p>
        <p className="muted">
          All options use the same limits: low at or below {lowLine} {unit}, high at or above {highLine} {unit}.
          Alerts from recorded readings do not depend on this choice and can be saved before a forecast is ready.
        </p>
        <p className="muted">
          Low glucose can cause shakiness, sweating or confusion; repeated highs warrant care-team review.
          Symptoms alone cannot diagnose a low or high—check a current reading. <Link to="/notifications">Read glucose safety guidance</Link>.
        </p>
        <p className="muted">
          This changes forecast warnings only—not your readings, treatment or personal medical targets. Follow your clinician’s care plan.
        </p>
      </div>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <fieldset className="radio-cards" disabled={busy}>
          <legend className="visually-hidden">Alert sensitivity</legend>
          {SENSITIVITIES.map((s) => (
            <label key={s.key} className="radio-card">
              <input type="radio" name={name} value={s.key} checked={choice === s.key} onChange={() => { setChoice(s.key); setSaved(null); }} />
              <span className="radio-card-body">
                <span className="radio-card-title">
                  {s.label}
                  {current === s.key ? <span className="chip chip-clock">Current</span> : null}
                </span>
                <span className="radio-card-text">{s.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <details className="format-help">
          <summary>How warnings and repeat alerts work</summary>
          <p>
            These options select model estimates, not validated probabilities. They do not change the forecast itself.
            Forecast warnings check for a new crossing while the latest reading is still inside the relevant limit.
          </p>
          <ul>
            {SENSITIVITIES.map((s) => <li key={s.key}>{s.label}: {fmtQuantile(s.q[0])} for lows and {fmtQuantile(s.q[1])} for highs.</li>)}
          </ul>
          <p>
            The default high-forecast rule also requires the selected estimate to reach {formatGlucose(me.model.hyper_mg_dl + 10, unit)} {unit}
            {' '}({formatGlucose(10, unit)} {unit} above the high limit) at some point in the next hour. The low-forecast rule has no extra margin.
            Recorded high readings use {highLine} {unit}, without this forecast margin.
          </p>
          <p>
            Repeated readings during the same low or high event do not each create an alert. After recovery, another same-level event
            can be held back by the default 30-minute cooldown. Worsening to a severe low or high can create a separate higher-priority alert.
            Recorded-reading and forecast warnings have separate repeat-alert rules.
          </p>
          <p>Warnings can be missed or turn out not to happen. Synthetic demo results show software behavior, not clinical accuracy.</p>
        </details>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="submit" className="button button-primary" disabled={busy || choice === current}>
            {busy ? 'Saving' : 'Save changes'}
          </button>
          <Saved text={saved} />
        </div>
      </form>
    </section>
  );
}

function UnitsSection({ me }: { me: MeInfo }) {
  const save = useSaveProfile(me);
  const name = useId();
  const [unit, setUnit] = useState<Unit>(me.unit);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      await save({ unit });
      setSaved(`Saved. Values now show in ${unit}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sheet-section settings-section" aria-labelledby="units-heading">
      <div className="settings-head">
        <h2 id="units-heading">Units</h2>
        <p className="muted">Every value, chart and limit shows in this unit. 100 mg/dL is 5.6 mmol/L.</p>
      </div>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <fieldset className="field options-field">
          <legend>Glucose units</legend>
          <div className="options">
            {UNITS.map((u) => (
              <label key={u} className="option">
                <input type="radio" name={name} value={u} checked={unit === u} onChange={() => setUnit(u)} />
                <span>
                  {u} <span className="muted num">(target {u === 'mmol/L' ? '3.9–10.0' : '70–180'})</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="form-actions">
          <button type="submit" className="button button-primary" disabled={busy || unit === me.unit}>
            {busy ? 'Saving' : 'Save changes'}
          </button>
          <Saved text={saved} />
        </div>
      </form>
    </section>
  );
}

function DataSection({ me }: { me: MeInfo }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = me.readings.count;
  const first = tryParseApiTime(me.readings.first);
  const last = tryParseApiTime(me.readings.last);

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      const { blob, filename } = await api.exportReadings();
      saveBlob(blob, filename);
    } catch (err) {
      setExportError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  async function deleteReadings() {
    setBusy(true);
    setError(null);
    try {
      await api.deleteReadings();
      await queryClient.invalidateQueries({ queryKey: [ME_KEY] });
      setConfirm(false);
      navigate('/setup/data');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sheet-section settings-section" aria-labelledby="data-heading">
      <div className="settings-head">
        <h2 id="data-heading">Your data</h2>
        <p className="muted num">
          {count
            ? `${fmtInt(count)} ${count === 1 ? 'reading' : 'readings'}, from ${formatDateTime(first)} to ${formatDateTime(last)}.`
            : 'No readings yet.'}
        </p>
      </div>
      <div className="settings-actions">
        <div className="settings-action">
          <button type="button" className="button" disabled={exporting || count === 0} onClick={() => void exportCsv()}>
            <Download {...ICON} />
            {exporting ? 'Exporting' : 'Export readings'}
          </button>
          <p className="field-hint">A CSV of every reading, with times in your time zone.</p>
          {exportError ? <FieldError>{exportError}</FieldError> : null}
        </div>
        <div className="settings-action">
          <button type="button" className="button button-danger-quiet" disabled={count === 0} onClick={() => setConfirm(true)}>
            <Trash2 {...ICON} />
            Delete readings
          </button>
          <p className="field-hint">Keeps your account and settings.</p>
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Delete all your readings?"
        confirmLabel="Delete readings"
        busyLabel="Deleting readings"
        busy={busy}
        onConfirm={() => void deleteReadings()}
        onClose={() => setConfirm(false)}
      >
        <p>
          Delete {fmtInt(count)} {count === 1 ? 'reading' : 'readings'}, all forecasts and alerts. Your account and settings stay.
          This cannot be undone.
        </p>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}


function PasswordForm() {
  const api = useApi();
  const id = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(null);
    const errs = {
      current: current ? undefined : 'Enter your current password.',
      next: next.length >= 10 ? undefined : 'Use at least 10 characters.',
    };
    setErrors(errs);
    if (errs.current || errs.next) return;
    setBusy(true);
    try {
      await api.changePassword(current, next);
      setCurrent('');
      setNext('');
      setSaved('Password changed. Other devices are signed out.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setErrors({ current: 'This is not your current password.' });
      else if (err instanceof ApiError && err.status === 422) setErrors({ next: err.message });
      else setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form password-form" onSubmit={(e) => void submit(e)} noValidate>
      <h3>Change password</h3>
      <Field id={`${id}-current`} label="Current password" error={errors.current}>
        <PasswordInput
          id={`${id}-current`}
          name="current-password"
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          aria-invalid={errors.current ? true : undefined}
          aria-describedby={describedBy(`${id}-current`, false, Boolean(errors.current))}
        />
      </Field>
      <Field id={`${id}-new`} label="New password" hint="At least 10 characters." error={errors.next}>
        <PasswordInput
          id={`${id}-new`}
          name="new-password"
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          aria-invalid={errors.next ? true : undefined}
          aria-describedby={describedBy(`${id}-new`, true, Boolean(errors.next))}
        />
      </Field>
      {errors.form ? (
        <p className="form-error" role="alert">
          {errors.form}
        </p>
      ) : null}
      <div className="form-actions">
        <button type="submit" className="button" disabled={busy}>
          {busy ? 'Changing password' : 'Change password'}
        </button>
        <Saved text={saved} />
      </div>
    </form>
  );
}

function AccountSection({ me }: { me: MeInfo | null }) {
  const api = useApi();
  const account = useAccount();
  const { signOut, clear } = useAuth();
  const id = useId();
  const [confirm, setConfirm] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const person = account.role === 'person';
  const count = me?.readings.count ?? 0;

  async function deleteAccount() {
    if (!password) {
      setError('Enter your password to confirm.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.deleteAccount(password);
      // The router's gate moves the signed-out page to Welcome.
      clear('Your account and all its data were deleted.', '/welcome');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 403 ? 'This password is not correct.' : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <section className="sheet-section settings-section" aria-labelledby="account-heading">
      <div className="settings-head">
        <h2 id="account-heading">Account</h2>
        <p className="muted">
          Signed in as <strong className="account-email">{account.email}</strong>
          {person ? '' : ', a clinician account'}.
        </p>
      </div>
      <div className="account-grid">
        <PasswordForm />
        <div className="account-side">
          <div className="settings-action">
            <button
              type="button"
              className="button"
              onClick={() => {
                setSignOutError(null);
                signOut().catch((err: unknown) => setSignOutError(errorMessage(err)));
              }}
            >
              <LogOut {...ICON} />
              Sign out
            </button>
            {signOutError ? <FieldError>{signOutError}</FieldError> : null}
          </div>
          {person ? (
            <div className="settings-action">
              <button type="button" className="button button-danger-quiet" onClick={() => setConfirm(true)}>
                <Trash2 {...ICON} />
                Delete account
              </button>
              <p className="field-hint">Deletes the account and everything in it.</p>
            </div>
          ) : null}
        </div>
      </div>
      {person ? (
        <ConfirmDialog
          open={confirm}
          title="Delete your account?"
          confirmLabel="Delete account"
          busyLabel="Deleting account"
          busy={busy}
          onConfirm={() => void deleteAccount()}
          onClose={() => {
            setConfirm(false);
            setPassword('');
            setError(null);
          }}
        >
          <p>
            Delete your account, {fmtInt(count)} {count === 1 ? 'reading' : 'readings'}, all forecasts and alerts, and your settings.
            This cannot be undone. Export your readings first if you want a copy.
          </p>
          <Field id={`${id}-confirm-password`} label="Your password" error={error}>
            <PasswordInput
              id={`${id}-confirm-password`}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy(`${id}-confirm-password`, false, Boolean(error))}
            />
          </Field>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}

export function SettingsPage() {
  const account = useAccount();
  const person = account.role === 'person';
  const me = useMe(person);
  const sections = person && me.data?.profile ? me.data : null;

  return (
    <>
      <PageHeader title="Settings">
        <p className="page-lede">Make the display yours, manage your connections and stay in control of your data.</p>
        <nav className="settings-jumps" aria-label="Settings sections">
          {person && me.data?.profile ? (
            <>
              <a href="#profile-heading">Profile</a>
              <a href="#units-heading">Display</a>
              <a href="#sensitivity-heading">Alerts</a>
            </>
          ) : null}
          {me.data || !person ? <a href="#devices">Devices</a> : null}
          {sections ? <a href="#data-heading">Your data</a> : null}
          {!person || me.data ? <a href="#account-heading">Account</a> : null}
        </nav>
      </PageHeader>
      <div className="sheet settings-sheet">
        {person && me.isPending ? (
          <section className="sheet-section">
            <Skeleton label="Loading your settings" rows={6} />
          </section>
        ) : null}
        {person && me.isError ? (
          <section className="sheet-section">
            <ErrorState error={me.error} title="Your settings could not be loaded." onRetry={() => void me.refetch()} />
          </section>
        ) : null}
        {person && me.data && !me.data.profile ? (
          <section className="sheet-section prose-block">
            <h2>Set up your profile</h2>
            <p>
              Forecasts need four facts about you. <Link to="/setup">Set up your profile</Link> here, or connect your phone below and
              set it up in the app.
            </p>
          </section>
        ) : null}
        {sections ? (
          <>
            <ProfileSection me={sections} />
            <SensitivitySection me={sections} />
            <UnitsSection me={sections} />
            <DataSection me={sections} />
          </>
        ) : null}
        {me.data || !person ? <DevicesSection /> : null}
        {!person || me.data ? <AccountSection me={me.data ?? null} /> : null}
      </div>
    </>
  );
}
