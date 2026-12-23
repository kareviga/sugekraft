import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../components/Icon';
import { JobMap } from '../components/JobMap';
import { JobForm } from '../components/JobForm';
import { RequestDialog } from '../components/Requests';
import { EventList } from '../components/Tracker';
import { DocList, StatusTiles } from '../components/Work';
import { Confirm, Mark, More, Page, StagePill } from '../components/ui';
import { DriverOptions, VehicleOptions } from '../components/VehicleOptions';
import { deleteJob, updateJob, useJobs } from '../store';
import { docCount, docMissing } from '../lib/docs';
import { jobEvents } from '../lib/events';
import { inTank, underway } from '../lib/steps';
import { toast } from '../lib/toast';
import { cx, dayOffset, daysBetween, driver, jobDriverName, mapsUrl, nice, relDay, vehicleLong, vehicleName } from '../lib/utils';
import { closeJobs, OFFICE, reopenJob, told } from '../lib/work';
import { downloadPdf } from './Archive';
import { STATUS_LABEL, type Job, type Status } from '../types';
import { tr, trd } from '../i18n';

/*
 * Bedrift: Jobber. Standard er en oversiktlig liste (kunde, oppdrag, når, sjåfør, status),
 * gruppert i Nye, Aktive og Ferdige. «Vis i kart» viser listen og kartet side om side.
 * Trykk på en jobb for å åpne den i et panel: plan (sjåfør og bil), fremdrift, dokumentasjon
 * og loggen med kundevarsler. Kontoret kan registrere fremdrift og fylle ut på vegne av sjåføren.
 */

const ORDER: Record<Status, number> = { kommende: 0, aktiv: 1, ferdig: 2 };
/** Ferdige jobber vises i listen så lenge – eldre finnes under Rapporter */
const DONE_DAYS = 30;
type Tab = 'alle' | Status;
const GROUP: Record<Status, string> = { kommende: 'Nye', aktiv: 'Aktive', ferdig: 'Ferdige siste 30 dager' };

