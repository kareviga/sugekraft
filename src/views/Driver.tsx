import { useState } from 'react';
import { config } from '../config';
import { Icon } from '../components/Icon';
import { JobMap } from '../components/JobMap';
import { DocList, StatusTiles } from '../components/Work';
import { Avatar, More, Page, StagePill } from '../components/ui';
import { isLive } from '../lib/mode';
import { inTank, underway } from '../lib/steps';
import { cx, dayOffset, driver, navUrl, preferredMapApp, relDay, vehicle } from '../lib/utils';
import type { Job } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Sjåføren: en liste over jobbene. Trykk på en jobb for å åpne den.
 *  - På bedriftssiden velger man øverst hvilken sjåfør man ser som.
 *    Med ekte innlogging som sjåfør vises bare den innloggede sjåførens jobber.
 *  - På jobben: Naviger/Ring, fremdriften (På vei · På stedet · Ferdig her · Levert) og dokumentasjonen.
 *    Når jobben er ferdig på stedet eller levert, går appen tilbake til listen.
 */

const PICK_KEY = `${config.storageKey}-driver`;
const read = (k: string) => {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
/** Velg hvilken sjåfør sjåførsiden viser (f.eks. fra oversikten) */
export function setDriverPick(id: string) {
  try {
    localStorage.setItem(PICK_KEY, id);
  } catch {
    /* ignorer */
  }
}

const byTime = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');
/** Dagens liste: det som gjenstår først, så det som ligger i tanken, så det som er ferdig */
const rank = (j: Job) => (j.status === 'ferdig' ? 2 : inTank(j) ? 1 : 0);

export function Driver({ jobs, personId, jobId, setJobId, office }: { jobs: Job[]; personId: string; jobId: string | null; setJobId: (id: string | null) => void; office: boolean }) {
  const [pick, setPick] = useState(() => (driver(read(PICK_KEY)) ? read(PICK_KEY) : config.drivers[0]?.id ?? ''));
  const me = office ? pick : personId;
  const mine = jobs.filter(j => j.driver === me);
  const j = mine.find(x => x.id === jobId);
  const content = j ? <DriverJob j={j} mine={mine} back={() => setJobId(null)} /> : <JobList me={me} mine={mine} open={setJobId} greet={!office} />;
  if (!office) return <div className="driver solo">{content}</div>;
  return (
    <Page
      className="sjafor"
      title={tr('Sjåfør')}
      sub={tr('Slik ser sjåføren jobbene sine på mobilen.')}
      actions={
        <div className="drvpick" role="group" aria-label={tr('Velg sjåfør')}>
          {config.drivers.map(d => (
            <button
              key={d.id}
              type="button"
              aria-pressed={d.id === me}
              onClick={() => {
                setDriverPick(d.id);
                setPick(d.id);
                setJobId(null);
              }}
            >
              <Avatar name={d.name} size={26} /> {d.name.split(' ')[0]}
            </button>
          ))}
        </div>
      }
    >
      <div className="driver">{content}</div>
    </Page>
  );
}

function JobList({ me, mine, open, greet }: { me: string; mine: Job[]; open: (id: string) => void; greet: boolean }) {
  const today = dayOffset(0);
  const d = driver(me);
  const todays = mine.filter(j => (j.status === 'aktiv' && j.date <= today) || (j.status === 'ferdig' && j.closedAt === today)).sort((a, b) => rank(a) - rank(b) || byTime(a, b));
  const later = mine.filter(j => j.status === 'aktiv' && j.date > today).sort(byTime);
  const done = todays.filter(j => j.status === 'ferdig' || inTank(j)).length;
  const dateText = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="pad">
      {greet && (
        <div className="hello">
          <h2>{tr('Hei, {n}', { n: d?.name.split(' ')[0] ?? '' })}</h2>
          <span className="muted cap">{dateText}</span>
        </div>
      )}

      <section className="dsec">
        <div className="lab">
          {tr('I dag')}
          {todays.length > 0 && <span className="lab-n"> · {tr('{a} av {b} ferdig', { a: done, b: todays.length })}</span>}
        </div>
        {todays.length ? <Rows list={todays} open={open} /> : <p className="empty">{tr('Ingen jobber i dag.')}</p>}
      </section>

      {later.length > 0 && (
        <section className="dsec">
          <div className="lab">{tr('Kommende')}</div>
          <Rows list={later} open={open} />
        </section>
      )}
    </div>
  );
}

function Rows({ list, open }: { list: Job[]; open: (id: string) => void }) {
  const today = dayOffset(0);
  return (
    <ul className="joblist">
      {list.map(j => (
        <li key={j.id}>
          <button className={cx('jrow', j.status === 'ferdig' && 'done', underway(j) && !inTank(j) && 'current')} onClick={() => open(j.id)}>
            <span className="jr-time">{j.date === today ? j.time || '–' : relDay(j.date)}</span>
            <span className="jr-text">
              <b>
                {j.urgent && j.status !== 'ferdig' && <span className="hast">{tr('HAST')}</span>}
                {j.customer}
              </b>
              <small>
                {trd(j.service)} · {j.address}
              </small>
            </span>
            <StagePill j={j} />
            <Icon name="chevron" size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function DriverJob({ j, mine, back }: { j: Job; mine: Job[]; back: () => void }) {
  const v = vehicle(j.car);
  const done = j.status === 'ferdig';
  const by = driver(j.driver)?.name || j.driverName || tr('Sjåfør');

  return (
    <div className="pad jobpage">
      <button className="back" onClick={back}>
        ‹ {tr('Alle jobber')}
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
        <StatusTiles j={j} by={by} tank={mine.filter(inTank)} bar onDone={back} />
      </section>

      <DocList j={j} who="driver" readOnly={isLive() && done} />
    </div>
  );
}
