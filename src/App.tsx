import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { config } from './config';
import { Icon } from './components/Icon';
import { Login } from './components/Login';
import { LangSwitch } from './components/LangSwitch';
import { Avatar, Confirm, Logo, Toasts } from './components/ui';
import { resetDemo, useJobs, useSettings } from './store';
import { loginDemo, logout, ROLE_LABEL, useAuthReady, useSession } from './lib/auth';
import { needsFollowUp } from './lib/docs';
import { isLive } from './lib/mode';
import { toast } from './lib/toast';
import { resetTour } from './lib/tour';
import { cx } from './lib/utils';
import { Archive } from './views/Archive';
import { Calendar } from './views/Calendar';
import { ClientPortal } from './views/ClientPortal';
import { Clients } from './views/Clients';
import { Driver, setDriverPick } from './views/Driver';
import { Office } from './views/Office';
import { Overview } from './views/Overview';
import { Settings } from './views/Settings';
import type { View } from './types';
import { tr, useLang } from './i18n';

/*
 * Rammen rundt appen: meny til venstre (som mTBM Tracker), nedtrekksmeny på mobil.
 * Bedriften har Oversikt, Jobber, Kalender, Sjåfør, Kunder, Rapporter og Oppsett. Kunden har sin portal,
 * og en sjåfør med egen innlogging ser bare sin egen dag.
 */

