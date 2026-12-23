import { useState, type FormEvent } from 'react';
import { AddressField, JobForm } from '../components/JobForm';
import { Icon } from '../components/Icon';
import { Confirm, Modal, More, Page, StagePill } from '../components/ui';
import { deleteClient, portalUsers, saveClient, useClients } from '../store';
import { searchAddress, type AddrHit } from '../lib/geo';
import { toast } from '../lib/toast';
import { cx, nice, relDay } from '../lib/utils';
import type { Client, Job } from '../types';
import { tr, trd } from '../i18n';

/*
 * Kunderegister (admin). Registrerte kunder kan få innlogging til kundeportalen og bestille selv.
 */

export function Clients({ jobs, openJob }: { jobs: Job[]; openJob: (id: string) => void }) {
  const clients = useClients();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>(clients[0]?.id ?? null);
  const [edit, setEdit] = useState<{ c?: Client } | null>(null);
  const [order, setOrder] = useState<Client | null>(null);
  const [del, setDel] = useState<Client | null>(null);

  const ql = q.trim().toLowerCase();
  const stats = (id: string) => {
    const js = jobs.filter(j => j.clientId === id);
    return {
      all: js,
      req: js.filter(j => j.request === 'venter').length,
    };
  };
  const list = clients
    .filter(c => !ql || [c.name, c.orgNr, c.contact, c.email, c.place].join(' ').toLowerCase().includes(ql))
    .sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  const c = clients.find(x => x.id === sel);

  return (
    <Page
      title={tr('Kunder')}
      sub={tr('Kunderegisteret. Velg en kunde for å se jobbene og legge inn nye.')}
      actions={
        <button className="btn" onClick={() => setEdit({})}>
          <Icon name="plus" size={18} /> {tr('Ny kunde')}
        </button>
      }
    >
    <div className="kunder">
      <section className="card klist">
        <div className="tools">
          <input className="sel-in" type="search" placeholder={tr('Søk …')} value={q} onChange={e => setQ(e.target.value)} aria-label={tr('Søk i kunder')} />
        </div>
        {list.map(k => {
          const s = stats(k.id);
          return (
            <button key={k.id} className={cx('row', k.id === sel && 'sel')} onClick={() => setSel(k.id)}>
              <span className="top">
                <span>{k.name}</span>
                {s.req > 0 && <span className="pill wait">{tr('{n} ny bestilling', { n: s.req })}</span>}
              </span>
              <small>{k.place || '–'}</small>
            </button>
          );
        })}
        {!list.length && <p className="empty">{tr('Ingen kunder passer med søket.')}</p>}
      </section>

      <section className="kdetail">
        {c ? (
          <ClientDetail c={c} jobs={stats(c.id).all} onEdit={() => setEdit({ c })} onOrder={() => setOrder(c)} openJob={openJob} />
        ) : (
          <p className="empty">{tr('Velg en kunde i listen.')}</p>
        )}
      </section>
    </div>

      {edit && (
        <ClientForm
          c={edit.c}
          onClose={() => setEdit(null)}
          onDelete={() => {
            setDel(edit.c!);
            setEdit(null);
          }}
          onSaved={k => {
            setEdit(null);
            setSel(k.id);
            toast(edit.c ? tr('{c} er oppdatert.', { c: k.name }) : tr('{c} er lagt til i kunderegisteret.', { c: k.name }));
          }}
        />
      )}
      {order && (
        <JobForm
          client={order}
          onClose={() => setOrder(null)}
          onSaved={j => {
            setOrder(null);
            toast(tr('{id} er opprettet for {c}.', { id: j.no, c: j.customer }));
          }}
        />
      )}
      {del && (
        <Confirm
          title={`Slette ${del.name}?`}
          text="Kunden fjernes fra registeret. Oppdrag og historikk beholdes, men kobles fra kunden."
          ok="Slett kunde"
          danger
          onClose={() => setDel(null)}
          onOk={() => {
            deleteClient(del.id);
            setSel(null);
            toast(tr('{c} er slettet fra registeret.', { c: del.name }));
          }}
        />
      )}
    </Page>
  );
}

