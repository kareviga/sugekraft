import { useState } from 'react';
import { config } from '../config';
import { JobForm } from '../components/JobForm';
import { RequestDialog } from '../components/Requests';
import { Avatar, StagePill } from '../components/ui';
import { updateJob } from '../store';
import { inTank, stage, STAGE_LABEL, underway } from '../lib/steps';
import { toast } from '../lib/toast';
import { cx, dayOffset, isNoMass, num, relDay, vehicle } from '../lib/utils';
import type { Job } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Kontoret: «I dag». Det viktigste først:
 *  1. Det som trenger kontoret – nye bestillinger og jobber uten sjåfør (fordel med ett trykk).
 *  2. Hver sjåførs runde i dag, med hvor de er akkurat nå og hva som ligger i tanken.
 */

const byTime = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');
const cubic = (list: Job[]) => list.reduce((a, j) => a + (j.unit === 'm³' && !isNoMass(j) ? +j.amount || 0 : 0), 0);

export function Today({ jobs, requests, openJob }: { jobs: Job[]; requests: Job[]; openJob: (id: string) => void }) {
  const today = dayOffset(0);
  const [form, setForm] = useState(false);
  const [req, setReq] = useState<{ j: Job; decline: boolean } | null>(null);

  const unassigned = jobs.filter(j => j.status === 'kommende').sort(byTime);
  const round = jobs.filter(j => (j.status === 'aktiv' && j.date <= today) || (j.status === 'ferdig' && j.closedAt === today));
  const finished = round.filter(j => j.status === 'ferdig' || inTank(j));
  const dateText = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

  /** Bilen sjåføren kjører i dag (fra en av dagens jobber), ellers bilen med samme plass i lista */
  const carFor = (driverId: string) =>
    jobs.find(j => j.driver === driverId && j.car && j.status === 'aktiv')?.car ??
    config.vehicles.filter(v => v.active !== false)[config.drivers.findIndex(d => d.id === driverId)]?.id ??
    '';
  const assign = (j: Job, driverId: string) => {
    const d = config.drivers.find(x => x.id === driverId)!;
    updateJob(j.id, { driver: driverId, car: j.car || carFor(driverId) }, true);
    toast(tr('{id} er lagt i runden til {d}.', { id: j.no, d: d.name }));
  };

  return (
    <div className="page today">
      <div className="pagehead spread">
        <div>
          <h2>{tr('I dag')}</h2>
          <span className="muted cap">{dateText}</span>
        </div>
        <button className="btn" onClick={() => setForm(true)}>
          {tr('+ Ny jobb')}
        </button>
      </div>

      {round.length > 0 && (
        <section className="card daysum">
          <div className="ds-text">
            <b>{finished.length}</b> {tr('av {n} jobber ferdig i dag', { n: round.length })}
            {cubic(finished) > 0 && <span className="muted"> · {tr('{m} m³ hentet', { m: num(cubic(finished)) })}</span>}
          </div>
          <div className="bar">
            <i style={{ width: `${(finished.length / round.length) * 100}%` }} />
          </div>
        </section>
      )}

      <section className="card">
        <div className="cardhead">
          <h3>{tr('Trenger deg')}</h3>
          {requests.length + unassigned.length > 0 && <span className="count">{requests.length + unassigned.length}</span>}
        </div>
        {requests.length + unassigned.length === 0 ? (
          <p className="allgood">✓ {tr('Ingen nye bestillinger, og alle jobber er fordelt.')}</p>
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
                  ◐ {tr('I tanken')}: {tank.map(j => j.customer).join(', ')}
                  {cubic(tank) > 0 && ` · ${num(cubic(tank))} m³`}
                </p>
              )}
            </section>
          );
        })}
      </div>

      {form && (
        <JobForm
          onClose={() => setForm(false)}
          onSaved={j => {
            setForm(false);
            toast(j.driver ? tr('{id} er lagt i runden til {d}.', { id: j.no, d: config.drivers.find(x => x.id === j.driver)?.name ?? '' }) : tr('{id} er lagret. Fordel den under «Trenger deg».', { id: j.no }));
          }}
        />
      )}
      {req && <RequestDialog r={req.j} decline={req.decline} onClose={() => setReq(null)} onAccepted={() => setReq(null)} />}
    </div>
  );
}
