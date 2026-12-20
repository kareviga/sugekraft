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
import { cx, dayOffset, isNoMass, num, relDay } from '../lib/utils';
import { told } from '../lib/work';
import type { Job, View } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Bedrift: Oversikt – bare det viktigste, i én kolonne:
 *  1. Trenger deg – nye bestillinger, jobber uten sjåfør og ferdige jobber som mangler dokumentasjon
 *  2. Sjåførene – én linje per sjåfør med hvor de er nå (trykk for å se sjåførens jobber)
 *  3. Siste hendelser – det som har skjedd, og hvilke beskjeder kundene har fått
 */

const byTime = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');
const cubic = (list: Job[]) => list.reduce((a, j) => a + (j.unit === 'm³' && !isNoMass(j) ? +j.amount || 0 : 0), 0);
const FEED = 4;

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
    <div className="page overview">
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

      <Guide go={go} />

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

      <section className="card">
        <div className="cardhead">
          <h3>{tr('Sjåførene')}</h3>
        </div>
        <ul className="drvrows">
          {config.drivers.map(d => {
            const mine = round.filter(j => j.driver === d.id);
            const open = mine.filter(j => j.status === 'aktiv' && !inTank(j)).sort(byTime);
            const now = open.find(underway);
            const done = mine.filter(j => j.status === 'ferdig' || inTank(j)).length;
            const s = now ? stage(now) : null;
            const since = now && (now.steps.ankommet ?? now.steps.kjoring)?.time;
            return (
              <li key={d.id}>
                <button onClick={() => showDriver(d.id)}>
                  <Avatar name={d.name} size={38} />
                  <span className="dr-who">
                    <b>{d.name}</b>
                    <small className={cx(s && `is-${s}`)}>
                      {now
                        ? `${tr(STAGE_LABEL[s!])} · ${now.customer}${since ? ` · ${tr('siden {t}', { t: since })}` : ''}`
                        : open.length
                          ? `${tr('Neste')}: ${open[0].time ? `${open[0].time} ` : ''}${open[0].customer}`
                          : mine.length
                            ? tr('Ferdig for i dag')
                            : tr('Ingen jobber i dag')}
                    </small>
                  </span>
                  {mine.length > 0 && <span className="dr-count">{tr('{a} av {b}', { a: done, b: mine.length })}</span>}
                  <Icon name="chevron" size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <div className="cardhead">
          <h3>{tr('Siste hendelser')}</h3>
          {events.some(e => e.cust) && (
            <span className="told-count">
              <Icon name="bell" size={13} /> {tr('Kundene får beskjed automatisk')}
            </span>
          )}
        </div>
        <div className="feedwrap">
          <EventList events={more ? events : events.slice(0, FEED)} mode="office" onOpen={openJob} />
          {events.length > FEED && (
            <button className="link small" onClick={() => setMore(m => !m)}>
              {more ? tr('Vis færre') : tr('Vis alle ({n})', { n: events.length })}
            </button>
          )}
        </div>
      </section>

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
