import { useState, type FormEvent } from 'react';
import { config, type DocKey, type NotifyKey, type Vehicle } from '../config';
import { Icon } from '../components/Icon';
import { Avatar, Confirm, Modal } from '../components/ui';
import { removeVehicle, saveSettings, saveVehicle, useSettings, useVehicles } from '../store';
import { CHANNEL_LABEL } from '../lib/events';
import { vehicleStatus, VSTATE_LABEL } from '../lib/fleet';
import { isLive } from '../lib/mode';
import { toast } from '../lib/toast';
import { cx } from '../lib/utils';
import type { Job } from '../types';
import { tr, trd } from '../i18n';

/*
 * Bedrift: Oppsett. Firmaet bestemmer selv:
 *  - hvilke hendelser kunden får beskjed om, og hvordan
 *  - hva som må være med for at en jobb er ferdig dokumentert
 *  - bilene i bilparken
 */

const NOTIFY: [NotifyKey, string, string][] = [
  ['godkjent', 'Bestillingen er godkjent', '«Bestillingen er godkjent: Tømming sandfang i morgen.»'],
  ['planlagt', 'Jobben er planlagt', '«Jobben er planlagt fredag kl. 08:00. Sjåfør: Kari Bøe.»'],
  ['kjoring', 'Sjåføren er på vei', '«Kari er på vei til Lysaker torg 5.»'],
  ['ankommet', 'Sjåføren er fremme', '«Kari er fremme og har startet jobben.»'],
  ['fullfort', 'Jobben er utført', '«Jobben på Lysaker torg 5 er utført.»'],
  ['ferdig', 'Rapporten er klar', '«Rapporten for Tømming oljeutskiller er klar.»'],
];

const REQUIRE: [DocKey, string, string][] = [
  ['tider', 'Tid på stedet', 'Når sjåføren kom og ble ferdig (gir arbeidstiden i rapporten).'],
  ['masse', 'Masse og mengde', 'Hva som ble hentet, og hvor mye.'],
  ['bilder', 'Bilder av jobben', 'Minst ett bilde fra stedet.'],
  ['mottak', 'Mottak', 'Hvor massene ble levert.'],
  ['kjoreseddel', 'Kjøreseddel', 'Nummer eller bilde av seddelen fra mottaket.'],
  ['deklarasjon', 'Deklarasjonsnummer', 'Bare for farlig avfall (Avfallsdeklarering.no).'],
];

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={cx('switch', on && 'on')} onClick={() => onChange(!on)} />;
}

