import { useMemo, useState } from 'react';
import { Lightbox, Modal, More, Thumbs } from '../components/ui';
import { EventList } from '../components/Tracker';
import { docMissing } from '../lib/docs';
import { jobEvents } from '../lib/events';
import { reopenJob } from '../lib/work';
import { toast } from '../lib/toast';
import { tourDone } from '../lib/tour';
import { cx, fmtAmount, hours, jobDriverName, nice, num, vehicle } from '../lib/utils';
import { totalHours } from '../lib/steps';
import type { Job } from '../types';
import { tr, trd } from '../i18n';

/*
 * Rapporter: PDF-oppsummering av utførte jobber, som kunden kan legge ved sin egen faktura.
 * Huk av én eller flere jobber for samme kunde og last ned PDF.
 */

export async function downloadPdf(list: Job[]) {
  try {
    const { buildReportPdf } = await import('../lib/pdf');
    const { doc, filename } = await buildReportPdf(list);
    doc.save(filename);
    tourDone('rapport');
    toast(tr('PDF-en er lastet ned.'));
  } catch (e) {
    console.error(e);
    toast(tr('PDF-en kunne ikke lages. Prøv igjen.'));
  }
}

export function Archive({ jobs }: { jobs: Job[] }) {
  const done = useMemo(() => jobs.filter(j => j.status === 'ferdig'), [jobs]);
  const customers = useMemo(() => [...new Set(done.map(j => j.customer))].sort((a, b) => a.localeCompare(b, 'nb')), [done]);

  const [cust, setCust] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [view, setView] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const list = done
    .filter(j => (!cust || j.customer === cust) && (!from || j.date >= from) && (!to || j.date <= to))
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));

  const sel = done.filter(j => picked.has(j.id)).sort((a, b) => a.date.localeCompare(b.date));
  const many = new Set(sel.map(j => j.customer)).size > 1;
  const allOn = list.length > 0 && list.every(j => picked.has(j.id));
  const toggle = (id: string, on: boolean) =>
    setPicked(p => {
      const n = new Set(p);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });
  const openJob = done.find(j => j.id === view);

  const makePdf = async () => {
    setBusy(true);
    await downloadPdf(sel);
    setBusy(false);
  };

  return (
    <div className="arkiv">
      <div className="pagehead">
        <div>
          <h2>{tr('Rapporter')}</h2>
          <p className="muted">{tr('Huk av utførte jobber og last ned en PDF til kunden.')}</p>
        </div>
      </div>
      <section className="card">
        <div className="afil">
          <select
            className="sel-in"
            aria-label={tr('Kunde')}
            value={cust}
            onChange={e => {
              setCust(e.target.value);
              setPicked(new Set());
            }}
          >
            <option value="">{tr('Alle kunder')}</option>
            {customers.map(c => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <details className="morefilters">
            <summary>
              {tr('Velg periode')}
              {from || to ? ' •' : ''}
            </summary>
            <div className="two keep">
              <input className="sel-in" type="date" aria-label={tr('Fra dato')} value={from} onChange={e => setFrom(e.target.value)} />
              <input className="sel-in" type="date" aria-label={tr('Til dato')} value={to} onChange={e => setTo(e.target.value)} />
            </div>
          </details>
        </div>
        <div className="tw">
          {list.length ? (
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label={tr('Velg alle i listen')}
                      checked={allOn}
                      onChange={e =>
                        setPicked(p => {
                          const n = new Set(p);
                          list.forEach(j => (e.target.checked ? n.add(j.id) : n.delete(j.id)));
                          return n;
                        })
                      }
                    />
                  </th>
                  <th>{tr('Dato')}</th>
                  <th>{tr('Kunde')}</th>
                  <th>{tr('Oppdrag')}</th>
                  <th>{tr('Dokumentasjon')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map(j => (
                  <tr key={j.id} className={cx(picked.has(j.id) && 'on')} onClick={e => (e.target as HTMLElement).closest('input, button') || toggle(j.id, !picked.has(j.id))}>
                    <td>
                      <input type="checkbox" aria-label={tr('Velg {id}', { id: j.no })} checked={picked.has(j.id)} onChange={e => toggle(j.id, e.target.checked)} />
                    </td>
                    <td className="nw">{nice(j.date)}</td>
                    <td>{j.customer}</td>
                    <td>{trd(j.service)}</td>
                    <td>{docMissing(j).length ? <span className="chip warn">{tr('Mangler {n}', { n: docMissing(j).length })}</span> : <span className="chip ferdig">{tr('Komplett')}</span>}</td>
                    <td className="n">
                      <button className="link" onClick={() => setView(j.id)}>
                        {tr('Vis')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty">{tr('Ingen utførte jobber her ennå.')}</p>
          )}
        </div>
      </section>

      {sel.length > 0 && (
        <div className="pdfbar">
          <span>
            <b>{tr('{n} valgt', { n: sel.length })}</b>
            {many ? <small className="alert"> · {tr('Velg jobber for én kunde om gangen.')}</small> : <small className="muted"> · {sel[0].customer}</small>}
          </span>
          <span className="btnrow">
            <button className="btn alt" onClick={() => setPicked(new Set())}>
              {tr('Fjern valg')}
            </button>
            <button className="btn" onClick={() => void makePdf()} disabled={many || busy}>
              {busy ? tr('Lager PDF …') : tr('Last ned PDF')}
            </button>
          </span>
        </div>
      )}

      {openJob && (
        <JobView
          j={openJob}
          onClose={() => setView(null)}
          onPdf={() => void downloadPdf([openJob])}
          onReopen={() => {
            reopenJob(openJob);
            toggle(openJob.id, false);
            setView(null);
          }}
        />
      )}
    </div>
  );
}

function JobView({ j, onClose, onPdf, onReopen }: { j: Job; onClose: () => void; onPdf: () => void; onReopen: () => void }) {
  const [zoom, setZoom] = useState<string | null>(null);
  const v = vehicle(j.car);
  const photos = [...j.ticketPhotos, ...j.jobPhotos];
  const rows: [string, string][] = [
    [tr('Kunde'), j.customer],
    [tr('Adresse'), `${j.address}${j.place ? `, ${j.place}` : ''}`],
    [tr('Dato'), nice(j.date)],
    [tr('Masse'), j.massType ? `${trd(j.massType)} · ${fmtAmount(j)}` : '–'],
    [tr('Arbeidstid'), j.start && j.end ? `${j.start} – ${j.end} (${num(hours(j))} t)` : '–'],
  ];
  const more: [string, string][] = [
    [tr('Kundens ref.'), j.ref || '–'],
    [tr('Total tid'), totalHours(j) ? `${j.steps.kjoring?.time} – ${j.steps.ferdig?.time ?? '…'} (${num(totalHours(j))} ${tr('t, inkl. kjøring')})` : '–'],
    [tr('Bil / sjåfør'), `${v ? v.name : '–'} / ${jobDriverName(j) || '–'}`],
    [tr('Deponi / mottak'), trd(j.disposal) || '–'],
    [tr('Kjøreseddel'), j.ticketNo || '–'],
  ];
  if (j.decl) more.push([tr('Deklarasjonsnr.'), j.decl]);
  if (j.comment) more.push([tr('Kommentar'), j.comment]);
  const kv = (r: [string, string][]) => (
    <dl className="kv wide">
      {r.map(([k, val]) => (
        <div className="kvrow" key={k}>
          <dt>{k}</dt>
          <dd>{val}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <Modal
      title={`${trd(j.service)} · ${j.no}`}
      onClose={onClose}
      footer={
        <>
          <button className="link reopen" onClick={onReopen}>
            {tr('Gjenåpne for retting')}
          </button>
          <button className="btn" onClick={onPdf}>
            {tr('Last ned PDF')}
          </button>
        </>
      }
    >
      {docMissing(j).length > 0 && (
        <p className="alert small">
          {tr('Mangler')}: {docMissing(j).map(d => d.label.toLowerCase()).join(', ')}. {tr('Åpne jobben under Jobber for å fylle ut.')}
        </p>
      )}
      {kv(rows)}
      <div className="mores">
        <More title={tr('Flere detaljer')}>{kv(more)}</More>
        <More title={tr('Logg og kundevarsler')}>
          <EventList events={jobEvents(j).reverse()} mode="office" />
        </More>
        {photos.length > 0 && (
          <More title={tr('Kjøreseddel og bilder')} hint={String(photos.length)}>
            <Thumbs job={j} refs={photos} onOpen={setZoom} />
          </More>
        )}
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </Modal>
  );
}