function ClientDetail({ c, jobs, onEdit, onOrder, openJob }: { c: Client; jobs: Job[]; onEdit: () => void; onOrder: () => void; openJob: (id: string) => void }) {
  const users = portalUsers(c.id);
  const sorted = [...jobs].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="card kcard">
      <div className="spread">
        <h2>{c.name}</h2>
        <div className="btnrow">
          <button className="btn alt" onClick={onEdit}>
            {tr('Rediger')}
          </button>
          <button className="btn" onClick={onOrder}>
            <Icon name="plus" size={16} /> {tr('Ny jobb')}
          </button>
        </div>
      </div>
      <dl className="kv">
        <dt>{tr('Kontakt')}</dt>
        <dd>
          {c.contact || '–'} {c.phone && <a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a>}
        </dd>
        <dt>{tr('Adresse')}</dt>
        <dd>
          {c.address || '–'}
          {c.place ? `, ${c.place}` : ''}
        </dd>
      </dl>
      <More title={tr('Flere detaljer')}>
        <dl className="kv">
          <dt>{tr('E-post')}</dt>
          <dd>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : '–'}</dd>
          <dt>{tr('Org.nr')}</dt>
          <dd>{c.orgNr || '–'}</dd>
          {c.note && (
            <>
              <dt>{tr('Merknad')}</dt>
              <dd>{c.note}</dd>
            </>
          )}
          <dt>{tr('Kundeportal')}</dt>
          <dd>{users.length ? <span className="okline">{tr('✓ Innlogging:')} {users.join(', ')}</span> : <span className="muted">{tr('Ingen innlogging ennå')}</span>}</dd>
        </dl>
      </More>

      <h3>{tr('Jobber')}</h3>
      {sorted.length ? (
        <ul className="klist2">
          {sorted.map(j => {
            return (
              <li key={j.id}>
                <button className="row" onClick={() => openJob(j.id)}>
                  <span className="top">
                    <span>{trd(j.service)}</span>
                    <StagePill j={j} />
                  </span>
                  <small>
                    {j.address} · {j.status === 'ferdig' ? nice(j.date) : relDay(j.date)}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="note">{tr('Ingen jobber ennå.')}</p>
      )}
    </div>
  );
}

function ClientForm({ c, onClose, onSaved, onDelete }: { c?: Client; onClose: () => void; onSaved: (c: Client) => void; onDelete: () => void }) {
  const [v, setV] = useState<Omit<Client, 'id'>>(
    c ?? { name: '', orgNr: '', contact: '', phone: '', email: '', address: '', place: '', lat: null, lon: null, note: '' },
  );
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Omit<Client, 'id'>>(k: K, val: Omit<Client, 'id'>[K]) => setV(o => ({ ...o, [k]: val }));
  const pick = (h: AddrHit) => setV(o => ({ ...o, address: h.text, place: h.place, lat: h.lat, lon: h.lon }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let data = v;
    // adresse skrevet uten å velge fra listen: prøv å finne posisjon
    if (data.address && (data.lat == null || (c && c.address !== data.address && c.lat === data.lat))) {
      setSaving(true);
      try {
        const h = (await searchAddress(data.place ? `${data.address}, ${data.place}` : data.address))[0];
        if (h) data = { ...data, lat: h.lat, lon: h.lon, place: data.place || h.place };
      } catch {
        /* uten nett: lagres uten posisjon */
      }
      setSaving(false);
    }
    setSaving(true);
    onSaved(await saveClient(data, c?.id));
  };

  return (
    <Modal
      title={c ? tr('Rediger {id}', { id: c.name }) : tr('Ny kunde')}
      onClose={onClose}
      footer={
        <>
          {c && (
            <button type="button" className="link warnlink reopen" onClick={onDelete}>
              {tr('Slett kunde')}
            </button>
          )}
          <button type="button" className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button className="btn" type="submit" form="clientform" disabled={saving}>
            {saving ? tr('Finner adresse …') : c ? tr('Lagre') : tr('Legg til kunde')}
          </button>
        </>
      }
    >
      <form id="clientform" className="form" onSubmit={submit}>
        <div className="two">
          <div className="field">
            <label htmlFor="c-name">{tr('Firmanavn / navn')}</label>
            <input id="c-name" required value={v.name} onChange={e => set('name', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="c-org">{tr('Org.nr')}</label>
            <input id="c-org" inputMode="numeric" value={v.orgNr} onChange={e => set('orgNr', e.target.value)} />
          </div>
        </div>
        <div className="two">
          <div className="field">
            <label htmlFor="c-contact">{tr('Kontaktperson')}</label>
            <input id="c-contact" value={v.contact} onChange={e => set('contact', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="c-phone">{tr('Telefon')}</label>
            <input id="c-phone" inputMode="tel" value={v.phone} onChange={e => set('phone', e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor="c-email">{tr('E-post')}</label>
          <input id="c-email" type="email" value={v.email} onChange={e => set('email', e.target.value)} />
        </div>
        <AddressField value={v.address} onChange={val => setV(o => ({ ...o, address: val, lat: null, lon: null }))} onPick={pick} label={tr('Adresse')} />
        <div className="field">
          <label htmlFor="c-place">{tr('Sted')}</label>
          <input id="c-place" value={v.place} onChange={e => set('place', e.target.value)} />
          {v.lat != null && <small className="hint">{tr('📍 Adressen er funnet i adresseregisteret.')}</small>}
        </div>
        <div className="field">
          <label htmlFor="c-note">{tr('Merknad (internt)')}</label>
          <textarea id="c-note" rows={2} value={v.note} onChange={e => set('note', e.target.value)} placeholder={tr('F.eks. fakturakrav, faste avtaler')} />
        </div>
      </form>
    </Modal>
  );
}
