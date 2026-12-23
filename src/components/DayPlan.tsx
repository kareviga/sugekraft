import { config } from '../config';
import { inTank, stage, STAGE_LABEL, underway } from '../lib/steps';
import { cx, dayOffset, fromMin, nowHHMM, toMin } from '../lib/utils';
import type { Job } from '../types';
import { Icon } from './Icon';
import { Avatar } from './ui';
import { tr, trd } from '../i18n';

/*
 * Dagsplan: én tidslinje per sjåfør med dagens jobber som blokker, og en strek for «nå».
 * Blokken går fra «På vei» (eller planlagt tid) til «Ferdig på stedet». Planlagte jobber vises
 * med en antatt varighet. Trykk på en jobb for å åpne den, eller på sjåføren for å se sjåførens jobber.
 * På mobil vises bare sjåførene med hvor de er nå.
 */

const byTime = (a: Job, b: Job) => (a.time || '99').localeCompare(b.time || '99');
/** Antatt varighet for en jobb som ikke er gjort ennå */
const PLANNED_MIN = 60;

function span(j: Job, now: number): [number, number] | null {
  const s = j.steps;
  const start = s.kjoring?.time || s.ankommet?.time || j.time;
  if (!start) return null;
  const a = toMin(start);
  const end = s.ferdig?.time || s.fullfort?.time;
  let b = end ? toMin(end) : underway(j) ? Math.max(now, a + 15) : a + PLANNED_MIN;
  if (b <= a) b = a + 30;
  return [a, Math.max(b, a + 20)];
}

export function DayPlan({ jobs, openJob, showDriver }: { jobs: Job[]; openJob: (id: string) => void; showDriver: (driverId: string) => void }) {
  const today = dayOffset(0);
  const now = toMin(nowHHMM());
  const round = jobs.filter(j => j.driver && ((j.status === 'aktiv' && j.date <= today) || (j.status === 'ferdig' && j.closedAt === today)));
  const blocks = round.flatMap(j => {
    const sp = span(j, now);
    return sp ? [{ j, sp }] : [];
  });
  // tidsrommet som vises: minst 06–18, utvidet så alle jobbene og «nå» får plass
  const lo = Math.max(0, Math.floor(Math.min(6 * 60, now, ...blocks.map(b => b.sp[0])) / 60) * 60);
  const hi = Math.min(24 * 60, Math.ceil(Math.max(18 * 60, now + 30, ...blocks.map(b => b.sp[1])) / 60) * 60);
  const pct = (m: number) => ((Math.min(Math.max(m, lo), hi) - lo) / (hi - lo)) * 100;
  const step = hi - lo > 12 * 60 ? 120 : 60;
  const ticks: number[] = [];
  for (let h = Math.ceil(lo / step) * step; h <= hi; h += step) ticks.push(h);

  return (
    <section className="card dayplan">
      <div className="cardhead">
        <h3>{tr('Dagsplan')}</h3>
        <small className="muted dp-hint">{tr('Trykk på en jobb for å åpne den')}</small>
      </div>
      <div className="dp-body">
        <div className="dp-row dp-axis" aria-hidden="true">
          <span className="dp-label" />
          <div className="dp-track">
            {ticks.map(t => (
              <span key={t} className="dp-tick" style={{ left: `${pct(t)}%` }}>
                {fromMin(t)}
              </span>
            ))}
          </div>
        </div>
        {config.drivers.map(d => {
          const mine = round.filter(j => j.driver === d.id);
          const open = mine.filter(j => j.status === 'aktiv' && !inTank(j)).sort(byTime);
          const cur = open.find(underway);
          const done = mine.filter(j => j.status === 'ferdig' || inTank(j)).length;
          const s = cur ? stage(cur) : null;
          const since = cur && (cur.steps.ankommet ?? cur.steps.kjoring)?.time;
          return (
            <div key={d.id} className="dp-row">
              <button className="dp-label" onClick={() => showDriver(d.id)}>
                <Avatar name={d.name} size={36} />
                <span className="dr-who">
                  <b>
                    {d.name}
                    {mine.length > 0 && <span className="dr-count"> · {tr('{a} av {b}', { a: done, b: mine.length })}</span>}
                  </b>
                  <small className={cx(s && `is-${s}`)}>
                    {cur
                      ? `${tr(STAGE_LABEL[s!])} · ${cur.customer}${since ? ` · ${tr('siden {t}', { t: since })}` : ''}`
                      : open.length
                        ? `${tr('Neste')}: ${open[0].time ? `${open[0].time} ` : ''}${open[0].customer}`
                        : mine.length
                          ? tr('Ferdig for i dag')
                          : tr('Ingen jobber i dag')}
                  </small>
                </span>
                <Icon name="chevron" size={16} />
              </button>
              <div className="dp-track">
                {ticks.map(t => (
                  <i key={t} className="dp-grid" style={{ left: `${pct(t)}%` }} />
                ))}
                {now >= lo && now <= hi && <i className="dp-now" style={{ left: `${pct(now)}%` }} title={tr('Nå')} />}
                {blocks
                  .filter(b => b.j.driver === d.id)
                  .map(({ j, sp }) => (
                    <button
                      key={j.id}
                      className={cx('dp-job', stage(j), j.urgent && j.status !== 'ferdig' && 'urgent')}
                      style={{ left: `${pct(sp[0])}%`, width: `${pct(sp[1]) - pct(sp[0])}%` }}
                      onClick={() => openJob(j.id)}
                      title={`${fromMin(sp[0])}–${fromMin(sp[1])} · ${j.customer} · ${trd(j.service)} · ${tr(STAGE_LABEL[stage(j)])}`}
                    >
                      <span>{j.customer}</span>
                    </button>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="dp-legend" aria-hidden="true">
        <span>
          <i className="planlagt" /> {tr('Planlagt')}
        </span>
        <span>
          <i className="pavei" /> {tr('På vei / på stedet')}
        </span>
        <span>
          <i className="itanken" /> {tr('I tanken')}
        </span>
        <span>
          <i className="ferdig" /> {tr('Ferdig')}
        </span>
        <span>
          <i className="nowline" /> {tr('Nå')}
        </span>
      </div>
    </section>
  );
}
