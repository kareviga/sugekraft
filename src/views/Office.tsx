import { useMemo, useState } from 'react';
import { JobMap } from '../components/JobMap';
import { JobForm } from '../components/JobForm';
import { Confirm, Lightbox, Mark, More, StagePill, Thumbs } from '../components/ui';
import { deleteJob, updateJob } from '../store';
import { DriverOptions, VehicleOptions } from '../components/VehicleOptions';
import { progress, underway } from '../lib/steps';
import { StepTimeline } from '../components/Steps';
import { RequestDialog } from '../components/Requests';
import { downloadPdf } from './Archive';
import { toast } from '../lib/toast';
import { cx, dayOffset, daysBetween, driver, fmtAmount, jobDriverName, mapsUrl, nice, relDay, vehicleLong, vehicleName } from '../lib/utils';
import { STATUS_LABEL, type Job, type Status } from '../types';
import { tr, trd } from '../i18n';

const ORDER: Record<Status, number> = { kommende: 0, aktiv: 1, ferdig: 2 };
/** Ferdige jobber vises i listen så lenge – eldre finnes under Rapporter */
const DONE_DAYS = 30;
type Tab = 'alle' | Status;

export function Office({
  jobs: baseJobs,
  requests,
  sel,
  setSel,
}: {
  jobs: Job[];
  requests: Job[];
  sel: string | null;
  setSel: (id: string | null) => void;
}) {
  // bestillinger fra kundeportalen vises som «Ny bestilling» sammen med jobbene
  const jobs = useMemo(() => [...baseJobs, ...requests], [baseJobs, requests]);
  const [tab, setTab] = useState<Tab>('alle');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<{ job?: Job } | null>(null);
  const [fly, setFly] = useState(0);
  const [confirmDel, setConfirmDel] = useState<Job | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);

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
    ['kommende', STATUS_LABEL.kommende, count('kommende')],
    ['aktiv', STATUS_LABEL.aktiv, count('aktiv')],
    ['ferdig', STATUS_LABEL.ferdig, count('ferdig')],
  ];

  return (
    <div className={cx('kontor', s && 'has-det')}>
      <section className="col list" aria-label={tr('Jobbliste')}>
        <div className="tools">
          <button className="btn" onClick={() => setForm({})}>
            {tr('+ Ny jobb')}
          </button>
          <div className="seg" role="tablist" aria-label={tr('Vis jobber')}>
            {tabs.map(([k, l, n]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
                {tr(l)} <span>{n}</span>
              </button>
            ))}
          </div>
          {jobs.length > 8 && (
            <input className="sel-in" type="search" placeholder={tr('Søk …')} value={q} onChange={e => setQ(e.target.value)} aria-label={tr('Søk i jobber')} />
          )}
        </div>
        {list.length ? (
          list.map(j => (
            <button key={j.id} className={cx('row', j.status, j.request === 'venter' && 'req', j.id === sel && 'sel')} onClick={() => pick(j.id, true)}>
              <span className="top">
                <span>
                  {j.urgent && j.status !== 'ferdig' && <span className="hast">{tr('HAST')}</span>}
                  {j.customer}
                </span>
                <StagePill j={j} />
              </span>
              <small>
                {trd(j.service)} · {relDay(j.date)}
                {j.time && j.status !== 'ferdig' && !underway(j) ? ` ${tr('kl.')} ${j.time}` : ''}
              </small>
              {j.request === 'venter' && <small className="reqline">{tr('Fra kunden – trykk for å godta')}</small>}
              {j.status === 'aktiv' && <small className="drvline">{driver(j.driver)?.name}</small>}
            </button>
          ))
        ) : (
          <p className="empty">{tab === 'ferdig' ? tr('Ingen ferdige jobber siste 30 dager. Eldre jobber finner du under Rapporter.') : tr('Ingen jobber her.')}</p>
        )}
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

      {s && (
        <aside className="col det" aria-label={tr('Jobbdetaljer')}>
          <Detail j={s} onClose={() => setSel(null)} onEdit={() => setForm({ job: s })} onDelete={() => setConfirmDel(s)} onZoom={setZoom} />
        </aside>
      )}

      {form && (
        <JobForm
          job={form.job}
          onClose={() => setForm(null)}
          onSaved={j => {
            setForm(null);
            setTab('alle');
            pick(j.id, true);
            toast(j.driver ? tr('{id} er lagret – {d}. Oppdraget er aktivt.', { id: j.no, d: `${driver(j.driver)?.name}${j.car ? ` / ${vehicleName(j.car)}` : ''}` }) : tr('{id} er lagret som ny bestilling (ingen sjåfør ennå).', { id: j.no }));
          }}
        />
      )}
      {confirmDel && (
        <Confirm
          title={tr('Slette {id}?', { id: confirmDel.no })}
          text={tr('Jobben for {c} {d} slettes.', { c: confirmDel.customer, d: nice(confirmDel.date) })}
          ok="Slett jobb"
          danger
          onClose={() => setConfirmDel(null)}
          onOk={() => {
            deleteJob(confirmDel.id);
            setSel(null);
            toast(tr('{id} er slettet.', { id: confirmDel.no }));
          }}
        />
      )}
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

function Detail({ j, onClose, onEdit, onDelete, onZoom }: { j: Job; onClose: () => void; onEdit: () => void; onDelete: () => void; onZoom: (src: string) => void }) {
  const [busy, setBusy] = useState(false);
  const photos = [...j.ticketPhotos, ...j.jobPhotos];
  const pending = j.request === 'venter';
  const done = j.status === 'ferdig';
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
      <div>
        <StagePill j={j} />
        {j.urgent && !done && <span className="hast" style={{ marginLeft: 6 }}>{tr('HAST')}</span>}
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
      </dl>

      {pending ? <RequestBox j={j} /> : done ? null : <Assign j={j} />}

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
          {busy ? tr('Lager PDF …') : tr('Last ned PDF-rapport')}
        </button>
      )}

      <div className="mores">
        {(underway(j) || done) && (
          <More title={tr('Fremdrift')} hint={done ? tr('Ferdig') : progress(j)}>
            <StepTimeline j={j} />
          </More>
        )}
        <More title={tr('Kontakt og detaljer')} hint={j.contact}>
          <dl className="kv">
            <dt>{tr('Kontakt')}</dt>
            <dd>
              {j.contact || '–'} {j.phone && <a href={`tel:${j.phone.replace(/\s/g, '')}`}>{j.phone}</a>}
            </dd>
            {j.ref && (
              <>
                <dt>{tr('Kundens ref.')}</dt>
                <dd>{j.ref}</dd>
              </>
            )}
            {j.note && (
              <>
                <dt>{tr('Beskjed')}</dt>
                <dd>{j.note}</dd>
              </>
            )}
            {done && (
              <>
                <dt>{tr('Bil')}</dt>
                <dd>{vehicleLong(j.car)}</dd>
                <dt>{tr('Sjåfør')}</dt>
                <dd>{jobDriverName(j) || '–'}</dd>
              </>
            )}
            {j.status !== 'kommende' && j.massType && (
              <>
                <dt>{tr('Masse')}</dt>
                <dd>
                  {trd(j.massType)} · {fmtAmount(j)}
                  {j.disposal ? ` → ${trd(j.disposal)}` : ''}
                </dd>
              </>
            )}
          </dl>
        </More>
        {photos.length > 0 && (
          <More title={tr('Bilder')} hint={String(photos.length)}>
            <Thumbs job={j} refs={photos} onOpen={onZoom} />
          </More>
        )}
      </div>

      {!pending && !done && (
        <div className="detfoot">
          <button className="link" onClick={onEdit}>
            {tr('Rediger jobb')}
          </button>
          {!underway(j) && (
            <button className="link warnlink" onClick={onDelete}>
              {tr('Slett')}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Velg bil og sjåfør for et oppdrag – hver for seg. Sjåfør gjør oppdraget aktivt. */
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
            toast(d ? tr('{d} er satt på {id}. Oppdraget er aktivt.', { d: d.name, id: j.no }) : tr('Sjåføren er fjernet. {id} er en ny bestilling igjen.', { id: j.no }));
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
      {!j.car && j.driver && <p className="alert small">{tr('Velg bil før sjåføren kjører ut.')}</p>}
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
        {j.note && (
          <>
            <br />
            <small className="muted">«{j.note}»</small>
          </>
        )}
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
