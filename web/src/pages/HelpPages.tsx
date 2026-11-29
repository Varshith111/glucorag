import { ArrowLeft, Download, ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDownloads } from '../api/hooks';
import { useAuth } from '../auth/context';
import { AuthFrame } from '../components/AuthFrame';
import { ErrorState, Skeleton } from '../components/States';
import { ICON } from '../components/icon';

const PLATFORM_TOOLS_URL = 'https://developer.android.com/tools/releases/platform-tools';

/** Where "Back" goes: the page that linked here (it passes `state.from`), else home. */
function useBackPath(): string {
  const { state } = useLocation();
  const { account } = useAuth();
  const from = state && typeof state === 'object' && 'from' in state && typeof state.from === 'string' ? state.from : null;
  return from ?? (account ? '/' : '/welcome');
}

/** Open to anyone: set-up, Settings and signed-out visitors all land here. */
function HelpFrame({ children }: { children: ReactNode }) {
  const back = useBackPath();
  return (
    <AuthFrame
      wide
      aside={
        <Link className="button button-quiet" to={back}>
          <ArrowLeft {...ICON} />
          Back
        </Link>
      }
    >
      <div className="help-content">{children}</div>
    </AuthFrame>
  );
}

function ReleasesLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {children}
      <ExternalLink {...ICON} className="link-icon" />
      <span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

/** `/help/phone`: download the Android app from this server, or from the project's releases. */
export function PhoneHelpPage() {
  const downloads = useDownloads();
  const back = useBackPath();
  const d = downloads.data;

  return (
    <HelpFrame>
      <h1>Get the phone app</h1>
      <p className="auth-lede">
        GlucoRAG forecasts on your Android phone, even without an internet connection. No account or
        server is needed. Connect to this website only if you want to see your readings here too.
      </p>
      {downloads.isPending ? <Skeleton label="Looking for the app" rows={4} /> : null}
      {downloads.isError ? (
        <ErrorState error={downloads.error} title="Could not check where to get the app." onRetry={() => void downloads.refetch()} />
      ) : null}
      {d ? (
        <ol className="help-steps">
          {d.phone_apk ? (
            <li>
              <p>
                <strong>Download the app on your phone.</strong> If you are reading this on a computer, open this page in your
                phone&apos;s browser instead.
              </p>
              <p className="help-actions">
                <a className="button button-primary" href={d.phone_apk} download>
                  <Download {...ICON} />
                  Download the phone app
                </a>
              </p>
            </li>
          ) : (
            <li>
              <p>
                <strong>Download the app on your phone</strong> from the <ReleasesLink url={d.releases_url}>GlucoRAG releases page</ReleasesLink>.
                Under Assets, choose the <code>glucorag-phone-</code> file ending in <code>.apk</code>,
                not the Wear OS app or source code.
              </p>
            </li>
          )}
          <li>
            <p>
              <strong>Allow installing from your browser.</strong> Android may say it can&apos;t install apps from this source.
              Tap Settings, turn on Allow from this source, then go back.
            </p>
          </li>
          <li>
            <p>
              <strong>Open the downloaded file and tap Install.</strong> You find it in your browser&apos;s downloads or in the
              Files app.
            </p>
          </li>
          <li>
            <p>
              <strong>Choose how to use the app.</strong> Open GlucoRAG and select <strong>Use on this phone only</strong>.
              Fill in About you, then follow the steps to receive readings from Juggluco or xDrip+.
              No sensor yet? Choose <strong>Try with simulated readings</strong> to explore; these are not your glucose levels.
            </p>
            <p>Forecasts start after two hours of readings. Allow notifications if you want the phone to notify you about predicted lows or highs.</p>
          </li>
        </ol>
      ) : null}
      <section aria-labelledby="phone-connect-title">
        <h2 id="phone-connect-title">Optional: see your readings on this website</h2>
        <p>
          Sign in on this website, then choose <strong>Connect a phone</strong> during setup or in Settings.
          On the phone, choose <strong>Connect to a GlucoRAG server</strong>, then <strong>Scan QR code</strong>.
          You can also connect later from the phone&apos;s Settings.
        </p>
        <p>
          Keep the phone and this computer on the same Wi-Fi when using a local server.
          Phone-only forecasts do not need that connection.
        </p>
        <p className="help-actions">
          <Link className="button" to={back}>Back</Link>
          <Link className="button" to="/signin">Sign in to the website</Link>
        </p>
      </section>
      <p className="help-note">
        Keep Juggluco or xDrip+ running on the same phone: GlucoRAG reads your sensor through it. Have a Galaxy Watch or another
        Wear OS watch? <Link to="/help/watch" state={{ from: back }}>Install the watch app</Link> too.
      </p>
    </HelpFrame>
  );
}

