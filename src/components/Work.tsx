import { useState, type ChangeEvent } from 'react';
import { config } from '../config';
import { updateJob } from '../store';
import { docItems, type DocItem } from '../lib/docs';
import { channelLabel, notifies } from '../lib/events';
import { PHOTO_PROFILE, shrink } from '../lib/photos';
import { FIELD_STEPS, guessMass, inTank, needsDepot, stepLabel } from '../lib/steps';
import { toast } from '../lib/toast';
import { cx, isHaz, isNoMass, nowHHMM } from '../lib/utils';
import { deliver, editStep, finishHere, OFFICE, registerStep, undoStep, type Actor } from '../lib/work';
import type { Job, StepKey } from '../types';
import { Icon } from './Icon';
import { Lightbox, Modal, Thumbs } from './ui';
import { tr, trd } from '../i18n';

/*
 * Det sjåføren – og kontoret – bruker på en jobb:
 *  - StatusTiles: På vei · På stedet · Ferdig her · Levert. Trykk når det skjer, i hvilken som helst rekkefølge.
 *  - DocList: dokumentasjonen som en sjekkliste. Fyll ut hva som helst, når som helst.
 *  - DeliverDialog: lever ett eller flere lass fra tanken på mottak.
 */

const TILE: Partial<Record<StepKey, [string, string]>> = {
  kjoring: ['På vei', 'nav'],
  ankommet: ['På stedet', 'pin'],
  fullfort: ['Ferdig her', 'check'],
  deponi: ['Levert', 'drop'],
};
const ACTION: Partial<Record<StepKey, string>> = { kjoring: 'Kjør hit', ankommet: 'Jeg er fremme', fullfort: 'Ferdig her', deponi: 'Lever på mottak' };

/** Neste naturlige trykk for jobben */
export function nextAction(j: Job): StepKey | null {
  if (j.status !== 'aktiv') return null;
  const k = FIELD_STEPS.find(x => !j.steps[x]);
  if (k) return k;
  return inTank(j) ? 'deponi' : null;
}

/** «Kunden får beskjed automatisk» – vises der det trykkes */
export function NotifyHint({ j }: { j: Job }) {
  if (!(['kjoring', 'ankommet', 'fullfort', 'ferdig'] as const).some(k => notifies(j, k))) return null;
  return (
    <p className="notify-hint">
      <Icon name="bell" size={15} /> {tr('Kunden får beskjed automatisk ({c}).', { c: channelLabel() })}
    </p>
  );
}

/**
 * Fremdriften som store fliser. bar: vis også neste trykk som stor knapp nederst (sjåførens mobil).
 * tank: jobbene som ligger i samme tank (for samlet levering).
 * onDone: kalles når jobben er ferdig på stedet eller levert (sjåføren går tilbake til listen).
 */
export function StatusTiles({ j, by, tank, bar, onDone }: { j: Job; by: Actor; tank: Job[]; bar?: boolean; onDone?: () => void }) {
  const [edit, setEdit] = useState<StepKey | null>(null);
  const [ask, setAsk] = useState(false);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const closed = j.status === 'ferdig';
  const keys: StepKey[] = needsDepot(j) || j.steps.deponi ? [...FIELD_STEPS, 'deponi'] : FIELD_STEPS;
  const next = nextAction(j);
  const mayEdit = !closed || by === OFFICE;

  const act = (k: StepKey) => {
    if (j.steps[k]) {
      if (mayEdit) setEdit(k);
      return;
    }
    if (closed) return;
    if (k === 'fullfort') {
      if (j.massType) {
        finishHere(j, by);
        onDone?.();
      } else setAsk(true);
    } else if (k === 'deponi') setDeliverOpen(true);
    else registerStep(j, k, by);
  };

  return (
    <>
      <div className={cx('tiles', keys.length === 4 && 'four')}>
        {keys.map(k => {
          const st = j.steps[k];
          const [label, icon] = TILE[k]!;
          return (
            <button key={k} type="button" className={cx('tile', st && 'on', k === next && 'next')} onClick={() => act(k)} disabled={!st && closed}>
              <span className="tile-ic">
                <Icon name={st ? 'check' : icon} size={17} />
              </span>
              <span className="tile-label">{tr(label)}</span>
              <span className="tile-time">{st ? st.time : ' '}</span>
              {st?.by === OFFICE && <span className="tile-by">{tr('kontoret')}</span>}
            </button>
          );
        })}
      </div>
      {bar && next && (
        <div className="nextbar">
          <button className={cx('btn big', (next === 'fullfort' || next === 'deponi') && 'finish')} onClick={() => act(next)}>
            {tr(ACTION[next]!)}
          </button>
        </div>
      )}
      {edit && <StepEdit j={j} k={edit} onClose={() => setEdit(null)} />}
      {ask && <FinishDialog j={j} by={by} onClose={() => setAsk(false)} onDone={onDone} />}
      {deliverOpen && <DeliverDialog tank={tank.some(x => x.id === j.id) ? tank : [j, ...tank]} by={by} onClose={() => setDeliverOpen(false)} onDone={onDone} />}
    </>
  );
}

