import { Activity, Bell, BookOpen, ChartLine, ChevronRight, CircleHelp, CirclePlus, FlaskConical, House, LogOut, Menu, Server, Settings, Watch, type LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useCohort, useMe } from '../api/hooks';
import { useAccount, useAuth } from '../auth/context';
import { ResearchNotice, Wordmark } from './Brand';
import { ErrorBoundary } from './ErrorBoundary';
import { ClockStatus } from './PageHeader';
import { ICON, NAV_ICON } from './icon';
import { RefreshContext, type RefreshState } from './refresh';
import { WorkspaceStatus } from './WorkspaceStatus';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end: boolean;
}

const PERSON_NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: House, end: true },
  { to: '/history', label: 'Glucose trends', icon: ChartLine, end: false },
  { to: '/notifications', label: 'Alerts', icon: Bell, end: false },
  { to: '/journal', label: 'Daily journal', icon: BookOpen, end: false },
  { to: '/devices', label: 'Devices', icon: Watch, end: false },
  { to: '/add', label: 'Add data', icon: CirclePlus, end: false },
];

const CLINICAL_NAV: NavItem[] = [
  { to: '/ward', label: 'Ward', icon: Activity, end: false },
  { to: '/alerts', label: 'Alerts', icon: Bell, end: false },
  { to: '/model', label: 'Model', icon: FlaskConical, end: false },
  { to: '/system', label: 'System', icon: Server, end: false },
];

const SETTINGS: NavItem = { to: '/settings', label: 'Settings', icon: Settings, end: false };
const HELP: NavItem = { to: '/research', label: 'Help & research', icon: CircleHelp, end: false };
const PERSON_TOOLS = [SETTINGS, HELP];
const CLINICAL_TOOLS = [SETTINGS];

function NavItems({ items, activeAlerts, className }: { items: NavItem[]; activeAlerts: number; className: string }) {
  return (
    <ul className={className}>
      {items.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink to={to} end={end}>
            <Icon {...NAV_ICON} />
            <span className="nav-label">{label}</span>
            {to === '/alerts' && activeAlerts > 0 ? (
              <span className="badge num">
                {activeAlerts}
                <span className="visually-hidden"> active</span>
              </span>
            ) : null}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

function WorkspaceIdentity({ clinician }: { clinician: boolean }) {
  const me = useMe(!clinician);
  const label = clinician ? 'Clinical workspace' : me.data?.workspace === 'demo'
    ? 'Demo · synthetic data' : me.data ? 'Personal workspace'
      : me.isError ? 'Workspace unavailable' : 'Loading workspace';
  return <span className="v2-workspace-pill">{label}</span>;
}

/** A full desktop rail and a native disclosure menu keep every route reachable on small screens. */
export function Layout() {
  const { signOut } = useAuth();
  const account = useAccount();
  const clinician = account.role === 'clinician';
  const location = useLocation();
  const [paused, setPaused] = useState(false);
  const refresh = useMemo<RefreshState>(() => ({ paused, setPaused }), [paused]);
  const cohort = useCohort(paused, clinician);
  const activeAlerts = cohort.data?.patients.reduce((n, p) => n + p.active_alerts.length, 0) ?? 0;
  const primaryNav = clinician ? CLINICAL_NAV : PERSON_NAV;
  const tools = clinician ? CLINICAL_TOOLS : PERSON_TOOLS;
  const navigation = [...primaryNav, ...tools];
  const currentPage = navigation.find(({ to, end }) => end
    ? location.pathname === to
    : location.pathname === to || location.pathname.startsWith(`${to}/`))?.label
    ?? (location.pathname.startsWith('/patients/') ? 'Patient details' : 'Workspace');
  const initial = account.email.trim().charAt(0).toUpperCase();
  const home = clinician ? '/ward' : '/';

  return (
    <RefreshContext.Provider value={refresh}>
      <a className="skip-link" href="#main">Skip to content</a>
      <div className={`shell v2-shell ${clinician ? 'shell-clinical' : 'shell-person'}`}>
        <aside className="rail">
          <Link to={home} className="wordmark-link" aria-label="GlucoRAG home"><Wordmark /></Link>
          <nav aria-label="Main" className="rail-navs">
            <div className="rail-group">
              <h2 className="rail-heading">{clinician ? 'Clinical workspace' : 'Your health workspace'}</h2>
              <NavItems items={primaryNav} activeAlerts={activeAlerts} className="rail-nav" />
            </div>
            <NavItems items={tools} activeAlerts={0} className="rail-nav" />
          </nav>
          <div className="rail-foot">
            <ResearchNotice />
            <div className="v2-rail-account">
              <span className="v2-avatar" aria-hidden="true">{initial}</span>
              <div className="v2-account-copy">
                <span className="rail-account" title={account.email}><span className="visually-hidden">Signed in as </span>{account.email}</span>
                <span className="caption">{clinician ? 'Clinician account' : 'Your account'}</span>
              </div>
            </div>
            <button type="button" className="button button-quiet" onClick={() => void signOut()}>
              <LogOut {...ICON} />Sign out
            </button>
          </div>
        </aside>

        <header className="topbar">
          <Link to={home} className="wordmark-link v2-mobile-brand" aria-label="GlucoRAG home"><Wordmark /></Link>
          <nav className="v2-breadcrumb" aria-label="Breadcrumb">
            <Link to={home}>{clinician ? 'Clinical workspace' : 'Your workspace'}</Link>
            <ChevronRight {...ICON} />
            <span aria-current="page">{currentPage}</span>
          </nav>
          <div className="v2-top-actions">
            <WorkspaceIdentity clinician={clinician} />
            {clinician ? <ClockStatus withTime={false} /> : null}
            <Link to={clinician ? '/alerts' : '/notifications'} className="v2-icon-link" aria-label="Open alerts"><Bell {...NAV_ICON} /></Link>
            <Link to="/settings" className="v2-top-account" aria-label={`Account settings for ${account.email}`} title={account.email}>
              <span className="v2-avatar" aria-hidden="true">{initial}</span>
              <span className="v2-top-email">{account.email}</span>
            </Link>
          </div>
        </header>

        <details className="v2-mobile-menu" key={location.pathname}>
          <summary><Menu {...NAV_ICON} /><span>Menu</span><span className="v2-menu-current">{currentPage}</span></summary>
          <nav aria-label="Main"><NavItems items={navigation} activeAlerts={activeAlerts} className="rail-nav" /></nav>
          <div className="v2-mobile-account">
            <p>{account.email}</p>
            <button type="button" className="button button-quiet" onClick={() => void signOut()}><LogOut {...ICON} />Sign out</button>
          </div>
        </details>
        <ResearchNotice className="notice-bar" />

        <main id="main" className="main" tabIndex={-1}>
          {!clinician ? <WorkspaceStatus /> : null}
          <ErrorBoundary key={location.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>
    </RefreshContext.Provider>
  );
}
