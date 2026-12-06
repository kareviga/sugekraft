import { useEffect, useMemo, useState } from 'react';
import { config } from './config';
import { Login } from './components/Login';
import { LangSwitch } from './components/LangSwitch';
import { Confirm, Logo, Toasts } from './components/ui';
import { resetDemo, useJobs } from './store';
import { loginDemo, logout, ROLE_LABEL, useAuthReady, useSession } from './lib/auth';
import { isLive } from './lib/mode';
import { toast } from './lib/toast';
import { Archive } from './views/Archive';
import { ClientPortal } from './views/ClientPortal';
import { Clients } from './views/Clients';
import { Driver } from './views/Driver';
import { Fleet } from './views/Fleet';
import { Office } from './views/Office';
import { Today } from './views/Today';
import type { View } from './types';
import { tr, useLang } from './i18n';

/** Menyen for kontoret. Sjåfør og kunde har bare én side. */
const VIEWS: [View, string][] = [
  ['idag', 'I dag'],
  ['kontor', 'Jobber'],
  ['kunder', 'Kunder'],
  ['bilpark', 'Biler'],
  ['arkiv', 'Rapporter'],
];
const fromHash = (): View => {
  const v = location.hash.replace(/^#\/?/, '');
  return VIEWS.some(([k]) => k === v) ? (v as View) : 'idag';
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
  // bestillinger fra portalen som ikke er godtatt, holdes utenfor sjåførens og rapportenes lister
  const jobs = useMemo(() => all.filter(j => !j.request), [all]);
  const requests = useMemo(() => all.filter(j => j.request === 'venter'), [all]);
  const unassigned = jobs.filter(j => j.status === 'kommende').length;

  const [view, setView] = useState<View>(fromHash);
  const [officeSel, setOfficeSel] = useState<string | null>(null);
  const [driverJob, setDriverJob] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    const h = () => setView(fromHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  const go = (v: View) => {
    if (location.hash !== `#/${v}`) location.hash = `/${v}`;
    setView(v);
    document.querySelector('main')?.scrollTo(0, 0);
  };
  const openInOffice = (id: string) => {
    setOfficeSel(id);
    go('kontor');
  };

  const isAdmin = user.role === 'admin';

  return (
    <>
      <header className="top">
        <div className="brand">
          <Logo size={30} />
          <h1>{config.company.name}</h1>
        </div>
        {isAdmin && (
          <nav aria-label={tr('Hovedmeny')}>
            {VIEWS.map(([k, l]) => (
              <button key={k} aria-current={view === k ? 'page' : undefined} onClick={() => go(k)}>
                {tr(l)}
                {k === 'idag' && requests.length + unassigned > 0 && <span className="navbadge">{requests.length + unassigned}</span>}
              </button>
            ))}
          </nav>
        )}
        <div className="demo">
          <LangSwitch />
          {isLive() ? (
            <button className="resetbtn" onClick={() => void logout()} title={user.name}>
              {tr('Logg ut')}
            </button>
          ) : (
            <div className="roleswitch" role="group" aria-label={tr('Bytt rolle')}>
              {(['admin', 'driver', 'client'] as const).map(r => (
                <button key={r} type="button" aria-pressed={user.role === r} onClick={() => user.role !== r && loginDemo(r)}>
                  {tr(ROLE_LABEL[r])}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {!isLive() && (
        <div className="demobar">
          <span>
            <b>Demo</b><span className="db-text"> · {tr('Prøv fritt – ingenting lagres utenfor denne nettleseren.')}</span>
          </span>
          <span className="db-actions">
            <button className="link" onClick={() => setConfirmReset(true)}>
              {tr('Start på nytt')}
            </button>
            <button className="link" onClick={() => void logout()}>
              {tr('Avslutt')}
            </button>
          </span>
        </div>
      )}

      <main key={resetKey} className={`v-${isAdmin ? view : user.role}`}>
        {user.role === 'client' && <ClientPortal jobs={all} clientId={user.clientId ?? ''} />}

        {user.role === 'driver' && (
          <Driver
            jobs={jobs}
            personId={user.driverId ?? ''}
            jobId={driverJob}
            setJobId={id => {
              setDriverJob(id);
              document.querySelector('main')?.scrollTo(0, 0);
            }}
          />
        )}

        {isAdmin && view === 'idag' && <Today jobs={jobs} requests={requests} openJob={openInOffice} />}
        {isAdmin && view === 'kontor' && (
          <Office
            jobs={jobs}
            requests={requests}
            sel={officeSel}
            setSel={setOfficeSel}
          />
        )}
        {isAdmin && view === 'kunder' && <Clients jobs={all} openJob={openInOffice} />}
        {isAdmin && view === 'bilpark' && <Fleet jobs={jobs} openJob={openInOffice} />}
        {isAdmin && view === 'arkiv' && <Archive jobs={jobs} />}
      </main>

      {confirmReset && (
        <Confirm
          title={tr('Nullstille demoen?')}
          text="Alle endringer, nye jobber, kunder og bilder slettes, og eksempeldataene lastes inn på nytt."
          ok="Nullstill"
          danger
          onClose={() => setConfirmReset(false)}
          onOk={() => {
            resetDemo();
            setOfficeSel(null);
            setDriverJob(null);
            setResetKey(k => k + 1);
            toast(tr('Demoen er nullstilt.'));
          }}
        />
      )}
    </>
  );
}
