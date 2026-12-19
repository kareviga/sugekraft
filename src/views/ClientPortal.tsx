import { useEffect, useState } from 'react';
import { config } from '../config';
import { Icon } from '../components/Icon';
import { JobForm } from '../components/JobForm';
import { JobMap } from '../components/JobMap';
import { EventList, Tracker } from '../components/Tracker';
import { Confirm, Lightbox, Modal, More, Thumbs } from '../components/ui';
import { deleteJob, getClient, useClients } from '../store';
import { clientStatus, type Tone } from '../lib/clientStatus';
import { channelLabel, customerFeed, lastSeen, markSeen } from '../lib/events';
import { isLive } from '../lib/mode';
import { toast } from '../lib/toast';
import { tourDone, useTour } from '../lib/tour';
import { cx, dayOffset, fmtAmount, nice, relDay } from '../lib/utils';
import { downloadPdf } from './Archive';
import type { Job } from '../types';
import { tr, trd } from '../i18n';

/*
 * Kundeportalen: kunden bestiller, følger jobben som en pakkesporing og får varsler automatisk
 * (godkjent, planlagt, på vei, utført, rapport klar). Ferdige rapporter lastes ned her.
 */

const TABS: [string, string, (t: Tone) => boolean][] = [
  ['open', 'Pågående og planlagte', t => t !== 'done' && t !== 'no'],
  ['done', 'Utførte', t => t === 'done'],
  ['no', 'Avviste', t => t === 'no'],
];