/** Endre tidspunkt eller angre et punkt */
export function StepEdit({ j, k, onClose }: { j: Job; k: StepKey; onClose: () => void }) {
  const cur = j.steps[k];
  const [time, setTime] = useState(cur?.time ?? nowHHMM());
  const [comment, setComment] = useState(cur?.comment ?? '');
  const by = cur?.by === OFFICE ? tr('Kontoret') : cur?.by;
  return (
    <Modal
      title={stepLabel(k)}
      onClose={onClose}
      footer={
        <>
          {cur && k !== 'deponi' && (
            <button
              className="link warnlink reopen"
              onClick={() => {
                undoStep(j, k);
                onClose();
              }}
            >
              {tr('Angre')}
            </button>
          )}
          <button className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button
            className="btn"
            disabled={!time}
            onClick={() => {
              editStep(j, k, time, comment.trim());
              onClose();
            }}
          >
            {tr('Lagre')}
          </button>
        </>
      }
    >
      {by && <p className="note">{tr('Registrert av {b}.', { b: by })}</p>}
      <div className="field">
        <label htmlFor="st-time">{tr('Tidspunkt')}</label>
        <div className="timein">
          <input id="st-time" type="time" value={time} onChange={e => setTime(e.target.value)} />
          <button type="button" className="now" onClick={() => setTime(nowHHMM())}>
            {tr('Nå')}
          </button>
        </div>
      </div>
      <div className="field">
        <label htmlFor="st-comment">{tr('Kommentar (valgfritt)')}</label>
        <input id="st-comment" value={comment} onChange={e => setComment(e.target.value)} placeholder={tr('F.eks. ventet på nøkkel')} />
      </div>
    </Modal>
  );
}