/** Bedriftens sider: [side, navn, ikon]. Oppsett står for seg selv nederst i menyen. */
const MAIN: [View, string, string][] = [
  ['oversikt', 'Oversikt', 'grid'],
  ['jobber', 'Jobber', 'list'],
  ['kalender', 'Kalender', 'calendar'],
  ['sjafor', 'Sjåfør', 'truck'],
  ['kunder', 'Kunder', 'users'],
  ['rapporter', 'Rapporter', 'file'],
];
const VIEWS: [View, string, string][] = [...MAIN, ['oppsett', 'Oppsett', 'sliders']];
const fromHash = (): View => {
  const v = location.hash.replace(/^#\/?/, '');
  return VIEWS.some(([k]) => k === v) ? (v as View) : 'oversikt';
};

export function App() {
  const user = useSession();
  const ready = useAuthReady();
  const lang = useLang();
  if (!ready) return <div className="loading">{tr('Laster …')}</div>;
  return (
    <>
      {user ? <Shell key={`${user.username}-${lang}`} /> : <Login key={lang} />}
      <Toasts />
    </>
  );
}

function Shell() {
  const user = useSession()!;
  const all = useJobs();
  useSettings(); // tegn på nytt når varsler/krav endres under Oppsett
  // bestillinger fra portalen som ikke er godtatt, holdes utenfor sjåførens og rapportenes lister
  const jobs = useMemo(() => all.filter(j => !j.request), [all]);
  const requests = useMemo(() => all.filter(j => j.request === 'venter'), [all]);
  const unassigned = jobs.filter(j => j.status === 'kommende').length;
  const followUp = needsFollowUp(jobs).length;

  const [view, setView] = useState<View>(fromHash);
  const [officeSel, setOfficeSel] = useState<string | null>(null);
  const [driverJob, setDriverJob] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const h = () => setView(fromHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(false);
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [menu]);

  const go = (v: View) => {
    if (location.hash !== `#/${v}`) location.hash = `/${v}`;
    setView(v);
    setMenu(false);
    document.querySelector('main')?.scrollTo(0, 0);
  };
  const openJob = (id: string) => {
    setOfficeSel(id);
    go('jobber');
  };
  const showDriver = (id: string) => {
    setDriverPick(id);
    setDriverJob(null);
    go('sjafor');
  };

  const isAdmin = user.role === 'admin';
  const badge = requests.length + unassigned + followUp;
  const item = (key: string, label: string, icon: string, active: boolean, onClick: () => void, extra?: ReactNode) => (
    <button key={key} className="sb-item" aria-current={active ? 'page' : undefined} onClick={onClick}>
      <Icon name={icon} size={18} />
      <span>{label}</span>
      {extra}
    </button>
  );

  /** Menyen – samme innhold i sidefeltet og i nedtrekksmenyen på mobil */
  const menuBody = (
    <>
      <nav className="sb-nav" aria-label={tr('Hovedmeny')}>
        <div className="sb-group">
          {isAdmin && MAIN.map(([k, l, icon]) => item(k, tr(l), icon, view === k, () => go(k), k === 'oversikt' && badge > 0 ? <span className="navbadge">{badge}</span> : null))}
          {user.role === 'client' && item('portal', tr('Mine jobber'), 'list', true, () => setMenu(false))}
          {user.role === 'driver' && item('dag', tr('Mine jobber'), 'truck', true, () => setMenu(false))}
        </div>
        <div className="sb-group sb-bottom">
          {isAdmin && item('oppsett', tr('Oppsett'), 'sliders', view === 'oppsett', () => go('oppsett'))}
          <div className="sb-item static">
            <Icon name="globe" size={18} />
            <span>{tr('Språk')}</span>
            <LangSwitch light />
          </div>
        </div>
      </nav>

      <div className="sb-user">
        <div className="sb-who">
          <Avatar name={user.name} size={34} />
          <span>
            <b>{user.name}</b>
            <span className="rolebadge">{tr(ROLE_LABEL[user.role])}</span>
          </span>
        </div>
        {isLive() ? (
          <button className="btn small alt" onClick={() => void logout()}>
            <Icon name="logout" size={15} /> {tr('Logg ut')}
          </button>
        ) : (
          <>
            <div className="seg" role="group" aria-label={tr('Bytt side')}>
              <button type="button" aria-selected={user.role !== 'client'} onClick={() => user.role === 'client' && loginDemo('admin')}>
                {tr('Bedrift')}
              </button>
              <button type="button" aria-selected={user.role === 'client'} onClick={() => user.role !== 'client' && loginDemo('client')}>
                {tr('Kunde')}
              </button>
            </div>
            <div className="sb-links">
              <button className="link small" onClick={() => setConfirmReset(true)} title={tr('Demo – ingenting lagres utenfor denne nettleseren.')}>
                {tr('Start på nytt')}
              </button>
              <button className="link small" onClick={() => void logout()}>
                {tr('Avslutt demo')}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sb-brand">
          <Logo size={30} />
          <b>{config.company.name}</b>
        </div>
        {menuBody}
      </aside>

      <header className="mtop">
        <div className="sb-brand">
          <Logo size={28} />
          <b>{config.company.name}</b>
        </div>
        {!isLive() && <span className="mside">{tr(ROLE_LABEL[user.role])}</span>}
        <button className={cx('menubtn', menu && 'on')} aria-expanded={menu} aria-label={tr('Meny')} onClick={() => setMenu(m => !m)}>
          <Icon name={menu ? 'x' : 'menu'} size={20} />
          {!menu && isAdmin && badge > 0 && <span className="dot" />}
        </button>
      </header>
      {menu && (
        <div className="mmenu-ov" onMouseDown={e => e.target === e.currentTarget && setMenu(false)}>
          <div className="mmenu">{menuBody}</div>
        </div>
      )}

      <main key={resetKey} className={`v-${isAdmin ? view : user.role}`}>
        {user.role === 'client' && <ClientPortal jobs={all} clientId={user.clientId ?? ''} />}

        {user.role === 'driver' && <Driver jobs={jobs} personId={user.driverId ?? ''} jobId={driverJob} setJobId={setDriverJob} office={false} />}

        {isAdmin && view === 'oversikt' && <Overview jobs={jobs} requests={requests} openJob={openJob} go={go} showDriver={showDriver} />}
        {isAdmin && view === 'jobber' && <Office jobs={jobs} requests={requests} sel={officeSel} setSel={setOfficeSel} />}
        {isAdmin && view === 'kalender' && <Calendar jobs={jobs} requests={requests} />}
        {isAdmin && view === 'sjafor' && (
          <Driver
            jobs={jobs}
            personId=""
            jobId={driverJob}
            setJobId={id => {
              setDriverJob(id);
              document.querySelector('main')?.scrollTo(0, 0);
            }}
            office
          />
        )}
        {isAdmin && view === 'kunder' && <Clients jobs={all} openJob={openJob} />}
        {isAdmin && view === 'rapporter' && <Archive jobs={jobs} />}
        {isAdmin && view === 'oppsett' && <Settings jobs={jobs} />}
      </main>

      {confirmReset && (
        <Confirm
          title={tr('Nullstille demoen?')}
          text={tr('Alle endringer, nye jobber, kunder og bilder slettes, og eksempeldataene lastes inn på nytt.')}
          ok={tr('Nullstill')}
          danger
          onClose={() => setConfirmReset(false)}
          onOk={() => {
            resetDemo();
            resetTour();
            setOfficeSel(null);
            setDriverJob(null);
            setResetKey(k => k + 1);
            setMenu(false);
            go('oversikt');
            toast(tr('Demoen er nullstilt.'));
          }}
        />
      )}
    </div>
  );
}
