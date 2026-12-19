import { useState } from 'react';
import { config } from '../config';
import { Icon } from '../components/Icon';
import { JobMap } from '../components/JobMap';
import { DeliverDialog, DocList, NotifyHint, StatusTiles } from '../components/Work';
import { Avatar, More, StagePill } from '../components/ui';
import { isLive } from '../lib/mode';
import { inTank, underway } from '../lib/steps';
import { cx, dayOffset, driver, fmtAmount, hours, isNoMass, navUrl, num, preferredMapApp, relDay, vehicle } from '../lib/utils';
import type { Job } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Sjåføren: dagens runde, slik den ser ut på mobilen.
 *  - På bedriftssiden er dette en egen side der man velger hvilken sjåfør man ser som.
 *    Med ekte innlogging som sjåfør vises bare denne siden, for den innloggede sjåføren.
 *  - Forsiden: hvor langt dagen har kommet, hva som ligger i tanken, jobben nå og resten av runden.
 *  - På jobben: trykk «På vei», «På stedet», «Ferdig her» når det skjer – i hvilken som helst rekkefølge.
 *    Dokumentasjonen fylles ut når det passer, av sjåføren eller kontoret. Kunden får beskjed automatisk.
 */

const PICK_KEY = `${config.storageKey}-driver`;
const read = (k: string) => {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
/** Velg hvilken sjåfør sjåførsiden viser (f.eks. «Se som Ola» fra oversikten) */
export function setDriverPick(id: string) {
  try {
    localStorage.setItem(PICK_KEY, id);
  } catch {
    /* ignorer */
  }
}

const byRound = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');

/** «4 m³ innhold sandfang + 3 m³ innhold fettutskiller» */
function massSummary(list: Job[]) {
  const m = new Map<string, number>();
  list.forEach(j => {
    if (!j.massType || isNoMass(j)) return;
    const k = `${trd(j.massType)}|${trd(j.unit)}`;
    m.set(k, (m.get(k) ?? 0) + (+j.amount || 0));
  });
  return [...m]
    .map(([k, v]) => {
      const [name, unit] = k.split('|');
      return v ? `${num(v)} ${unit} ${name.toLowerCase()}` : name;
    })
    .join(' + ');
}
const cubic = (list: Job[]) => list.reduce((a, j) => a + (j.unit === 'm³' && !isNoMass(j) ? +j.amount || 0 : 0), 0);

export function Driver({ jobs, personId, jobId, setJobId, office }: { jobs: Job[]; personId: string; jobId: string | null; setJobId: (id: string | null) => void; office: boolean }) {
  const [pick, setPick] = useState(() => (driver(read(PICK_KEY)) ? read(PICK_KEY) : config.drivers[0]?.id ?? ''));
  const me = office ? pick : personId;
  const choose = (id: string) => {
    setDriverPick(id);
    setPick(id);
    setJobId(null);
  };
  const mine = jobs.filter(j => j.driver === me);
  const j = mine.find(x => x.id === jobId);
  const app = j ? <DriverJob j={j} mine={mine} open={setJobId} /> : <DriverHome me={me} mine={mine} open={setJobId} />;
  if (!office) return <div className="driver solo">{app}</div>;
  return (
    <div className="sjafor">
      <aside className="sj-info">
        <span className="eyebrow">{tr('Sjåførens app')}</span>
        <h2>{tr('Slik ser det ut på mobilen til sjåføren')}</h2>
        <div className="drvpick" role="group" aria-label={tr('Velg sjåfør')}>
          {config.drivers.map(d => (
            <button key={d.id} type="button" aria-pressed={d.id === me} onClick={() => choose(d.id)}>
              <Avatar name={d.name} size={26} /> {d.name}
            </button>
          ))}
        </div>
        <ul className="sj-points">
          <li>
            <Icon name="check" size={17} /> {tr('Ingen faste steg – sjåføren trykker det som skjer, når det skjer.')}
          </li>
          <li>
            <Icon name="check" size={17} /> {tr('Dokumentasjonen fylles ut når det passer, av sjåføren eller kontoret.')}
          </li>
          <li>
            <Icon name="check" size={17} /> {tr('Masser fra flere jobber kan leveres samlet på mottaket.')}
          </li>
          <li>
            <Icon name="bell" size={17} /> {tr('Kunden får beskjed automatisk underveis.')}
          </li>
        </ul>
      </aside>
      <div className="phone">
        <div className="driver">{app}</div>
      </div>
    </div>
  );
}

function DriverHome({ me, mine, open }: { me: string; mine: Job[]; open: (id: string) => void }) {
  const [deliver, setDeliver] = useState(false);
  const today = dayOffset(0);
  const d = driver(me);
  const openNow = mine.filter(j => j.status === 'aktiv' && j.date <= today && !inTank(j)).sort(byRound);
  const tank = mine.filter(inTank).sort(byRound);
  const doneToday = mine.filter(j => j.status === 'ferdig' && j.closedAt === today).sort(byRound);
  const later = mine.filter(j => j.status === 'aktiv' && j.date > today).sort(byRound);
  const current = openNow.find(underway) ?? openNow[0];
  const rest = openNow.filter(j => j !== current);
  const round = [...doneToday, ...tank, ...openNow];
  const finished = doneToday.length + tank.length;
  const worked = [...doneToday, ...tank];
  const dateText = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="pad">
      <div className="hello">
        <h2>{tr('Hei, {n}', { n: d?.name.split(' ')[0] ?? '' })}</h2>
        <span className="muted cap">{dateText}</span>
      </div>

      {round.length > 0 && (
        <section className="daycard">
          <div className="dc-top">
            <span>
              <b className="dc-num">{finished}</b> <span className="muted">{tr('av {n} jobber ferdig', { n: round.length })}</span>
            </span>
            {finished === round.length && <span className="okline">{tr('Godt jobbet!')}</span>}
          </div>
          <div className="roundbar" aria-hidden="true">
            {round.map(j => (
              <i key={j.id} className={cx(j.status === 'ferdig' || inTank(j) ? 'done' : underway(j) ? 'now' : '')} />
            ))}
          </div>
          <div className="dc-stats">
            <span>
              <b>{num(cubic(worked))}</b> {tr('m³ hentet')}
            </span>
            <span>
              <b>{num(worked.reduce((a, j) => a + hours(j), 0))}</b> {tr('timer på stedet')}
            </span>
          </div>
        </section>
      )}

      {tank.length > 0 && (
        <section className="tank">
          <div className="tank-head">
            <span className="tank-ic" aria-hidden="true">
              <Icon name="drop" size={20} />
            </span>
            <div>
              <b>{tr('I tanken')}</b>
              <small>{massSummary(tank) || tr('Masser fra {n} jobb(er)', { n: tank.length })}</small>
            </div>
          </div>
          <ul className="tank-list">
            {tank.map(j => (
              <li key={j.id}>
                <button className="link" onClick={() => open(j.id)}>
                  {j.customer}
                </button>
                <small>{fmtAmount(j)}</small>
              </li>
            ))}
          </ul>
          <button className="btn big" onClick={() => setDeliver(true)}>
            {tr('Lever på mottak')}
          </button>
        </section>
      )}

      {current && (
        <section className="dsec">
          <div className="lab">{underway(current) ? tr('Nå') : tr('Neste jobb')}</div>
          <JobCard j={current} big onOpen={() => open(current.id)} />
        </section>
      )}

      {rest.length > 0 && (
        <section className="dsec">
          <div className="lab">{tr('Resten av dagen')}</div>
          {rest.map(j => (
            <JobCard key={j.id} j={j} onOpen={() => open(j.id)} />
          ))}
        </section>
      )}

      {!openNow.length && !tank.length && <p className="empty big">{doneToday.length ? tr('Alle dagens jobber er ferdige.') : tr('Ingen jobber i dag.')}</p>}

      {doneToday.length > 0 && (
        <section className="dsec">
          <div className="lab">{tr('Ferdig i dag')}</div>
          <ul className="donelist">
            {doneToday.map(j => (
              <li key={j.id}>
                <button onClick={() => open(j.id)}>
                  <span className="ok" aria-hidden="true">
                    <Icon name="check" size={15} />
                  </span>
                  <span>
                    {j.customer}
                    <small>
                      {trd(j.service)}
                      {j.disposal ? ` · ${trd(j.disposal)}` : ''}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {later.length > 0 && (
        <More title={tr('Kommende dager')} hint={String(later.length)}>
          {later.map(j => (
            <JobCard key={j.id} j={j} onOpen={() => open(j.id)} />
          ))}
        </More>
      )}
      {openNow.length > 1 && (
        <More title={tr('Dagens jobber i kart')}>
          <div className="dmap">
            <JobMap jobs={openNow} onSelect={open} fitKey={`d${me}`} />
          </div>
        </More>
      )}

      {deliver && <DeliverDialog tank={tank} by={d?.name ?? ''} onClose={() => setDeliver(false)} />}
    </div>
  );
}

function JobCard({ j, big, onOpen }: { j: Job; big?: boolean; onOpen: () => void }) {
  const today = dayOffset(0);
  return (
    <div className={cx('jobcard', big && 'big')}>
      <button className="jc-main" onClick={onOpen}>
        <span className="jc-time">{j.date === today ? j.time || '–' : relDay(j.date)}</span>
        <span className="jc-text">
          <b>
            {j.urgent && <span className="hast">{tr('HAST')}</span>}
            {j.customer}
          </b>
          <small>{trd(j.service)}</small>
          <small>
            {j.address}
            {j.place ? `, ${j.place}` : ''}
          </small>
        </span>
        <StagePill j={j} />
      </button>
      {big && (
        <div className="jc-actions">
          <a className="btn alt" href={navUrl(j, preferredMapApp())} target="_blank" rel="noopener noreferrer">
            <Icon name="nav" size={16} /> {tr('Naviger')}
          </a>
          <button className="btn" onClick={onOpen}>
            {tr('Åpne jobben')}
          </button>
        </div>
      )}
    </div>
  );
}

function DriverJob({ j, mine, open }: { j: Job; mine: Job[]; open: (id: string | null) => void }) {
  const v = vehicle(j.car);
  const done = j.status === 'ferdig';
  const by = driver(j.driver)?.name || j.driverName || tr('Sjåfør');
  const tank = mine.filter(inTank);
  const today = dayOffset(0);
  const next = mine.filter(x => x.id !== j.id && x.status === 'aktiv' && !inTank(x) && x.date <= today).sort(byRound)[0];
  const back = () => open(null);

  return (
    <div className="pad">
      <button className="back" onClick={back}>
        ‹ {tr('Dagens runde')}
      </button>
      <div className="jobhead">
        <div className="spread">
          <h2>{j.customer}</h2>
          <StagePill j={j} />
        </div>
        <span className="muted">
          {trd(j.service)} · {relDay(j.date)}
          {j.time ? ` ${tr('kl.')} ${j.time}` : ''}
          {v ? ` · ${v.name}` : ''}
        </span>
      </div>
      {j.urgent && !done && <p className="alert">{tr('Hasteoppdrag')}</p>}
      {j.note && <p className="notebox">{j.note}</p>}

      <section className="placecard">
        <div className="pl-addr">
          <b>{j.address}</b>
          {j.place && <small>{j.place}</small>}
          {j.pin === 'kart' && <small className="warntext">{tr('Ingen adresse – kjør etter nålen i kartet.')}</small>}
        </div>
        <div className="pl-actions">
          <a className="btn" href={navUrl(j, preferredMapApp())} target="_blank" rel="noopener noreferrer">
            <Icon name="nav" size={16} /> {tr('Naviger')}
          </a>
          {j.phone && (
            <a className="btn alt" href={`tel:${j.phone.replace(/\s/g, '')}`}>
              <Icon name="call" size={16} /> {tr('Ring {n}', { n: j.contact.split(' ')[0] || tr('kunden') })}
            </a>
          )}
        </div>
        <More title={tr('Vis i kart')}>
          <div className="locmap">
            <JobMap jobs={[j]} selectedId={j.id} onSelect={() => undefined} fitKey={`loc${j.id}${j.lat}${j.lon}`} maxFitZoom={15} compact />
          </div>
        </More>
      </section>

      <section className="flow">
        <StatusTiles j={j} by={by} tank={tank} bar />
        {!done && <NotifyHint j={j} />}
      </section>

      {inTank(j) && (
        <p className="tankline">
          <Icon name="drop" size={16} /> {tr('Massene er i tanken. Lever når det passer – flere jobber kan leveres samlet.')}
        </p>
      )}
      {(done || inTank(j)) && next && (
        <button className="nextjob" onClick={() => open(next.id)}>
          <span>
            <small>{tr('Neste jobb')}</small>
            <b>
              {next.time ? `${next.time} · ` : ''}
              {next.customer}
            </b>
          </span>
          <Icon name="arrow" size={18} />
        </button>
      )}
      {done && (
        <p className="donebox">
          <b>✓ {tr('Jobben er ferdig')}</b>
          {j.disposal && <small>{tr('Levert på {d} kl. {t}', { d: trd(j.disposal), t: j.steps.deponi?.time ?? '' })}</small>}
        </p>
      )}

      <DocList j={j} who="driver" readOnly={isLive() && done} />
    </div>
  );
}
