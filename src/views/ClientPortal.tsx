import { useState } from 'react';
import { config } from '../config';
import { JobForm } from '../components/JobForm';
import { JobMap } from '../components/JobMap';
import { StepTimeline } from '../components/Steps';
import { Confirm, Lightbox, Modal, More, Thumbs } from '../components/ui';
import { deleteJob, getClient, useClients } from '../store';
import { clientStatus, type Tone } from '../lib/clientStatus';
import { toast } from '../lib/toast';
import { cx, fmtAmount, nice, relDay } from '../lib/utils';
import type { Job } from '../types';
import { tr, trd } from '../i18n';

/*
 * Kundeportalen: kunden ser sine bestillinger og oppdrag, og kan bestille nye.
 * Bestillinger sendes til kontoret for godkjenning.
 */

const TABS: [string, string, (t: Tone) => boolean][] = [
  ['open', 'Pågående og planlagte', t => t !== 'done' && t !== 'no'],
  ['done', 'Utførte', t => t === 'done'],
  ['no', 'Avviste', t => t === 'no'],
];

export function ClientPortal({ jobs, clientId }: { jobs: Job[]; clientId: string }) {
  useClients();
  const client = getClient(clientId);
  const [tab, setTab] = useState('open');
  const [form, setForm] = useState<{ job?: Job } | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [withdraw, setWithdraw] = useState<Job | null>(null);

  if (!client) return <p className="empty">{tr('Brukeren er ikke koblet til en kunde i registeret.')}</p>;

  const mine = jobs.filter(j => j.clientId === clientId);
  const withStatus = mine.map(j => ({ j, s: clientStatus(j) }));
  const count = (f: (t: Tone) => boolean) => withStatus.filter(x => f(x.s.tone)).length;
  const filt = TABS.find(t => t[0] === tab)![2];
  const list = withStatus
    .filter(x => filt(x.s.tone))
    .sort((a, b) => (tab === 'open' ? a.j.date.localeCompare(b.j.date) : b.j.date.localeCompare(a.j.date)));
  const open = mine.find(j => j.id === view);

  return (
    <div className="portal">
      <section className="portalhead">
        <div>
          <h2>{client.name}</h2>
          <span className="muted">{tr('Her ser du bestillingene dine og hvor langt de har kommet.')}</span>
        </div>
        <button className="btn big newbtn" onClick={() => setForm({})}>
          {tr('+ Ny bestilling')}
        </button>
      </section>

      <section className="card">
        <div className="ptabs" role="tablist">
          {TABS.filter(([k, , f]) => k !== 'no' || count(f) > 0).map(([k, l, f]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>
              {tr(l)} <span>{count(f)}</span>
            </button>
          ))}
        </div>
        {list.length ? (
          <ul className="orders">
            {list.map(({ j, s }) => (
              <li key={j.id}>
                <button className="order" onClick={() => setView(j.id)}>
                  <span className={cx('tonebar', s.tone)} />
                  <div className="otext">
                    <b>{trd(j.service)}</b>
                    <small>
                      {j.address}
                      {j.place ? `, ${j.place}` : ''}
                    </small>
                    <small className="muted">
                      {relDay(j.date)} {j.time ? `${tr('kl.')} ${j.time}` : ''}
                    </small>
                    {s.tone === 'run' && <small className="liveline">{s.detail}</small>}
                  </div>
                  <div className="ostat">
                    <span className={cx('tpill', s.tone)}>{s.label}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{tab === 'open' ? tr('Ingen åpne bestillinger. Trykk «Ny bestilling» for å bestille.') : tr('Ingenting her ennå.')}</p>
        )}
      </section>

      {(config.company.phone || config.company.email) && (
        <p className="note portalfoot">
          {tr('Spørsmål? Ring {c} på {p} eller send e-post til {e}.', { c: config.company.name, p: config.company.phone, e: config.company.email })}
        </p>
      )}

      {form && (
        <JobForm
          mode="client"
          client={client}
          job={form.job}
          onClose={() => setForm(null)}
          onSaved={j => {
            setForm(null);
            setTab('open');
            toast(form.job ? tr('Bestillingen er oppdatert.') : tr('Takk! Bestilling {id} er sendt til {c}.', { id: j.no, c: config.company.name }));
          }}
        />
      )}
      {open && (
        <OrderView
          j={open}
          onClose={() => setView(null)}
          onEdit={() => {
            setView(null);
            setForm({ job: open });
          }}
          onWithdraw={() => setWithdraw(open)}
          onReorder={() => {
            setView(null);
            setForm({});
          }}
        />
      )}
      {withdraw && (
        <Confirm
          title={tr('Trekke tilbake bestillingen?')}
          text={`${withdraw.service} ${nice(withdraw.date)} slettes.`}
          ok="Trekk tilbake"
          danger
          onClose={() => setWithdraw(null)}
          onOk={() => {
            deleteJob(withdraw.id);
            setView(null);
            toast(tr('Bestillingen er trukket tilbake.'));
          }}
        />
      )}
    </div>
  );
}

function OrderView({ j, onClose, onEdit, onWithdraw, onReorder }: { j: Job; onClose: () => void; onEdit: () => void; onWithdraw: () => void; onReorder: () => void }) {
  const s = clientStatus(j);
  const [zoom, setZoom] = useState<string | null>(null);
  const pending = j.request === 'venter';
  return (
    <Modal
      title={trd(j.service)}
      onClose={onClose}
      footer={
        <>
          {pending && (
            <>
              <button className="btn alt danger" onClick={onWithdraw}>
                {tr('Trekk tilbake')}
              </button>
              <button className="btn alt" onClick={onEdit}>
                {tr('Endre bestilling')}
              </button>
            </>
          )}
          {j.request === 'avvist' && (
            <button className="btn alt" onClick={onReorder}>
              {tr('Bestill på nytt')}
            </button>
          )}
          <button className="btn" onClick={onClose}>
            {tr('Lukk')}
          </button>
        </>
      }
    >
      <div className={cx('statusbanner', s.tone)}>
        <b>{s.label}</b>
        <span>{s.detail}</span>
      </div>
      <dl className="kv">
          <dt>{tr('Sted')}</dt>
          <dd>
            {j.address}
            {j.place ? `, ${j.place}` : ''}
          </dd>
          <dt>{j.status === 'ferdig' ? tr('Utført') : tr('Dato')}</dt>
          <dd>
            {nice(j.date)}
            {j.time ? ` ${tr('kl.')} ${j.time}` : ''}
          </dd>
          {j.note && (
            <>
              <dt>{tr('Beskrivelse')}</dt>
              <dd>{j.note}</dd>
            </>
          )}
      </dl>
      <div className="mores">
        <More title={tr('Flere detaljer')}>
          <dl className="kv">
            <dt>{tr('Referanse')}</dt>
            <dd>{j.ref || '–'}</dd>
            <dt>{tr('Kontakt')}</dt>
            <dd>
              {j.contact} {j.phone}
            </dd>
            <dt>{tr('Jobbnr.')}</dt>
            <dd>{j.no}</dd>
            {j.status === 'ferdig' && (
              <>
                <dt>{tr('Masse')}</dt>
                <dd>
                  {trd(j.massType) || '–'} · {fmtAmount(j)}
                </dd>
                <dt>{tr('Levert til')}</dt>
                <dd>{trd(j.disposal) || '–'}</dd>
                <dt>{tr('Kjøreseddel')}</dt>
                <dd>{j.ticketNo || '–'}</dd>
              </>
            )}
          </dl>
        </More>
        <More title={tr('Vis i kart')}>
          <div className="locmap portalmap">
            <JobMap jobs={[j]} selectedId={j.id} onSelect={() => undefined} fitKey={`p${j.id}`} maxFitZoom={15} compact />
          </div>
        </More>
        {(Object.keys(j.steps).length > 0 || j.status === 'ferdig') && (
          <More title={tr('Fremdrift')}>
            <StepTimeline j={j} />
          </More>
        )}
        {j.status === 'ferdig' && j.ticketPhotos.length + j.jobPhotos.length > 0 && (
          <More title={tr('Kjøreseddel og bilder')} hint={String(j.ticketPhotos.length + j.jobPhotos.length)}>
            <Thumbs job={j} refs={[...j.ticketPhotos, ...j.jobPhotos]} onOpen={setZoom} />
          </More>
        )}
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </Modal>
  );
}
