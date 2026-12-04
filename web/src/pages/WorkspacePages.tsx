import { Link } from 'react-router-dom';
import { useMe, useMeAlerts, useMeStatus } from '../api/hooks';
import { DevicesSection } from '../components/DevicesSection';
import { EventTimeline } from '../components/EventTimeline';
import { PageHeader } from '../components/PageHeader';
import { PersonAlerts } from '../components/PersonAlerts';
import { GlucoseGuidance } from '../components/GlucoseGuidance';
import { ErrorState, Skeleton } from '../components/States';
import { useRefresh } from '../components/refresh';
import { tryParseApiTime } from '../lib/time';
import '../styles/workspace.css';

export function NotificationsPage() {
  const { paused } = useRefresh();
  const me = useMe();
  const alerts = useMeAlerts(100, paused);
  const status = useMeStatus(paused);
  return <>
    <PageHeader title="Your alerts" refresh={{ updatedAt: alerts.dataUpdatedAt }}>
      <p className="page-lede">Review recorded lows and highs, next-hour forecast warnings and data gaps in this workspace.</p>
    </PageHeader>
    <GlucoseGuidance me={me.isError ? undefined : me.data} status={status.isError ? undefined : status.data} />
    <div className="sheet">
      <section className="sheet-section">
        <p>This is alert history, not a live emergency service. A recorded low or high describes a stored reading at the time shown; a forecast warning describes an estimate, not a measurement. Check the <Link to="/">Overview</Link> for the latest reading and forecast.</p>
        <p>Recorded-reading alerts do not need a ready forecast. Forecast warnings may be unavailable while the model warms up, during data gaps or after a prediction failure. The website does not send background or emergency notifications, including when it is closed.</p>
        {me.data?.workspace === 'demo' || me.data?.provenance?.synthetic ? <p className="muted">Synthetic data: these alerts demonstrate software behavior, not your glucose or clinical accuracy. Demo and personal alert histories stay separate.</p> : null}
        {me.isPending || alerts.isPending ? <Skeleton label="Loading your alerts" rows={4} /> : null}
        {me.isError ? <ErrorState error={me.error} title="Your settings could not be loaded." onRetry={() => void me.refetch()} /> : null}
        {alerts.isError ? <ErrorState error={alerts.error} title="Alerts could not be loaded." onRetry={() => void alerts.refetch()} /> : null}
        {alerts.data && me.data ? alerts.data.length ? <>
          <p className="caption">Showing the latest {alerts.data.length} alerts, up to 100. Times use your browser’s time zone.</p>
          <PersonAlerts alerts={alerts.data} unit={me.data.unit} today={tryParseApiTime(status.data?.now)} />
        </> : <p className="muted">No alerts have been recorded in this workspace. An empty history does not mean your glucose is safe or that readings are current. Check the latest reading and its timestamp in the Overview; do not wait for a website alert if you have symptoms.</p> : null}
      </section>
    </div>
  </>;
}

export function JournalPage() {
  return <>
    <PageHeader title="Your daily journal">
      <p className="page-lede">Meals, movement and notes to discuss alongside your glucose history.</p>
    </PageHeader>
    <div className="sheet"><EventTimeline /></div>
  </>;
}

export function DevicesPage() {
  return <>
    <PageHeader title="Your devices">
      <p className="page-lede">Connect a phone, manage access and learn how watch forecasting works.</p>
    </PageHeader>
    <div className="sheet">
      <DevicesSection />
      <section className="sheet-section prose-block">
        <h2>Where readings come from</h2>
        <p>The website does not measure glucose. The Android app can receive readings from Juggluco or xDrip+ and upload them when connected. Phone uploads go to personal data, never the demonstration workspace.</p>
        <p>Your Galaxy Watch4 Classic cannot measure glucose with its built-in sensors. The watch can compute forecasts locally from explicitly simulated history, or request computation from a connected phone. Real standalone CGM acquisition is not implemented.</p>
        <p>A device appearing above means it has account access, not that a sensor is connected right now. The Overview shows the age of the latest uploaded reading.</p>
        <div className="device-actions"><Link className="button" to="/help/phone">Phone setup guide</Link><Link className="button" to="/help/watch">Watch setup guide</Link></div>
      </section>
    </div>
  </>;
}

export function ResearchPage() {
  return <>
    <PageHeader title="Help & research"><p className="page-lede">Understand what GlucoRAG can show—and what it cannot.</p></PageHeader>
    <div className="sheet">
      <section className="sheet-section prose-block">
        <h2>Readings and forecasts are different</h2>
        <p>Readings come from uploads, imports or manual entry. Forecasts are estimates calculated by the connected GlucoRAG service using the available history and profile. They are not measurements.</p>
        <p>The model uses 120 minutes of glucose history to estimate the next hour. Shaded forecast ranges are nominal model quantiles, not validated probabilities or guaranteed outcomes. Missing or old readings can make a current forecast unavailable.</p>
        <h2>Try it without a CGM</h2>
        <p>Open Demo & data settings to switch to the isolated demo workspace and load a synthetic scenario. Synthetic data demonstrates software behavior; it does not establish accuracy on real people. Your personal readings stay separate.</p>
        <h2>Bring context to a conversation</h2>
        <p>Your daily journal stores notes alongside your readings. Notes do not change the prediction model or establish what caused a glucose change. In Glucose trends, choose Create a report to print the selected history, coverage and evaluation context.</p>
        <h2>Research, not treatment advice</h2>
        <p>This is a research prototype, not a medical device. Do not use it for diagnosis, insulin dosing or treatment decisions. Its interface does not establish clinical safety or effectiveness.</p>
        <p>The architecture is informed by Zhu et al., <a href="https://doi.org/10.1109/TBCAS.2023.3348844" target="_blank" rel="noreferrer">Population-Specific Glucose Prediction in Diabetes Care With Transformer-Based Deep Learning on the Edge</a> (IEEE, 2024). The paper’s results are not claims about this website or your data.</p>
        <div className="device-actions"><Link className="button" to="/help/phone">Get the Android app</Link><Link className="button" to="/help/watch">Install on Wear OS</Link></div>
      </section>
    </div>
  </>;
}