export function ClientPortal({ jobs, clientId }: { jobs: Job[]; clientId: string }) {
  useClients();
  const tour = useTour();
  const client = getClient(clientId);
  const [tab, setTab] = useState('open');
  const [form, setForm] = useState<{ job?: Job } | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [withdraw, setWithdraw] = useState<Job | null>(null);
  // nye varsler markeres til neste gang siden åpnes
  const [seen] = useState(() => lastSeen(clientId) || `${dayOffset(0)} 00:00`);
  const mine = jobs.filter(j => j.clientId === clientId);
  const feed = customerFeed(mine);
  const newest = feed[0]?.at;

  useEffect(() => tourDone('kunde'), []);
  useEffect(() => {
    if (newest) markSeen(clientId, newest);
  }, [clientId, newest]);

  if (!client) return <p className="empty">{tr('Brukeren er ikke koblet til en kunde i registeret.')}</p>;

  const today = dayOffset(0);
  const withStatus = mine.map(j => ({ j, s: clientStatus(j) }));
  const count = (f: (t: Tone) => boolean) => withStatus.filter(x => f(x.s.tone)).length;
  const filt = TABS.find(t => t[0] === tab)![2];
  const list = withStatus.filter(x => filt(x.s.tone)).sort((a, b) => (tab === 'open' ? a.j.date.localeCompare(b.j.date) : b.j.date.localeCompare(a.j.date)));
  const todayJobs = mine.filter(j => j.status === 'aktiv' && j.date === today).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const unread = feed.filter(e => e.at > seen).length;
  const open = mine.find(j => j.id === view);

  return (
    <div className="portal">
      {!isLive() && !tour.hidden && tour.done.length < 5 && (
        <p className="guidebar">
          <Icon name="spark" size={16} /> {tr('Dette er kundens side. Varslene under kom automatisk da bedriften og sjåføren gjorde jobben. Bytt tilbake til «Bedrift» i menyen for å fortsette.')}
        </p>
      )}
      <section className="portalhead">
        <div>
          <span className="eyebrow">{tr('Kundeportal')}</span>
          <h2>{client.name}</h2>
          <span className="muted">{tr('Bestill, følg jobben og last ned rapporter.')}</span>
        </div>
        <button className="btn big newbtn" onClick={() => setForm({})}>
          <Icon name="plus" size={18} /> {tr('Ny bestilling')}
        </button>
      </section>

      {todayJobs.map(j => {
        const s = clientStatus(j);
        return (
          <section key={j.id} className="card nowcard">
            <button className="nc-head" onClick={() => setView(j.id)}>
              <span>
                <span className="eyebrow">{tr('I dag')}</span>
                <b>{trd(j.service)}</b>
                <small className="muted">
                  {j.address}
                  {j.time ? ` · ${tr('kl.')} ${j.time}` : ''}
                </small>
              </span>
              <span className={cx('tpill', s.tone)}>{s.label}</span>
            </button>
            <Tracker j={j} />
            <p className={cx('nc-line', s.tone)}>{s.detail}</p>
          </section>
        );
      })}

      <div className="portal-grid">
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
                        {relDay(j.date)} {j.time && j.status !== 'ferdig' ? `${tr('kl.')} ${j.time}` : ''}
                      </small>
                      {s.tone === 'run' && <small className="liveline">{s.detail}</small>}
                    </div>
                    <div className="ostat">
                      <span className={cx('tpill', s.tone)}>{s.label}</span>
                      {j.status === 'ferdig' && (
                        <small className="pdfhint">
                          <Icon name="file" size={13} /> {tr('Rapport')}
                        </small>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">{tab === 'open' ? tr('Ingen åpne bestillinger. Trykk «Ny bestilling» for å bestille.') : tr('Ingenting her ennå.')}</p>
          )}
        </section>

        <aside className="card pfeed">
          <div className="cardhead">
            <h3>
              <Icon name="bell" size={18} /> {tr('Varsler')}
            </h3>
            {unread > 0 && <span className="count">{tr('{n} nye', { n: unread })}</span>}
          </div>
          <div className="feedwrap">
            <EventList events={feed.slice(0, 12)} mode="customer" showJob onOpen={setView} unreadAfter={seen} />
            <p className="note">{tr('Du får de samme varslene på {c}.', { c: channelLabel().toLowerCase() })}</p>
          </div>
        </aside>
      </div>

      {(config.company.phone || config.company.email) && (
        <p className="note portalfoot">{tr('Spørsmål? Ring {c} på {p} eller send e-post til {e}.', { c: config.company.name, p: config.company.phone, e: config.company.email })}</p>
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
          text={`${trd(withdraw.service)} ${nice(withdraw.date)}`}
          ok={tr('Trekk tilbake')}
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
  const [busy, setBusy] = useState(false);
  const pending = j.request === 'venter';
  const done = j.status === 'ferdig';
  const photos = [...j.ticketPhotos, ...j.jobPhotos];
  const feed = customerFeed([j]);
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
          {done ? (
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await downloadPdf([j]);
                setBusy(false);
              }}
            >
              <Icon name="download" size={17} /> {busy ? tr('Lager PDF …') : tr('Last ned rapport')}
            </button>
          ) : (
            <button className="btn" onClick={onClose}>
              {tr('Lukk')}
            </button>
          )}
        </>
      }
    >
      {j.request !== 'avvist' && <Tracker j={j} />}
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
        <dt>{done ? tr('Utført') : tr('Dato')}</dt>
        <dd>
          {nice(j.date)}
          {j.time && !done ? ` ${tr('kl.')} ${j.time}` : ''}
        </dd>
        {j.note && (
          <>
            <dt>{tr('Beskrivelse')}</dt>
            <dd>{j.note}</dd>
          </>
        )}
        {done && (
          <>
            <dt>{tr('Masse')}</dt>
            <dd>
              {trd(j.massType) || '–'}
              {j.amount ? ` · ${fmtAmount(j)}` : ''}
            </dd>
            {j.disposal && (
              <>
                <dt>{tr('Levert til')}</dt>
                <dd>
                  {trd(j.disposal)}
                  {j.ticketNo ? ` · ${tr('kjøreseddel')} ${j.ticketNo}` : ''}
                </dd>
              </>
            )}
          </>
        )}
      </dl>
      <div className="mores">
        {feed.length > 0 && (
          <More title={tr('Varsler')} hint={String(feed.length)}>
            <EventList events={feed} mode="customer" />
          </More>
        )}
        {done && photos.length > 0 && (
          <More title={tr('Kjøreseddel og bilder')} hint={String(photos.length)}>
            <Thumbs job={j} refs={photos} onOpen={setZoom} />
          </More>
        )}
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
          </dl>
        </More>
        <More title={tr('Vis i kart')}>
          <div className="locmap portalmap">
            <JobMap jobs={[j]} selectedId={j.id} onSelect={() => undefined} fitKey={`p${j.id}`} maxFitZoom={15} compact />
          </div>
        </More>
      </div>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </Modal>
  );
}