/** `/help/watch`: side-load the Wear OS app from a computer over Wi-Fi. */
export function WatchHelpPage() {
  const downloads = useDownloads();
  const d = downloads.data;

  return (
    <HelpFrame>
      <h1>Install the watch app</h1>
      <p className="auth-lede">
        Explore a next-hour forecast on your Galaxy Watch or another Wear OS watch. Install the app
        from a computer over Wi-Fi, then choose the source of your readings on the watch.
      </p>
      <p className="help-note">
        A phone may be needed to provision and pair your watch. The GlucoRAG phone app is only needed
        for phone-fed readings or phone computation; watch-local simulation does not need it running.
        For installation, keep the watch and computer on the same Wi-Fi.
      </p>
      <section className="help-capabilities" aria-labelledby="watch-modes-title">
        <h2 id="watch-modes-title">What works without a phone?</h2>
        <p>
          With simulated readings and Watch computation, the watch runs the forecast locally.
          These are demonstration readings, not your glucose. No sensor is connected, and the watch&apos;s
          built-in health sensors cannot measure glucose.
        </p>
        <p>
          Phone-fed readings still depend on the phone. Choosing Phone computation also needs a
          reachable phone; changing the processor does not change a sensor&apos;s Bluetooth connection.
        </p>
      </section>
      {downloads.isPending ? <Skeleton label="Looking for the app" rows={4} /> : null}
      {downloads.isError ? (
        <ErrorState error={downloads.error} title="Could not check where to get the app." onRetry={() => void downloads.refetch()} />
      ) : null}
      {d ? (
        <ol className="help-steps">
          <li>
            {d.watch_apk ? (
              <>
                <p>
                  <strong>Download the watch app to your computer.</strong> Remember where it is saved.
                </p>
                <p className="help-actions">
                  <a className="button button-primary" href={d.watch_apk} download>
                    <Download {...ICON} />
                    Download the watch app
                  </a>
                </p>
              </>
            ) : (
              <p>
                <strong>Download the watch app to your computer</strong> from the{' '}
                <ReleasesLink url={d.releases_url}>GlucoRAG releases page</ReleasesLink>: under Assets, choose the{' '}
                <code>glucorag-wear-</code> file ending in <code>.apk</code>. Remember where it is saved.
              </p>
            )}
          </li>
          <li>
            <p>
              <strong>Turn on Developer options on the watch.</strong> Open Settings, then About watch, then Software. Tap
              Software version 5 times, until the watch says developer mode is on.
            </p>
          </li>
          <li>
            <p>
              <strong>Let the computer reach the watch.</strong> In Settings, open Developer options and turn on ADB debugging
              and Debug over Wi-Fi. The watch then shows an address such as <code>192.168.1.23:5555</code>. Keep it on screen.
            </p>
          </li>
          <li>
            <p>
              <strong>Get Android&apos;s install tool on the computer.</strong> Download{' '}
              <ReleasesLink url={PLATFORM_TOOLS_URL}>SDK Platform-Tools</ReleasesLink> for your computer and unzip it. It is a
              free tool from Google.
            </p>
          </li>
          <li>
            <p>
              <strong>Connect to the watch.</strong> Open a terminal in the unzipped <code>platform-tools</code> folder (Terminal
              on a Mac, Command Prompt on Windows) and type the address from the watch:
            </p>
            <pre className="help-command">
              <code>adb connect 192.168.1.23:5555</code>
            </pre>
            <p>When the watch asks whether to allow debugging, tap Allow.</p>
          </li>
          <li>
            <p>
              <strong>Install the app.</strong> Type the command below, with the path to the file you downloaded. You can drag
              the file into the terminal window instead of typing its path.
            </p>
            <pre className="help-command">
              <code>adb install /path/to/glucorag-wear-VERSION.apk</code>
            </pre>
            <p>The terminal says Success when it is done.</p>
          </li>
          <li>
            <p>
              <strong>Open GlucoRAG on the watch.</strong> Acknowledge the research notice, open <strong>Watch settings</strong>,
              enter your details and select <strong>Save profile</strong>. Choose <strong>Start simulation</strong> and
              <strong> Compute on Watch</strong> to explore without a connected phone. These readings are not your glucose.
            </p>
            <p>
              For your existing phone setup, choose <strong>Use phone-fed source</strong>; this still depends on the phone.
              Choose <strong>Allow notifications</strong> if you want forecast alerts, then <strong>Back to forecast</strong>.
              You can turn ADB debugging off again after installation.
            </p>
          </li>
        </ol>
      ) : null}
      <p className="help-note">
        Watch shows Wireless debugging with a pairing code instead? Tap Pair new device, then type{' '}
        <code>adb pair</code> followed by the address and port the watch shows, enter the code, and continue with the connect step.
      </p>
    </HelpFrame>
  );
}
