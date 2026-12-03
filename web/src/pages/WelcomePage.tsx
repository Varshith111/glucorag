import { Link } from 'react-router-dom';
import { useAuth } from '../auth/context';
import { ResearchNotice, Wordmark } from '../components/Brand';

/**
 * An illustration of what Today draws: readings up to now, then the forecast fan widening over
 * the next hour across the glucose zones. y = 300 − mg/dL, so the zone edges sit at 50, 120,
 * 230 and 246.
 */
function FanIllustration() {
  return (
    <svg
      className="fan-art"
      viewBox="0 0 480 260"
      role="img"
      aria-label="Example: a line of readings up to now, then a shaded forecast range that widens over the next hour."
      preserveAspectRatio="none"
    >
      <rect className="art-very-high" x="0" y="0" width="480" height="50" />
      <rect className="art-high" x="0" y="50" width="480" height="70" />
      <rect className="art-target" x="0" y="120" width="480" height="110" />
      <rect className="art-low" x="0" y="230" width="480" height="16" />
      <rect className="art-very-low" x="0" y="246" width="480" height="14" />
      <line className="art-rule-high" x1="0" x2="480" y1="120" y2="120" />
      <line className="art-rule-low" x1="0" x2="480" y1="230" y2="230" />
      <path className="art-outer" d="M340 176 L383 164 L427 155 L470 148 L470 228 L427 215 L383 196 Z" />
      <path className="art-mid" d="M340 176 L383 170 L427 167 L470 164 L470 212 L427 203 L383 190 Z" />
      <path className="art-inner" d="M340 176 L383 175 L427 176 L470 176 L470 200 L427 194 L383 185 Z" />
      <path className="art-median" d="M340 176 L383 180 L427 185 L470 188" />
      <polyline
        className="art-reading"
        points="0,150 31,142 62,135 93,130 124,132 155,140 185,148 216,153 247,160 278,165 309,172 340,176"
      />
      <line className="art-now" x1="340" x2="340" y1="14" y2="260" />
      <circle className="art-dot" cx="340" cy="176" r="4.5" />
    </svg>
  );
}

export function WelcomePage() {
  const { notice } = useAuth();
  return (
    <div className="auth-page welcome">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="auth-top">
        <Wordmark />
        <p className="auth-switch">
          Have an account? <Link to="/signin">Sign in</Link>
        </p>
      </header>
      <main id="main" className="welcome-main">
        {notice ? (
          <p className="form-notice welcome-notice" role="status">
            {notice}
          </p>
        ) : null}
        <section className="welcome-hero" aria-labelledby="welcome-title">
          <div className="welcome-copy">
            <h1 id="welcome-title">Your glucose. The next hour, in view.</h1>
            <p className="welcome-lede">
              See where your glucose may be heading, not just where it has been. GlucoRAG uses your
              recent CGM readings to draw a forecast range for the hour ahead.
            </p>
            <div className="welcome-actions">
              <Link className="button button-primary button-large" to="/signup">
                Use the website
              </Link>
              <Link className="button button-large" to="/help/phone" state={{ from: '/welcome' }}>
                Get the Android app
              </Link>
            </div>
            <p>
              On Android, forecasts run on your phone without an account or server. Use the website
              for imports and history, or connect your phone to see its readings here.
            </p>
            <ResearchNotice className="notice-block" />
          </div>
          <figure className="welcome-figure" aria-labelledby="example-title">
            <div className="example-heading">
              <h2 id="example-title">A little more context</h2>
              <span className="example-label">Illustration, not live data</span>
            </div>
            <div className="example-reading">
              <div>
                <p className="muted">Example reading</p>
                <p><strong className="example-value">124</strong> <span className="unit">mg/dL</span></p>
              </div>
              <p className="example-explanation">One reading is a moment.<br />A range shows the possibilities.</p>
            </div>
            <FanIllustration />
            <div className="welcome-figure-caption" aria-hidden="true">
              <span>Readings so far</span>
              <span>Next hour</span>
            </div>
            <figcaption className="example-caption">
              The solid line shows readings. The blue shading shows a forecast, widening as the future becomes less certain.
            </figcaption>
          </figure>
        </section>

        <section className="welcome-steps" aria-labelledby="steps-title">
          <h2 id="steps-title">From readings to a clearer picture</h2>
          <ol>
            <li>
              <h3>Tell it about yourself</h3>
              <p>Diabetes type, age, sex and BMI: the four facts the model uses next to your readings.</p>
            </li>
            <li>
              <h3>Add your readings</h3>
              <p>
                Stream them live from the GlucoRAG phone app, import a FreeStyle LibreView or Dexcom Clarity export, type a reading,
                or try a 48-hour sample.
              </p>
            </li>
            <li>
              <h3>See your next hour</h3>
              <p>Your latest value, its trend, and a range of possible glucose levels over the next hour.</p>
            </li>
          </ol>
        </section>

        <section className="welcome-paths" aria-labelledby="paths-title">
          <div className="welcome-paths-intro">
            <h2 id="paths-title">Use it where it works for you</h2>
            <p>Your phone can forecast offline. The website gives your readings room to tell their story.</p>
          </div>
          <div className="welcome-path">
            <h3>On the website</h3>
            <p>Import readings, explore your history, or connect your phone. No sensor yet? Start with clearly labelled sample data.</p>
            <Link to="/signup" className="button">Create a website account</Link>
          </div>
          <div className="welcome-path">
            <h3>On Android</h3>
            <p>Compute on your phone without an account or server. Wear OS also supports local forecasting with explicitly simulated readings.</p>
            <Link to="/help/phone" state={{ from: '/welcome' }} className="button">Set up Android</Link>
          </div>
        </section>

        <section className="welcome-who" aria-labelledby="who-title">
          <h2 id="who-title">Who it is for</h2>
          <p>
            Adults with type 1 or type 2 diabetes who wear a continuous glucose monitor. The forecasting model learned from
            112 adults in Shanghai (12 with type 1, 100 with type 2), so it may be less accurate for people unlike them.
            Values show in mg/dL or mmol/L, whichever you read.
          </p>
          <p className="welcome-watch-note">
            A watch does not measure glucose with its built-in sensors. Watch-only use currently means simulation,
            not a direct CGM connection. Phone-fed readings still need the phone.
            {' '}<Link to="/help/watch" state={{ from: '/welcome' }}>Read the watch setup guide</Link>.
          </p>
        </section>
      </main>
    </div>
  );
}
