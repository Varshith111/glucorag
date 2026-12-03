import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MeInfo, MeStatus } from '../api/types';
import { guidanceState, type GuidanceState } from '../lib/guidance';
import { formatGlucose } from '../lib/units';
import '../styles/guidance.css';

const HEADINGS: Record<GuidanceState, string> = {
  demo: 'Learn what to do—not instructions for your glucose',
  unavailable: 'Check a current reading before acting',
  'recorded-low': 'A low reading was recorded: check your glucose now',
  'recorded-high': 'A high reading was recorded: check your glucose now',
  'recorded-very-high': 'A very high reading was recorded: check glucose and your sick-day plan',
  'predicted-low': 'A low is forecast—not confirmed',
  'predicted-high': 'A high is forecast—not confirmed',
  general: 'Build a plan for changes in glucose',
};

/** Reviewed educational content, not generative treatment advice. Historical alerts
 * never select the state: only the latest status and explicit provenance may do so. */
export function GlucoseGuidance({ me, status }: { me?: MeInfo; status?: MeStatus }) {
  const id = useId();
  // Expire recorded-reading context even when the user pauses server polling.
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const state = guidanceState({
    glucose: status?.status.last_glucose_mg_dl ?? null,
    timestamp: status?.status.last_reading ?? null,
    stale: status?.status.stale ?? true,
    synthetic: me?.workspace === 'demo' || me?.provenance?.synthetic === true,
    source: me?.provenance?.latest_source ?? null,
    forecastFresh: status?.fresh ?? false,
    risks: status?.status.risk.map((risk) => risk.type) ?? [],
  }, now);
  const unit = me?.unit ?? 'mg/dL';
  const value = (mg: number) => `${formatGlucose(mg, unit)} ${unit}`;
  const low = state === 'recorded-low' || state === 'predicted-low';
  const high = state === 'recorded-high' || state === 'recorded-very-high' || state === 'predicted-high';
  return <section className="glucose-guidance" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>What you can do next</h2>
    <p className="guidance-context"><strong>{HEADINGS[state]}</strong></p>
    <p>{state === 'demo'
      ? 'These readings are synthetic. Do not change food, exercise or medication because of this demonstration. The information below explains general diabetes self-care.'
      : 'Use your meter or CGM and follow its instructions if symptoms do not match the reading. This research website cannot confirm your current glucose or choose treatment for you. Follow your clinician’s personal care plan.'}</p>
    {state.startsWith('predicted') ? <p>A forecast alone is not a reason to take sugar, skip a meal, exercise to lower glucose, or change medication. Check your actual glucose first.</p> : null}
    {state === 'unavailable' ? <p>The reading is missing, older than 15 minutes, or its source cannot be established. Past alerts do not describe what is happening now.</p> : null}
    {state === 'recorded-low' ? <p>If a current device reading confirms glucose below {value(70)}, follow your low-glucose plan promptly. The food guidance below applies only when you are awake and can swallow safely.</p> : null}
    {state === 'recorded-very-high' ? <p>If a current measurement is {value(250)} or above, or you are ill, follow your sick-day plan and check ketones as instructed by your care team. High ketones require emergency medical care; do not try to correct them with exercise.</p> : null}
    <aside className="guidance-urgent" aria-label="When to get emergency help">
      <strong>Get emergency help for severe symptoms</strong>
      <p>Call your local emergency number for fainting, a seizure, severe confusion, inability to swallow safely, trouble breathing, fruity-smelling breath, or vomiting that prevents keeping fluids down. High ketones or glucose that stays at {value(300)} or above also need emergency care. Do not wait for this website to refresh.</p>
      <p>Do not give food or drink to someone who cannot swallow safely. A trained helper should use prescribed rescue glucagon according to its instructions, if available, and get emergency help.</p>
    </aside>
    <details className="guidance-topics">
      <summary>Food, activity, symptoms, sleep and medication</summary>
      <div className="guidance-grid">
        <section><h3>{low ? 'Food: prepare for or respond to a confirmed low' : 'Food and drinks'}</h3>
          <p>{low ? 'Keep a fast-acting carbohydrate source available. Do not skip or delay meals; check your glucose before changing what you eat.' : 'For everyday meals, consider non-starchy vegetables, lean protein or tofu, and portions of high-fiber carbohydrate foods such as whole grains or beans. Keep regular meal times; do not skip meals to correct a high.'}</p>
          <p>{high ? 'Choose water or an unsweetened drink instead of sugary drinks for routine hydration, unless you are treating a confirmed low. Follow any fluid restriction from your care team. Food and water do not replace treatment for persistent high glucose.' : 'For routine meals, favor water over sugary drinks. This is different from treating a confirmed low, when fast-acting sugar may be needed.'}</p>
          <p><strong>General adult low-glucose first aid:</strong> if a current meter/CGM reading is below {value(70)} and the person is awake and can swallow, CDC describes 15 g of fast-acting carbohydrate, then checking again after 15 minutes and repeating if still low. Examples include glucose tablets per the label or about 120 mL (½ cup) of juice or regular—not diet—soda. Chocolate and high-fat foods act more slowly. Once recovered, follow with a balanced snack or meal. Children may need different amounts; use their clinician’s plan. Seek medical help if the low persists, worsens or you need assistance.</p>
        </section>
        <section><h3>Activity and workouts</h3>
          <p>Do not exercise while glucose is low or you have low-glucose symptoms. Pause, check your glucose and follow your care plan before resuming.</p>
          <p>Do not use a hard workout to correct unexplained high glucose. Avoid exercise when ketones are elevated or you are unwell; seek medical advice. When well and within your care plan, gentle activity such as walking can be part of a regular routine—not a prescribed correction for this alert.</p>
          <p>Activity can lower glucose during and hours afterward, especially with insulin or some diabetes medicines. Agree on before/after checks and safe activity with your care team.</p>
        </section>
        <section><h3>Symptoms to notice</h3>
          <p>Shakiness, sweating, hunger, dizziness or confusion can occur with low glucose. Thirst, frequent urination, tiredness or blurred vision can occur with high glucose. Symptoms are not a diagnosis, and some people have no warning symptoms.</p>
          <p>Check an actual reading and follow your plan. Severe symptoms need urgent help even when the chart looks normal. Do not drive while low or symptomatic.</p>
        </section>
        <section><h3>Sleep and overnight patterns</h3>
          <p>Keep a regular sleep routine and discuss recurrent overnight lows, morning highs or sleep problems with your clinician. Sleep is not a treatment for an acute glucose problem; do not go to sleep to wait out low glucose or concerning symptoms.</p>
          <p>Follow your prescribed bedtime-check plan. This website does not provide dependable overnight alarms or background emergency monitoring.</p>
        </section>
        <section><h3>Medication safety</h3>
          <p>Take medication according to your prescription and written diabetes plan. Do not start, stop, skip, double or adjust insulin or other medicines based on this website or its forecasts.</p>
          <p>For missed doses, illness, vomiting or repeated lows/highs, contact your prescriber or pharmacist for medication-specific advice. The app does not know your dose, active insulin, kidney function or other conditions.</p>
        </section>
        <section><h3>When to contact your care team</h3>
          <p>Contact your diabetes team promptly for repeated lows, highs that persist despite your usual plan, illness, or uncertainty about what to do. Use emergency care for the warning signs above rather than waiting for a routine appointment.</p>
          <p>Bring readings, symptoms, meals, activity, sleep and medication timing. Your clinician can set individualized targets and review your treatment. This website cannot send a message or book an appointment for you.</p>
          <div className="guidance-actions"><Link to="/journal">Record symptoms or daily context</Link><Link to="/history">Prepare a report for your clinician</Link></div>
        </section>
      </div>
    </details>
    <p className="guidance-sources">General education, not an individualized treatment plan. Sources: <a href="https://www.cdc.gov/diabetes/treatment/treatment-low-blood-sugar-hypoglycemia.html" target="_blank" rel="noreferrer">CDC: low glucose</a>, <a href="https://www.cdc.gov/diabetes/about/diabetic-ketoacidosis.html" target="_blank" rel="noreferrer">CDC: ketoacidosis</a>, <a href="https://www.cdc.gov/diabetes/treatment/index.html" target="_blank" rel="noreferrer">CDC: managing glucose</a>, <a href="https://www.niddk.nih.gov/health-information/diabetes/overview/healthy-living-with-diabetes" target="_blank" rel="noreferrer">NIDDK: food, activity and sleep</a>. Content checked December 2026; not clinician-reviewed for this product.</p>
  </section>;
}