export function Office({ jobs: baseJobs, requests, sel, setSel }: { jobs: Job[]; requests: Job[]; sel: string | null; setSel: (id: string | null) => void }) {
  // bestillinger fra kundeportalen vises som «Ny bestilling» sammen med jobbene
  const jobs = useMemo(() => [...baseJobs, ...requests], [baseJobs, requests]);
  const [tab, setTab] = useState<Tab>('alle');
  const [mode, setMode] = useState<'liste' | 'kart'>('liste');
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const [fly, setFly] = useState(0);

  const today = dayOffset(0);
  const ql = q.trim().toLowerCase();
  const scoped = jobs.filter(j => j.status !== 'ferdig' || daysBetween(j.date, today) <= DONE_DAYS);
  const list = scoped
    .filter(j => tab === 'alle' || j.status === tab)
    .filter(j => !ql || [j.no, j.customer, j.address, j.place, j.service, j.ref, jobDriverName(j)].join(' ').toLowerCase().includes(ql))
    .sort(
      (a, b) =>
        ORDER[a.status] - ORDER[b.status] ||
        (b.request === 'venter' ? 1 : 0) - (a.request === 'venter' ? 1 : 0) ||
        (a.status === 'ferdig' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99')),
    );
  const count = (s: Status) => scoped.filter(j => j.status === s).length;
  const s = jobs.find(j => j.id === sel);

  const pick = (id: string, flyTo: boolean) => {
    setSel(id);
    if (flyTo) setFly(n => n + 1);
  };
  const tabs: [Tab, string, number][] = [
    ['alle', 'Alle', scoped.length],
    ['kommende', 'Nye', count('kommende')],
    ['aktiv', 'Aktive', count('aktiv')],
    ['ferdig', 'Ferdige', count('ferdig')],
  ];
  /** Under «Alle» grupperes listen: Nye, Aktive, Ferdige */
  const groups: [Status | null, Job[]][] =
    tab === 'alle'
      ? (['kommende', 'aktiv', 'ferdig'] as Status[]).map(st => [st, list.filter(j => j.status === st)] as [Status, Job[]]).filter(g => g[1].length > 0)
      : [[null, list]];

  const when = (j: Job) => (j.status === 'ferdig' ? relDay(j.date) : `${relDay(j.date)}${j.time && !underway(j) ? ` ${tr('kl.')} ${j.time}` : ''}`);
  const notes = (j: Job) => {
    const miss = j.status === 'ferdig' ? docMissing(j).length : 0;
    return (
      <>
        {j.request === 'venter' && <small className="reqline">{tr('Fra kunden – trykk for å godta')}</small>}
        {miss > 0 && <small className="missline">{tr('Mangler {n} i dokumentasjonen', { n: miss })}</small>}
      </>
    );
  };
  const hast = (j: Job) => j.urgent && j.status !== 'ferdig' && <span className="hast">{tr('HAST')}</span>;

  const tools = (
    <div className="tools">
      <div className="seg" role="tablist" aria-label={tr('Vis jobber')}>
        {tabs.map(([k, l, n]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
            {tr(l)} <span>{n}</span>
          </button>
        ))}
      </div>
      {jobs.length > 8 && <input className="sel-in" type="search" placeholder={tr('Søk …')} value={q} onChange={e => setQ(e.target.value)} aria-label={tr('Søk i jobber')} />}
    </div>
  );
  const empty = <p className="empty">{tab === 'ferdig' ? tr('Ingen ferdige jobber siste 30 dager. Eldre jobber finner du under Rapporter.') : tr('Ingen jobber her.')}</p>;

  return (
    <Page
      className="jobs"
      title={tr('Jobber')}
      sub={tr('Alle jobber. Trykk på en jobb for å se og endre den.')}
      actions={
        <>
          <button className="btn alt" onClick={() => setMode(m => (m === 'liste' ? 'kart' : 'liste'))}>
            <Icon name={mode === 'liste' ? 'map' : 'list'} size={17} /> {mode === 'liste' ? tr('Vis i kart') : tr('Vis liste')}
          </button>
          <button className="btn" onClick={() => setCreating(true)}>
            <Icon name="plus" size={18} /> {tr('Ny jobb')}
          </button>
        </>
      }
    >
      {mode === 'liste' ? (
        <section className="card jtable" aria-label={tr('Jobbliste')}>
          {tools}
          {list.length ? (
            <>
              <div className="jt-head" aria-hidden="true">
                <span>{tr('Kunde')}</span>
                <span>{tr('Oppdrag')}</span>
                <span>{tr('Når')}</span>
                <span>{tr('Sjåfør')}</span>
                <span>{tr('Status')}</span>
                <span />
              </div>
              {groups.map(([st, rows]) => (
                <div key={st ?? 'alle'} className="jt-group">
                  {st && (
                    <div className="jt-gtitle">
                      {tr(GROUP[st])} <span>{rows.length}</span>
                    </div>
                  )}
                  {rows.map(j => (
                    <button key={j.id} className={cx('jt-row', j.request === 'venter' && 'req', j.id === sel && 'sel')} onClick={() => pick(j.id, false)}>
                      <span className="jt-kunde">
                        <b>
                          {hast(j)}
                          {j.customer}
                        </b>
                        <small className="jt-addr">
                          {j.address}
                          {j.place ? `, ${j.place}` : ''}
                        </small>
                        <small className="jt-mob">
                          {trd(j.service)} · {when(j)}
                          {jobDriverName(j) ? ` · ${jobDriverName(j)}` : ''}
                        </small>
                        {notes(j)}
                      </span>
                      <span className="jt-cell">{trd(j.service)}</span>
                      <span className="jt-cell">{when(j)}</span>
                      <span className="jt-cell">{jobDriverName(j) || <span className="muted">–</span>}</span>
                      <span className="jt-status">
                        <StagePill j={j} />
                      </span>
                      <Icon name="chevron" size={16} />
                    </button>
                  ))}
                </div>
              ))}
            </>
          ) : (
            empty
          )}
        </section>
      ) : (
        <div className="card jobsplit">
          <section className="col list" aria-label={tr('Jobbliste')}>
            {tools}
            {list.length
              ? list.map(j => (
                  <button key={j.id} className={cx('row', j.status, j.request === 'venter' && 'req', j.id === sel && 'sel')} onClick={() => pick(j.id, true)}>
                    <span className="top">
                      <span>
                        {hast(j)}
                        {j.customer}
                      </span>
                      <StagePill j={j} />
                    </span>
                    <small>
                      {trd(j.service)} · {when(j)}
                      {j.status === 'aktiv' && driver(j.driver) ? ` · ${driver(j.driver)!.name}` : ''}
                    </small>
                    {notes(j)}
                  </button>
                ))
              : empty}
          </section>
          <section className="mapwrap" aria-label={tr('Kart')}>
            <JobMap jobs={list} selectedId={sel} onSelect={id => pick(id, false)} fitKey={tab} flyKey={fly} />
            <div className="legend" aria-hidden="true">
              {(Object.keys(STATUS_LABEL) as Status[]).map(k => (
                <span key={k}>
                  <Mark status={k} /> {tr(STATUS_LABEL[k])}
                </span>
              ))}
            </div>
          </section>
        </div>
      )}

      {s && <JobPanel j={s} onClose={() => setSel(null)} />}
      {creating && (
        <JobForm
          onClose={() => setCreating(false)}
          onSaved={j => {
            setCreating(false);
            setTab('alle');
            pick(j.id, true);
            savedToast(j);
          }}
        />
      )}
    </Page>
  );
}

/** Bekreftelse når en jobb er lagret fra skjemaet */
export function savedToast(j: Job) {
  toast(
    j.driver
      ? tr('{id} er lagret – {d}. Oppdraget er aktivt.', { id: j.no, d: `${driver(j.driver)?.name}${j.car ? ` / ${vehicleName(j.car)}` : ''}` })
      : tr('{id} er lagret som ny bestilling (ingen sjåfør ennå).', { id: j.no }),
  );
}

/** Jobben i et panel fra høyre (nederst på mobil). Brukes av Jobber og Kalender. Esc eller × lukker. */
export function JobPanel({ j, onClose }: { j: Job; onClose: () => void }) {
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.ov') && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <>
      <aside className="drawer" role="dialog" aria-label={tr('Jobbdetaljer')}>
        <Detail key={j.id} j={j} onClose={onClose} onEdit={() => setEdit(true)} onDelete={() => setDel(true)} />
      </aside>
      {edit && (
        <JobForm
          job={j}
          onClose={() => setEdit(false)}
          onSaved={x => {
            setEdit(false);
            savedToast(x);
          }}
        />
      )}
      {del && (
        <Confirm
          title={tr('Slette {id}?', { id: j.no })}
          text={tr('Jobben for {c} {d} slettes.', { c: j.customer, d: nice(j.date) })}
          ok="Slett jobb"
          danger
          onClose={() => setDel(false)}
          onOk={() => {
            deleteJob(j.id);
            onClose();
            toast(tr('{id} er slettet.', { id: j.no }));
          }}
        />
      )}
    </>
  );
}

