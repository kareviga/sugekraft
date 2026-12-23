import { useState } from 'react';
import { config } from '../config';
import { DayPlan } from '../components/DayPlan';
import { Guide } from '../components/Guide';
import { JobMap } from '../components/JobMap';
import { Icon } from '../components/Icon';
import { JobForm } from '../components/JobForm';
import { RequestDialog } from '../components/Requests';
import { EventList } from '../components/Tracker';
import { Page, StagePill } from '../components/ui';
import { updateJob } from '../store';
import { needsFollowUp } from '../lib/docs';
import { todayEvents } from '../lib/events';
import { inTank } from '../lib/steps';
import { toast } from '../lib/toast';
import { cx, dayOffset, isoWeek, relDay, shiftDate, weekStart } from '../lib/utils';
import { told } from '../lib/work';
import type { Job, View } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Bedrift: Oversikt.
 *  1. Trenger deg – nye bestillinger, jobber uten sjåfør og ferdige jobber som mangler dokumentasjon
 *     – og dagens jobber i kart ved siden av
 *  2. Dagsplan – én tidslinje per sjåfør med dagens jobber og hvor sjåførene er nå
 *  3. Siste hendelser – det som har skjedd, og hvilke beskjeder kundene har fått – og uka i tall
 */

const byTime = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');
const FEED = 6;