export function MassFields({ j, set }: { j: Job; set: (p: Partial<Job>) => void }) {
  return (
    <>
      <div className="field">
        <label htmlFor={`m-${j.id}`}>{tr('Masse')}</label>
        <select id={`m-${j.id}`} value={j.massType} onChange={e => set({ massType: e.target.value })}>
          <option value="">{tr('Velg')}</option>
          {config.massTypes.map(m => (
            <option key={m.name} value={m.name}>
              {trd(m.name)}
              {m.hazardous ? ' ⚠' : ''}
            </option>
          ))}
        </select>
      </div>
      {j.massType && !isNoMass(j) && (
        <div className="field">
          <label htmlFor={`a-${j.id}`}>{tr('Mengde')}</label>
          <div className="amount">
            <input id={`a-${j.id}`} type="number" min="0" step="0.5" inputMode="decimal" placeholder="0" value={j.amount} onChange={e => set({ amount: e.target.value })} />
            <select aria-label={tr('Enhet')} value={j.unit} onChange={e => set({ unit: e.target.value })}>
              {config.units.map(u => (
                <option key={u} value={u}>
                  {trd(u)}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </>
  );
}

/** Spør hva som ble hentet når «Ferdig her» trykkes uten at masse er valgt */
function FinishDialog({ j, by, onClose, onDone }: { j: Job; by: Actor; onClose: () => void; onDone?: () => void }) {
  const [draft, setDraft] = useState<Job>({ ...j, massType: j.massType || guessMass(j.service) });
  return (
    <Modal
      title={tr('Hva ble hentet?')}
      onClose={onClose}
      footer={
        <>
          <button className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button
            className="btn finish"
            onClick={() => {
              finishHere(j, by, { massType: draft.massType, amount: draft.amount, unit: draft.unit });
              onClose();
              onDone?.();
            }}
          >
            {needsDepot(draft) ? tr('Legg i tanken') : tr('Ferdig')}
          </button>
        </>
      }
    >
      <p className="note">{tr('Kan stå tomt – det kan fylles ut senere, også fra kontoret.')}</p>
      <MassFields j={draft} set={p => setDraft(d => ({ ...d, ...p }))} />
    </Modal>
  );
}

async function readPhotos(e: ChangeEvent<HTMLInputElement>, ticket: boolean) {
  const files = [...(e.target.files ?? [])];
  e.target.value = '';
  const out: string[] = [];
  for (const f of files) out.push(await shrink(f, ticket ? PHOTO_PROFILE.ticket : PHOTO_PROFILE.job));
  return out;
}

/** Knapp som tar/velger bilder og legger dem på jobben */
export function PhotoButton({ j, k, label, small }: { j: Job; k: 'ticketPhotos' | 'jobPhotos'; label?: string; small?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className={cx(small ? 'camchip' : 'upl', busy && 'busy')} onClick={e => e.stopPropagation()}>
      <Icon name="camera" size={small ? 16 : 18} />
      <span>{busy ? tr('Behandler …') : label ?? tr('Ta bilde')}</span>
      <input
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        onChange={async e => {
          setBusy(true);
          try {
            const added = await readPhotos(e, k === 'ticketPhotos');
            if (added.length) {
              updateJob(j.id, { [k]: [...j[k], ...added] }, true);
              toast(tr('Bildet er lagt ved jobben.'));
            }
          } catch {
            toast(tr('Bildet kunne ikke leses. Velg et JPG- eller PNG-bilde.'));
          } finally {
            setBusy(false);
          }
        }}
      />
    </label>
  );
}

/**
 * Dokumentasjonen som sjekkliste. Hver rad kan åpnes og fylles ut. Ingenting er påkrevd for å
 * avslutte jobben, men det som mangler vises – og firmaet velger under Oppsett hva som må med.
 */
export function DocList({ j, who, readOnly }: { j: Job; who: 'driver' | 'office' | 'customer'; readOnly?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [zoom, setZoom] = useState<string | null>(null);
  const items = docItems(j);
  const req = items.filter(i => i.required);
  const okN = req.filter(i => i.done).length;
  const all = req.length > 0 && okN === req.length;
  const set = (p: Partial<Job>, now = false) => updateJob(j.id, p, now);
  const missing = req.filter(i => !i.done && !(i.later && j.status !== 'ferdig')).map(i => i.label.toLowerCase());
  const hint = all
    ? tr('Alt som trengs er på plass.')
    : who === 'office'
      ? j.status === 'ferdig' && missing.length
        ? tr('Mangler {m}. Fyll ut her, så blir rapporten komplett.', { m: missing.join(', ') })
        : tr('Fyll ut eller rett på vegne av sjåføren.')
      : who === 'driver'
        ? tr('Fyll ut når det passer. Kontoret kan også hjelpe til.')
        : '';
  const toggle = (k: string) => setOpen(o => (o === k ? null : k));

  const editor = (it: DocItem) => {
    switch (it.key) {
      case 'tider':
        return (
          <div className="two keep">
            <div className="field">
              <label htmlFor={`t1-${j.id}`}>{tr('På stedet')}</label>
              <input
                id={`t1-${j.id}`}
                type="time"
                value={j.start}
                onChange={e => set({ start: e.target.value, ...(j.steps.ankommet ? { steps: { ...j.steps, ankommet: { ...j.steps.ankommet, time: e.target.value } } } : {}) })}
              />
            </div>
            <div className="field">
              <label htmlFor={`t2-${j.id}`}>{tr('Ferdig')}</label>
              <input
                id={`t2-${j.id}`}
                type="time"
                value={j.end}
                onChange={e => set({ end: e.target.value, ...(j.steps.fullfort ? { steps: { ...j.steps, fullfort: { ...j.steps.fullfort, time: e.target.value } } } : {}) })}
              />
            </div>
          </div>
        );
      case 'masse':
        return (
          <>
            <MassFields j={j} set={p => set(p)} />
            {isHaz(j) && <small className="note">{tr('Farlig avfall: husk deklarasjonsnummer.')}</small>}
          </>
        );
      case 'bilder':
        return (
          <>
            <Thumbs job={j} refs={j.jobPhotos} onOpen={setZoom} onRemove={readOnly ? undefined : i => set({ jobPhotos: j.jobPhotos.filter((_, n) => n !== i) }, true)} />
            {!readOnly && <PhotoButton j={j} k="jobPhotos" label={j.jobPhotos.length ? tr('Legg til flere bilder') : tr('Ta eller velg bilde')} />}
          </>
        );
      case 'mottak':
        return (
          <div className="chips">
            {config.depots.map(d => (
              <button key={d} type="button" className="chipbtn" aria-pressed={j.disposal === d} onClick={() => set({ disposal: j.disposal === d ? '' : d }, true)}>
                {trd(d)}
              </button>
            ))}
          </div>
        );
      case 'kjoreseddel':
        return (
          <>
            <div className="field">
              <label htmlFor={`k-${j.id}`}>{tr('Kjøreseddel nr.')}</label>
              <input id={`k-${j.id}`} inputMode="numeric" value={j.ticketNo} onChange={e => set({ ticketNo: e.target.value })} />
            </div>
            <Thumbs job={j} refs={j.ticketPhotos} onOpen={setZoom} onRemove={readOnly ? undefined : i => set({ ticketPhotos: j.ticketPhotos.filter((_, n) => n !== i) }, true)} />
            {!readOnly && <PhotoButton j={j} k="ticketPhotos" label={tr('Ta bilde av kjøreseddelen')} />}
          </>
        );
      case 'deklarasjon':
        return (
          <div className="field">
            <label htmlFor={`d-${j.id}`}>{tr('Deklarasjonsnummer (Avfallsdeklarering.no)')}</label>
            <input id={`d-${j.id}`} inputMode="numeric" value={j.decl} onChange={e => set({ decl: e.target.value })} />
          </div>
        );
    }
  };

  /** Skrivebeskyttet: bare bildene kan åpnes */
  const viewOnly = (it: DocItem) =>
    it.key === 'bilder' ? (
      <Thumbs job={j} refs={j.jobPhotos} onOpen={setZoom} />
    ) : it.key === 'kjoreseddel' ? (
      <Thumbs job={j} refs={j.ticketPhotos} onOpen={setZoom} />
    ) : null;

  return (
    <section className="docs">
      <header className="docs-head">
        <div>
          <h3>{tr('Dokumentasjon')}</h3>
          {hint && <small className={cx('muted', all && 'okline')}>{hint}</small>}
        </div>
        {req.length > 0 && (
          <span className={cx('docs-count', all && 'ok')}>
            {okN}/{req.length}
          </span>
        )}
      </header>
      <ul className="doclist">
        {items.map(it => {
          const isOpen = open === it.key;
          const body = readOnly ? viewOnly(it) : editor(it);
          const canOpen = !!body && (!readOnly || (it.key === 'bilder' ? j.jobPhotos.length : it.key === 'kjoreseddel' ? j.ticketPhotos.length : 0));
          return (
            <li key={it.key} className={cx('docrow', it.done && 'done', isOpen && 'open')}>
              <div className="dr-head">
                <button type="button" className="dr-main" onClick={() => canOpen && toggle(it.key)} aria-expanded={isOpen} disabled={!canOpen}>
                  <span className={cx('dr-ic', it.done ? 'ok' : it.later ? 'later' : it.required ? 'todo' : 'opt')}>
                    <Icon name={it.done ? 'check' : it.later ? 'clock' : 'circle'} size={15} />
                  </span>
                  <span className="dr-text">
                    <b>
                      {it.label}
                      {!it.required && <small className="opt"> · {tr('valgfritt')}</small>}
                    </b>
                    <small>{it.done ? it.value : it.later ?? (it.value || (readOnly ? '–' : tr('Trykk for å fylle ut')))}</small>
                  </span>
                  {canOpen && <Icon name="chevron" size={16} />}
                </button>
                {!readOnly && it.key === 'bilder' && !isOpen && <PhotoButton j={j} k="jobPhotos" small label={tr('Ta bilde')} />}
              </div>
              {isOpen && <div className="dr-body">{body}</div>}
            </li>
          );
        })}
        <li className={cx('docrow', j.comment && 'done', open === 'kommentar' && 'open')}>
          <div className="dr-head">
            <button type="button" className="dr-main" onClick={() => !readOnly && toggle('kommentar')} disabled={readOnly && !j.comment} aria-expanded={open === 'kommentar'}>
              <span className={cx('dr-ic', j.comment ? 'ok' : 'opt')}>
                <Icon name={j.comment ? 'check' : 'edit'} size={15} />
              </span>
              <span className="dr-text">
                <b>
                  {tr('Kommentar')}
                  <small className="opt"> · {tr('valgfritt')}</small>
                </b>
                <small>{j.comment || (readOnly ? '–' : tr('F.eks. ekstra slange, ventetid eller hindringer'))}</small>
              </span>
              {!readOnly && <Icon name="chevron" size={16} />}
            </button>
          </div>
          {open === 'kommentar' && !readOnly && (
            <div className="dr-body">
              <textarea rows={3} value={j.comment} onChange={e => set({ comment: e.target.value })} aria-label={tr('Kommentar')} autoFocus />
            </div>
          )}
        </li>
      </ul>
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </section>
  );
}

/** Lever én eller flere jobber fra tanken på mottak – én kjøreseddel for hele lasset */
export function DeliverDialog({ tank, by, onClose, onDone }: { tank: Job[]; by: Actor; onClose: () => void; onDone?: () => void }) {
  const DEPOT_KEY = `${config.storageKey}-mottak`;
  const last = (() => {
    try {
      return localStorage.getItem(DEPOT_KEY) ?? '';
    } catch {
      return '';
    }
  })();
  const [picked, setPicked] = useState(() => new Set(tank.map(j => j.id)));
  const [depot, setDepot] = useState(config.depots.includes(last) ? last : '');
  const [ticket, setTicket] = useState('');
  const [time, setTime] = useState(nowHHMM());
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const chosen = tank.filter(j => picked.has(j.id));

  const save = () => {
    deliver(chosen, { depot, time, ticket, photos }, by);
    try {
      localStorage.setItem(DEPOT_KEY, depot);
    } catch {
      /* ignorer */
    }
    onClose();
    onDone?.();
  };

  return (
    <Modal
      title={tr('Lever på mottak')}
      onClose={onClose}
      footer={
        <>
          <button className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button className="btn finish" onClick={save} disabled={!depot || !chosen.length || busy}>
            {chosen.length > 1 ? tr('Levert ({n} jobber)', { n: chosen.length }) : tr('Levert')}
          </button>
        </>
      }
    >
      <div className="field">
        <span className="flabel">{tr('Hva leveres?')}</span>
        <div className="checks">
          {tank.map(j => (
            <label key={j.id} className="checkrow">
              <input
                type="checkbox"
                checked={picked.has(j.id)}
                onChange={e =>
                  setPicked(p => {
                    const n = new Set(p);
                    if (e.target.checked) n.add(j.id);
                    else n.delete(j.id);
                    return n;
                  })
                }
              />
              <span>
                {j.customer}
                <small>
                  {trd(j.massType) || trd(j.service)}
                  {j.amount ? ` · ${j.amount} ${trd(j.unit)}` : ''}
                </small>
              </span>
            </label>
          ))}
        </div>
        {tank.length > 1 && <small className="hint">{tr('Blandet last? Lever alt samlet – hver jobb får mottak og kjøreseddel i rapporten.')}</small>}
      </div>
      <div className="field">
        <span className="flabel">{tr('Mottak')}</span>
        <div className="chips">
          {config.depots.map(dp => (
            <button key={dp} type="button" className="chipbtn" aria-pressed={depot === dp} onClick={() => setDepot(dp)}>
              {trd(dp)}
            </button>
          ))}
        </div>
      </div>
      <div className="two keep">
        <div className="field">
          <label htmlFor="dl-ticket">{tr('Kjøreseddel nr.')}</label>
          <input id="dl-ticket" inputMode="numeric" value={ticket} onChange={e => setTicket(e.target.value)} placeholder={tr('Valgfritt')} />
        </div>
        <div className="field">
          <label htmlFor="dl-time">{tr('Tidspunkt')}</label>
          <input id="dl-time" type="time" value={time} onChange={e => setTime(e.target.value)} />
        </div>
      </div>
      <div className="photofield">
        {photos.length > 0 && (
          <div className="thumbs">
            {photos.map((p, i) => (
              <div className="thumb" key={i}>
                <img src={p} alt={tr('Bilde {n}', { n: i + 1 })} />
                <button type="button" aria-label={tr('Fjern bilde {n}', { n: i + 1 })} onClick={() => setPhotos(ps => ps.filter((_, n) => n !== i))}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        <label className={cx('upl', busy && 'busy')}>
          <Icon name="camera" size={18} />
          <span>{busy ? tr('Behandler …') : tr('Ta bilde av kjøreseddelen')}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={async e => {
              setBusy(true);
              try {
                const added = await readPhotos(e, true);
                setPhotos(p => [...p, ...added]);
              } catch {
                toast(tr('Bildet kunne ikke leses. Velg et JPG- eller PNG-bilde.'));
              } finally {
                setBusy(false);
              }
            }}
          />
        </label>
      </div>
    </Modal>
  );
}