function Detail({ j, onClose, onEdit, onDelete }: { j: Job; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const [busy, setBusy] = useState(false);
  const all = useJobs();
  const pending = j.request === 'venter';
  const done = j.status === 'ferdig';
  const started = j.status !== 'kommende' && !pending;
  const tank = all.filter(x => x.driver && x.driver === j.driver && inTank(x));
  const events = jobEvents(j).reverse();
  const sent = events.filter(e => e.cust).length;
  const dc = docCount(j);

  return (
    <>
      <div className="dethead">
        <div>
          <h2>{j.customer}</h2>
          <small>
            {trd(j.service)} · {j.no}
          </small>
        </div>
        <button className="x" onClick={onClose} aria-label={tr('Lukk')}>
          ×
        </button>
      </div>
      <div className="detchips">
        <StagePill j={j} />
        {j.urgent && !done && <span className="hast">{tr('HAST')}</span>}
      </div>

      <dl className="kv">
        <dt>{tr('Sted')}</dt>
        <dd>
          {j.address}
          {j.place ? `, ${j.place}` : ''}{' '}
          <a href={mapsUrl(j)} target="_blank" rel="noopener noreferrer">
            {tr('Kart')}
          </a>
        </dd>
        <dt>{tr('Når')}</dt>
        <dd>
          {nice(j.date)}
          {j.time ? ` ${tr('kl.')} ${j.time}` : ''}
        </dd>
        <dt>{tr('Kontakt')}</dt>
        <dd>
          {j.contact || '–'} {j.phone && <a href={`tel:${j.phone.replace(/\s/g, '')}`}>{j.phone}</a>}
        </dd>
        {j.note && (
          <>
            <dt>{tr('Beskjed')}</dt>
            <dd>{j.note}</dd>
          </>
        )}
      </dl>

      {pending ? <RequestBox j={j} /> : done ? null : <Assign j={j} />}

      {started && (
        <section className="detsec">
          <div className="sec-title">
            <h4>{tr('Fremdrift')}</h4>
            {!done && <small className="muted">{tr('Oppdateres av sjåføren – du kan også trykke selv')}</small>}
          </div>
          <StatusTiles j={j} by={OFFICE} tank={tank} />
        </section>
      )}

      {started && <DocList j={j} who="office" />}

      <div className="mores">
        <More title={tr('Logg og kundevarsler')} hint={sent ? tr('{n} varsler sendt', { n: sent }) : undefined}>
          <EventList events={events} mode="office" />
        </More>
        {done && (
          <More title={tr('Bil og sjåfør')} hint={jobDriverName(j)}>
            <dl className="kv">
              <dt>{tr('Bil')}</dt>
              <dd>{vehicleLong(j.car)}</dd>
              <dt>{tr('Sjåfør')}</dt>
              <dd>{jobDriverName(j) || '–'}</dd>
              {j.ref && (
                <>
                  <dt>{tr('Kundens ref.')}</dt>
                  <dd>{j.ref}</dd>
                </>
              )}
            </dl>
          </More>
        )}
      </div>

      {done && (
        <button
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await downloadPdf([j]);
            setBusy(false);
          }}
        >
          <Icon name="download" size={17} /> {busy ? tr('Lager PDF …') : dc.done < dc.total ? tr('Last ned rapport (mangler {n})', { n: dc.total - dc.done }) : tr('Last ned rapport')}
        </button>
      )}

      {!pending && (
        <div className="detfoot">
          {!done && (
            <button className="link" onClick={onEdit}>
              {tr('Rediger jobb')}
            </button>
          )}
          {j.status === 'aktiv' && (
            <button
              className="link"
              onClick={() => {
                closeJobs([j], OFFICE);
                toast(tr('{id} er markert som ferdig.', { id: j.no }) + told(j, 'ferdig'));
              }}
            >
              {tr('Marker som ferdig')}
            </button>
          )}
          {done && (
            <button className="link" onClick={() => reopenJob(j)}>
              {tr('Åpne igjen for retting')}
            </button>
          )}
          {!underway(j) && !done && (
            <button className="link warnlink" onClick={onDelete}>
              {tr('Slett')}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Velg sjåfør og bil. Sjåfør gjør oppdraget aktivt, og kunden får beskjed om at jobben er planlagt. */
function Assign({ j }: { j: Job }) {
  return (
    <div className="assign">
      <div className="field">
        <label htmlFor="d-drv">{tr('Sjåfør')}</label>
        <select
          id="d-drv"
          value={j.driver}
          onChange={e => {
            const d = driver(e.target.value);
            updateJob(j.id, { driver: e.target.value }, true);
            toast(d ? tr('{d} er satt på {id}. Oppdraget er aktivt.', { d: d.name, id: j.no }) + told(j, 'planlagt') : tr('Sjåføren er fjernet. {id} er en ny bestilling igjen.', { id: j.no }));
          }}
        >
          <option value="">{tr('Velg sjåfør')}</option>
          <DriverOptions exceptJob={j.id} />
        </select>
      </div>
      <div className="field">
        <label htmlFor="d-car">{tr('Bil')}</label>
        <select
          id="d-car"
          value={j.car}
          onChange={e => {
            updateJob(j.id, { car: e.target.value }, true);
            toast(e.target.value ? tr('{id}: {v} er valgt.', { id: j.no, v: vehicleLong(e.target.value) }) : tr('{id}: bilen er fjernet.', { id: j.no }));
          }}
        >
          <option value="">{tr('Velg bil')}</option>
          <VehicleOptions exceptJob={j.id} current={j.car} />
        </select>
      </div>
      {j.status === 'kommende' && <p className="note">{tr('Velg sjåfør for å sende jobben ut.')}</p>}
    </div>
  );
}

/** Bestilling fra kundeportalen: godta (velg bil og sjåfør) eller avvis. */
function RequestBox({ j }: { j: Job }) {
  const [dlg, setDlg] = useState<'accept' | 'decline' | null>(null);
  return (
    <div className="reqbox">
      <p>
        <b>{tr('Ny bestilling fra kunden')}</b>
        <br />
        <small className="muted">{tr('Kunden får beskjed med en gang du godtar eller avviser.')}</small>
      </p>
      <div className="btnrow">
        <button className="btn finish" onClick={() => setDlg('accept')}>
          {tr('Godta')}
        </button>
        <button className="btn alt danger" onClick={() => setDlg('decline')}>
          {tr('Avvis')}
        </button>
      </div>
      {dlg && <RequestDialog r={j} decline={dlg === 'decline'} onClose={() => setDlg(null)} onAccepted={() => setDlg(null)} />}
    </div>
  );
}
