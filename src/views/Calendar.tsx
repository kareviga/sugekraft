import { Fragment, useState } from 'react';
import { config } from '../config';
import { Icon } from '../components/Icon';
import { JobForm } from '../components/JobForm';
import { Avatar, Page } from '../components/ui';
import { stage } from '../lib/steps';
import { cx, dayOffset, isoWeek, shiftDate, weekStart } from '../lib/utils';
import { JobPanel, savedToast } from './Office';
import type { Job } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Bedrift: Kalender. Ukeplan med én rad per sjåfør (og «Ikke fordelt» øverst når det finnes slike)
 * og én kolonne per dag. Bla mellom ukene. Trykk på en jobb for å åpne den i panelet.
 * På mobil vises uka som en liste per dag.
 */

const byTime = (a: Job, b: Job) => (a.time || '99').localeCompare(b.time || '99') || a.customer.localeCompare(b.customer, 'nb');

export function Calendar({ jobs, requests }: { jobs: Job[]; requests: Job[] }) {
  const [week, setWeek] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const all = [...jobs, ...requests];
  const today = dayOffset(0);
  const start = shiftDate(weekStart(today), week * 7);
  const days = Array.from({ length: 7 }, (_, i) => shiftDate(start, i));
  const end = days[6];
  const inWeek = all.filter(j => j.date >= start && j.date <= end).sort(byTime);
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), o);
  const unassigned = inWeek.filter(j => !j.driver && j.status !== 'ferdig');
  const rows: [string, string, Job[]][] = [
    ...(unassigned.length ? [['', tr('Ikke fordelt'), unassigned] as [string, string, Job[]]] : []),
    ...config.drivers.map(d => [d.id, d.name, inWeek.filter(j => j.driver === d.id)] as [string, string, Job[]]),
  ];
  const open = all.find(j => j.id === sel);
  const who = (j: Job) => config.drivers.find(d => d.id === j.driver)?.name.split(' ')[0] ?? tr('Ikke fordelt');

  const chip = (j: Job, withDriver = false) => (
    <button
      key={j.id}
      className={cx('cal-job', j.request === 'venter' ? 'wait' : stage(j), j.id === sel && 'sel')}
      onClick={() => setSel(j.id)}
      title={`${j.time ? `${j.time} · ` : ''}${j.customer} · ${trd(j.service)}`}
    >
      <span className="cj-top">
        <b>{j.time || '–'}</b>
        {j.urgent && j.status !== 'ferdig' && <span className="hast">{tr('HAST')}</span>}
      </span>
      <span className="cj-name">{j.customer}</span>
      <small>
        {trd(j.service)}
        {withDriver ? ` · ${who(j)}` : ''}
      </small>
    </button>
  );

  return (
    <Page
      className="calendar"
      title={tr('Kalender')}
      sub={`${tr('Uke {n}', { n: isoWeek(start) })} · ${fmt(start, { day: 'numeric', month: 'long' })} – ${fmt(end, { day: 'numeric', month: 'long' })}`}
      actions={
        <>
          <div className="weeknav" role="group" aria-label={tr('Velg uke')}>
            <button className="btn alt" aria-label={tr('Forrige uke')} title={tr('Forrige uke')} onClick={() => setWeek(w => w - 1)}>
              ‹
            </button>
            <button className="btn alt" onClick={() => setWeek(0)} disabled={week === 0}>
              {tr('Denne uken')}
            </button>
            <button className="btn alt" aria-label={tr('Neste uke')} title={tr('Neste uke')} onClick={() => setWeek(w => w + 1)}>
              ›
            </button>
          </div>
          <button className="btn" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} /> {tr('Ny jobb')}
          </button>
        </>
      }
    >
      <section className="card cal">
        <div className="cal-grid">
          <div className="cal-corner" />
          {days.map(d => (
            <div key={d} className={cx('cal-day', d === today && 'today')}>
              <span className="cap">{fmt(d, { weekday: 'short' }).replace('.', '')}</span>
              <b>{fmt(d, { day: 'numeric' })}</b>
            </div>
          ))}
          {rows.map(([id, name, list]) => (
            <Fragment key={id || 'none'}>
              <div className={cx('cal-who', !id && 'none')}>
                {id ? <Avatar name={name} size={30} /> : <span className="cal-dot" />}
                <span>{id ? name.split(' ')[0] : name}</span>
              </div>
              {days.map(d => (
                <div key={d} className={cx('cal-cell', d === today && 'today')}>
                  {list.filter(j => j.date === d).map(j => chip(j))}
                </div>
              ))}
            </Fragment>
          ))}
        </div>

        <div className="cal-list">
          {days.map(d => {
            const list = inWeek.filter(j => j.date === d);
            return (
              <div key={d} className={cx('cal-lday', d === today && 'today')}>
                <div className="cal-lhead">
                  <b className="cap">{fmt(d, { weekday: 'long' })}</b> <span className="muted">{fmt(d, { day: 'numeric', month: 'long' })}</span>
                </div>
                {list.length ? <div className="cal-lchips">{list.map(j => chip(j, true))}</div> : <p className="note">{tr('Ingen jobber')}</p>}
              </div>
            );
          })}
        </div>
      </section>

      {open && <JobPanel j={open} onClose={() => setSel(null)} />}
      {creating && (
        <JobForm
          onClose={() => setCreating(false)}
          onSaved={j => {
            setCreating(false);
            savedToast(j);
          }}
        />
      )}
    </Page>
  );
}