export function Overview({
  jobs,
  requests,
  openJob,
  go,
  showDriver,
}: {
  jobs: Job[];
  requests: Job[];
  openJob: (id: string) => void;
  go: (v: View) => void;
  showDriver: (driverId: string) => void;
}) {
  const today = dayOffset(0);
  const [form, setForm] = useState(false);
  const [req, setReq] = useState<{ j: Job; decline: boolean } | null>(null);
  const [more, setMore] = useState(false);

  const unassigned = jobs.filter(j => j.status === 'kommende').sort(byTime);
  const lacking = needsFollowUp(jobs);
  const round = jobs.filter(j => (j.status === 'aktiv' && j.date <= today) || (j.status === 'ferdig' && j.closedAt === today));
  const finished = round.filter(j => j.status === 'ferdig' || inTank(j));
  const mapJobs = [...round, ...unassigned.filter(j => j.date <= today)];
  const events = todayEvents([...jobs, ...requests]);
  const todo = requests.length + unassigned.length + lacking.length;
  const dateText = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

  /** Bilen sjåføren kjører i dag (fra en av dagens jobber), ellers bilen med samme plass i lista */
  const carFor = (driverId: string) =>
    jobs.find(j => j.driver === driverId && j.car && j.status === 'aktiv')?.car ??
    config.vehicles.filter(v => v.active !== false)[config.drivers.findIndex(d => d.id === driverId)]?.id ??
    '';
  const assign = (j: Job, driverId: string) => {
    const d = config.drivers.find(x => x.id === driverId)!;
    updateJob(j.id, { driver: driverId, car: j.car || carFor(driverId) }, true);
    toast(tr('{id} er lagt i runden til {d}.', { id: j.no, d: d.name }) + told(j, 'planlagt'));
  };
  const line = (j: Job) => (
    <>
      <b>{j.customer}</b>
      <small>
        {trd(j.service)} · {relDay(j.date)}
        {j.time ? ` ${tr('kl.')} ${j.time}` : ''}
      </small>
    </>
  );

  return (
    <Page
      className="overview"
      title={tr('Oversikt')}
      sub={
        <span className="cap">
          {dateText}
          {round.length > 0 && ` · ${tr('{a} av {b} jobber ferdig i dag', { a: finished.length, b: round.length })}`}
        </span>
      }
      actions={
        <button className="btn" onClick={() => setForm(true)}>
          <Icon name="plus" size={18} /> {tr('Ny jobb')}
        </button>
      }
    >
      <Guide go={go} />

      <div className="ov-cols">
      <section className="card" id="trenger">
        <div className="cardhead">
          <h3>{tr('Trenger deg')}</h3>
          {todo > 0 && <span className="count">{todo}</span>}
        </div>
        {todo === 0 ? (
          <p className="allgood">
            <Icon name="check" size={18} /> {tr('Alt er i orden.')}
          </p>
        ) : (
          <ul className="todo">
            {requests.map(j => (
              <li key={j.id}>
                <button className="td-main" onClick={() => openJob(j.id)}>
                  <StagePill j={j} />
                  <span>{line(j)}</span>
                </button>
                <span className="td-actions">
                  <button className="btn small finish" onClick={() => setReq({ j, decline: false })}>
                    {tr('Godta')}
                  </button>
                  <button className="btn small alt" onClick={() => setReq({ j, decline: true })}>
                    {tr('Avvis')}
                  </button>
                </span>
              </li>
            ))}
            {unassigned.map(j => (
              <li key={j.id}>
                <button className="td-main" onClick={() => openJob(j.id)}>
                  <StagePill j={j} />
                  <span>{line(j)}</span>
                </button>
                <span className="td-actions">
                  <small className="muted">{tr('Gi til')}</small>
                  {config.drivers.map(d => (
                    <button key={d.id} className="btn small alt" onClick={() => assign(j, d.id)}>
                      {d.name.split(' ')[0]}
                    </button>
                  ))}
                </span>
              </li>
            ))}
            {lacking.map(({ j, miss }) => (
              <li key={j.id}>
                <button className="td-main" onClick={() => openJob(j.id)}>
                  <span className="chip warn">{tr('Mangler dok.')}</span>
                  <span>
                    <b>{j.customer}</b>
                    <small>
                      {trd(j.service)} · {tr('Mangler')}: {miss.map(m => m.label.toLowerCase()).join(', ')}
                    </small>
                  </span>
                </button>
                <span className="td-actions">
                  <button className="btn small alt" onClick={() => openJob(j.id)}>
                    {tr('Fyll ut')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card ov-map">
        <div className="cardhead">
          <h3>{tr('Kart – i dag')}</h3>
          <button className="link small" onClick={() => go('jobber')}>
            {tr('Alle jobber')} →
          </button>
        </div>
        <div className="ov-mapbox">
          <JobMap jobs={mapJobs} onSelect={openJob} fitKey="oversikt" />
        </div>
      </section>
      </div>

      <DayPlan jobs={jobs} openJob={openJob} showDriver={showDriver} />

      <div className="ov-cols">
        <section className="card">
          <div className="cardhead">
            <h3>{tr('Siste hendelser')}</h3>
            {events.some(e => e.cust) && (
              <span className="told-count">
                <Icon name="bell" size={13} /> {tr('= kunden fikk beskjed')}
              </span>
            )}
          </div>
          <div className="feedwrap">
            <EventList events={more ? events : events.slice(0, FEED)} mode="office" onOpen={openJob} compact />
            {events.length > FEED && (
              <button className="link small" onClick={() => setMore(m => !m)}>
                {more ? tr('Vis færre') : tr('Vis alle ({n})', { n: events.length })}
              </button>
            )}
          </div>
        </section>
        <WeekCard jobs={[...jobs, ...requests]} go={go} />
      </div>

      {form && (
        <JobForm
          onClose={() => setForm(false)}
          onSaved={j => {
            setForm(false);
            toast(
              j.driver
                ? tr('{id} er lagt i runden til {d}.', { id: j.no, d: config.drivers.find(x => x.id === j.driver)?.name ?? '' })
                : tr('{id} er lagret. Fordel den under «Trenger deg».', { id: j.no }),
            );
          }}
        />
      )}
      {req && <RequestDialog r={req.j} decline={req.decline} onClose={() => setReq(null)} onAccepted={() => setReq(null)} />}
    </Page>
  );
}

/** Uka med antall jobber per dag (ferdige, planlagte/pågående og nye). Trykk for å åpne kalenderen. */
function WeekCard({ jobs, go }: { jobs: Job[]; go: (v: View) => void }) {
  const today = dayOffset(0);
  const start = weekStart(today);
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
  const data = days.map(d => {
    const js = jobs.filter(j => j.date === d);
    return {
      d,
      done: js.filter(j => j.status === 'ferdig').length,
      active: js.filter(j => j.status === 'aktiv').length,
      fresh: js.filter(j => j.status === 'kommende').length,
    };
  });
  const max = Math.max(1, ...data.map(x => x.done + x.active + x.fresh));
  const wd = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '');
  return (
    <section className="card weekcard">
      <div className="cardhead">
        <h3>{tr('Uke {n}', { n: isoWeek(start) })}</h3>
        <button className="link small" onClick={() => go('kalender')}>
          {tr('Åpne kalender')} →
        </button>
      </div>
      <div className="wk-bars">
        {data.map(x => {
          const n = x.done + x.active + x.fresh;
          return (
            <button key={x.d} className={cx('wk-day', x.d === today && 'today')} onClick={() => go('kalender')} title={tr('{n} jobber', { n })}>
              <span className="wk-n">{n || ''}</span>
              <span className="wk-col">
                <span className="wk-bar" style={{ height: `${Math.round((n / max) * 120)}px` }}>
                  <i className="done" style={{ flexGrow: x.done }} />
                  <i className="active" style={{ flexGrow: x.active }} />
                  <i className="fresh" style={{ flexGrow: x.fresh }} />
                </span>
              </span>
              <span className="wk-label cap">{wd(x.d)}</span>
            </button>
          );
        })}
      </div>
      <div className="wk-legend" aria-hidden="true">
        <span>
          <i className="done" /> {tr('Ferdig')}
        </span>
        <span>
          <i className="active" /> {tr('Planlagt eller pågår')}
        </span>
        <span>
          <i className="fresh" /> {tr('Ny')}
        </span>
      </div>
    </section>
  );
}
