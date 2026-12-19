import { useState } from 'react';
import { config } from '../config';
import { Guide } from '../components/Guide';
import { Icon } from '../components/Icon';
import { JobForm } from '../components/JobForm';
import { RequestDialog } from '../components/Requests';
import { EventList } from '../components/Tracker';
import { Avatar, StagePill } from '../components/ui';
import { updateJob } from '../store';
import { needsFollowUp } from '../lib/docs';
import { todayEvents } from '../lib/events';
import { inTank, stage, STAGE_LABEL, underway } from '../lib/steps';
import { toast } from '../lib/toast';
import { told } from '../lib/work';
import { cx, dayOffset, isNoMass, num, relDay, vehicle } from '../lib/utils';
import type { Job, View } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Bedrift: Oversikt. Det viktigste først:
 *  1. Kom i gang (demo)
 *  2. Trenger deg – nye bestillinger, jobber uten sjåfør og ferdige jobber som mangler dokumentasjon
 *  3. Sjåførene i dag – hvor de er nå, runden og hva som ligger i tanken
 *  4. Hendelser i dag – alt som skjer, og hvilke beskjeder kundene har fått
 */

const byTime = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');
const cubic = (list: Job[]) => list.reduce((a, j) => a + (j.unit === 'm³' && !isNoMass(j) ? +j.amount || 0 : 0), 0);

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
  const events = todayEvents([...jobs, ...requests]);
  const sentToday = events.filter(e => e.cust).length;
  const todo = requests.length + unassigned.length + lacking.length;
  const h = new Date().getHours();
  const hello = h < 10 ? tr('God morgen') : h < 17 ? tr('God dag') : tr('God kveld');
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

  return (
    <div className="page overview">
      <Guide go={go} />

      <div className="pagehead">
        <div>
          <h2>{hello}</h2>
          <span className="muted cap">
            {dateText}
            {round.length > 0 && ` · ${tr('{a} av {b} jobber ferdig i dag', { a: finished.length, b: round.length })}`}
            {cubic(finished) > 0 && ` · ${tr('{m} m³ hentet', { m: num(cubic(finished)) })}`}
          </span>
        </div>
        <button className="btn" onClick={() => setForm(true)}>
          <Icon name="plus" size={18} /> {tr('Ny jobb')}
        </button>
      </div>

      <div className="ov-grid">
        <div className="ov-main">
          <section className="card" id="trenger">
            <div className="cardhead">
              <h3>{tr('Trenger deg')}</h3>
              {todo > 0 && <span className="count">{todo}</span>}
            </div>
            {todo === 0 ? (
              <p className="allgood">
                <Icon name="check" size={18} /> {tr('Alt er i orden. Ingen nye bestillinger, alle jobber er fordelt og dokumentert.')}
              </p>
            ) : (
              <ul className="todo">
                {requests.map(j => (
                  <li key={j.id}>
                    <button className="td-main" onClick={() => openJob(j.id)}>
                      <StagePill j={j} />
                      <span>
                        <b>{j.customer}</b>
                        <small>
                          {trd(j.service)} · {relDay(j.date)}
                          {j.time ? ` ${tr('kl.')} ${j.time}` : ''} · {j.address}
                        </small>
                      </span>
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
                      <span>
                        <b>{j.customer}</b>
                        <small>
                          {trd(j.service)} · {relDay(j.date)}
                          {j.time ? ` ${tr('kl.')} ${j.time}` : ''} · {j.address}
                        </small>
                      </span>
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
                          {trd(j.service)} · {relDay(j.date)} · {tr('Mangler')}: {miss.map(m => m.label.toLowerCase()).join(', ')}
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

          <div className="lanes">
            {config.drivers.map(d => {
              const mine = round.filter(j => j.driver === d.id);
              const order = [...mine].sort((a, b) => (a.status === 'ferdig' ? 0 : inTank(a) ? 1 : 2) - (b.status === 'ferdig' ? 0 : inTank(b) ? 1 : 2) || byTime(a, b));
              const open = mine.filter(j => j.status === 'aktiv' && !inTank(j)).sort(byTime);
              const now = open.find(underway);
              const tank = mine.filter(inTank);
              const done = mine.filter(j => j.status === 'ferdig' || inTank(j)).length;
              const car = vehicle((now ?? open[0] ?? mine[0])?.car ?? carFor(d.id));
              const s = now ? stage(now) : null;
              const since = now && (now.steps.ankommet ?? now.steps.kjoring)?.time;
              return (
                <section key={d.id} className="card lane">
                  <header className="lane-head">
                    <Avatar name={d.name} size={40} />
                    <div>
                      <b>{d.name}</b>
                      <small className="muted">
                        {car ? `${car.name} · ` : ''}
                        {mine.length ? tr('{a} av {b} ferdig', { a: done, b: mine.length }) : tr('Ingen jobber i dag')}
                      </small>
                    </div>
                    <button className="link small" onClick={() => showDriver(d.id)}>
                      {tr('Se som {n}', { n: d.name.split(' ')[0] })}
                    </button>
                  </header>
                  <p className={cx('lane-now', s ?? (open.length ? 'planlagt' : 'ledig'))}>
                    {now ? (
                      <>
                        <b>{tr(STAGE_LABEL[s!])}</b> · {now.customer}
                        {since ? <span className="muted"> · {tr('siden {t}', { t: since })}</span> : null}
                      </>
                    ) : open.length ? (
                      <>
                        <b>{tr('Neste')}</b> · {open[0].time ? `${open[0].time} ` : ''}
                        {open[0].customer}
                      </>
                    ) : (
                      <b>{mine.length ? tr('Ferdig for i dag') : tr('Ledig')}</b>
                    )}
                  </p>
                  {order.length > 0 && (
                    <ul className="lane-list">
                      {order.map(j => (
                        <li key={j.id}>
                          <button onClick={() => openJob(j.id)} className={cx(j.status === 'ferdig' && 'isdone')}>
                            <span className="ll-time">{j.time || '–'}</span>
                            <span className="ll-text">
                              {j.customer}
                              <small>{trd(j.service)}</small>
                            </span>
                            <StagePill j={j} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {tank.length > 0 && (
                    <p className="lane-tank">
                      <Icon name="drop" size={15} /> {tr('I tanken')}: {tank.map(j => j.customer).join(', ')}
                      {cubic(tank) > 0 && ` · ${num(cubic(tank))} m³`}
                    </p>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        <aside className="card ov-feed">
          <div className="cardhead">
            <h3>{tr('Hendelser i dag')}</h3>
            {sentToday > 0 && (
              <span className="told-count">
                <Icon name="bell" size={13} /> {tr('{n} kundevarsler', { n: sentToday })}
              </span>
            )}
          </div>
          <div className="feedwrap">
            <EventList events={more ? events : events.slice(0, 8)} mode="office" onOpen={openJob} />
            {events.length > 8 && (
              <button className="link small" onClick={() => setMore(m => !m)}>
                {more ? tr('Vis færre') : tr('Vis alle ({n})', { n: events.length })}
              </button>
            )}
          </div>
        </aside>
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
    </div>
  );
}