export function Settings({ jobs }: { jobs: Job[] }) {
  const st = useSettings();
  const all = useVehicles();
  const vehicles = all.filter(v => v.active !== false);
  const [form, setForm] = useState<{ v?: Vehicle } | null>(null);
  const [remove, setRemove] = useState<Vehicle | null>(null);
  const saved = () => toast(tr('Lagret.'));

  return (
    <div className="page settings">
      <div className="pagehead">
        <div>
          <h2>{tr('Oppsett')}</h2>
          <p className="muted">{tr('Tilpass appen til måten dere jobber på. Endringene gjelder med en gang.')}</p>
        </div>
      </div>

      <div className="set-grid">
        <section className="card set-card">
          <div className="cardhead">
            <span className="set-ic">
              <Icon name="bell" size={18} />
            </span>
            <div>
              <h3>{tr('Varsler til kunden')}</h3>
              <small className="muted">{tr('Kunden får beskjed automatisk når dette skjer – uten at noen trenger å ringe.')}</small>
            </div>
          </div>
          <ul className="set-list">
            {NOTIFY.map(([k, label, ex]) => (
              <li key={k}>
                <span>
                  <b>{tr(label)}</b>
                  <small className="muted">{tr(ex)}</small>
                </span>
                <Switch
                  on={st.notify[k]}
                  label={tr(label)}
                  onChange={v => {
                    saveSettings({ notify: { ...st.notify, [k]: v } });
                    saved();
                  }}
                />
              </li>
            ))}
          </ul>
          <div className="set-foot">
            <span className="flabel">{tr('Sendes som')}</span>
            <div className="seg">
              {(Object.keys(CHANNEL_LABEL) as (keyof typeof CHANNEL_LABEL)[]).map(c => (
                <button key={c} type="button" aria-selected={st.channel === c} onClick={() => saveSettings({ channel: c })}>
                  {tr(CHANNEL_LABEL[c])}
                </button>
              ))}
            </div>
            <small className="note">{tr('Varslene vises alltid i kundeportalen.')}{!isLive() && ` ${tr('I demoen sendes ingen SMS eller e-post.')}`}</small>
          </div>
        </section>

        <section className="card set-card">
          <div className="cardhead">
            <span className="set-ic">
              <Icon name="check" size={18} />
            </span>
            <div>
              <h3>{tr('Dokumentasjon av jobben')}</h3>
              <small className="muted">{tr('Hva må være med i rapporten? Jobben kan alltid avsluttes – det som mangler, vises på oversikten så det kan følges opp.')}</small>
            </div>
          </div>
          <ul className="set-list">
            {REQUIRE.map(([k, label, ex]) => (
              <li key={k}>
                <span>
                  <b>{tr(label)}</b>
                  <small className="muted">{tr(ex)}</small>
                </span>
                <Switch
                  on={st.require[k]}
                  label={tr(label)}
                  onChange={v => {
                    saveSettings({ require: { ...st.require, [k]: v } });
                    saved();
                  }}
                />
              </li>
            ))}
          </ul>
        </section>

        <section className="card set-card">
          <div className="cardhead">
            <span className="set-ic">
              <Icon name="truck" size={18} />
            </span>
            <div>
              <h3>{tr('Biler')}</h3>
              <small className="muted">{tr('{n} biler i bilparken', { n: vehicles.length })}</small>
            </div>
            <button className="btn small alt" onClick={() => setForm({})}>
              <Icon name="plus" size={15} /> {tr('Legg til')}
            </button>
          </div>
          <ul className="set-list">
            {vehicles.map(v => {
              const s = vehicleStatus(v, jobs);
              return (
                <li key={v.id}>
                  <span className="vname">
                    <span className={cx('fleet-tag', s.state)}>{v.tag}</span>
                    <span>
                      <b>{v.name}</b>
                      <small className="muted">
                        {trd(v.type)} · {v.regNr || '–'} · {tr(VSTATE_LABEL[s.state])}
                        {s.nowDriver ? ` (${s.nowDriver})` : ''}
                      </small>
                    </span>
                  </span>
                  <span className="set-actions">
                    <button className="link small" onClick={() => setForm({ v })}>
                      {tr('Rediger')}
                    </button>
                    <button className="link small warnlink" onClick={() => setRemove(v)}>
                      {tr('Fjern')}
                    </button>
                  </span>
                </li>
              );
            })}
            {!vehicles.length && <li className="muted">{tr('Ingen biler ennå. Trykk «Legg til».')}</li>}
          </ul>
        </section>

        <section className="card set-card">
          <div className="cardhead">
            <span className="set-ic">
              <Icon name="users" size={18} />
            </span>
            <div>
              <h3>{tr('Sjåfører')}</h3>
              <small className="muted">{tr('Sjåførene logger inn med egen bruker og ser bare sine jobber.')}</small>
            </div>
          </div>
          <ul className="set-list">
            {config.drivers.map(d => (
              <li key={d.id}>
                <span className="vname">
                  <Avatar name={d.name} size={34} />
                  <span>
                    <b>{d.name}</b>
                    <small className="muted">{d.phone}</small>
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="set-foot">
            <small className="note">
              {config.company.name} · {tr('org.nr')} {config.company.orgNr} · {config.company.phone} · {config.company.email}
            </small>
          </div>
        </section>
      </div>

      {form && (
        <VehicleForm
          v={form.v}
          onClose={() => setForm(null)}
          onSaved={v => {
            setForm(null);
            toast(form.v ? tr('{v} er oppdatert.', { v: v.name }) : tr('{v} er lagt til i bilparken.', { v: v.name }));
          }}
        />
      )}
      {remove && (
        <Confirm
          title={tr('Fjerne {v} fra bilparken?', { v: remove.name })}
          text={tr('Bilen kan ikke lenger velges på nye jobber. Tidligere jobber og rapporter beholder bilen.')}
          ok={tr('Fjern bil')}
          danger
          onClose={() => setRemove(null)}
          onOk={() => {
            removeVehicle(remove.id);
            toast(tr('{v} er fjernet fra bilparken.', { v: remove.name }));
          }}
        />
      )}
    </div>
  );
}

function VehicleForm({ v, onClose, onSaved }: { v?: Vehicle; onClose: () => void; onSaved: (v: Vehicle) => void }) {
  const vehicles = useVehicles();
  const [name, setName] = useState(v?.name ?? `${tr('Bil')} ${vehicles.length + 1}`);
  const [type, setType] = useState(v?.type ?? '');
  const [regNr, setRegNr] = useState(v?.regNr ?? '');
  const [saving, setSaving] = useState(false);
  const types = [...new Set(vehicles.map(x => x.type).filter(Boolean))];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    onSaved(await saveVehicle({ name: name.trim(), type: type.trim(), regNr: regNr.trim().toUpperCase() }, v?.id));
  };

  return (
    <Modal
      title={v ? tr('Rediger {id}', { id: v.name }) : tr('Ny bil')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button className="btn" type="submit" form="vehicleform" disabled={saving || !name.trim()}>
            {v ? tr('Lagre') : tr('Legg til bil')}
          </button>
        </>
      }
    >
      <form id="vehicleform" className="form" onSubmit={submit}>
        <div className="field">
          <label htmlFor="v-name">{tr('Navn')}</label>
          <input id="v-name" required value={name} onChange={e => setName(e.target.value)} placeholder={tr('F.eks. Bil 7')} />
        </div>
        <div className="two">
          <div className="field">
            <label htmlFor="v-type">{tr('Type')}</label>
            <input id="v-type" list="vtypes" value={type} onChange={e => setType(e.target.value)} placeholder={tr('F.eks. Slamsuger')} />
            <datalist id="vtypes">
              {types.map(t => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <div className="field">
            <label htmlFor="v-reg">{tr('Reg.nr.')}</label>
            <input id="v-reg" value={regNr} onChange={e => setRegNr(e.target.value)} placeholder="EB 12345" autoCapitalize="characters" />
          </div>
        </div>
      </form>
    </Modal>
  );
}
