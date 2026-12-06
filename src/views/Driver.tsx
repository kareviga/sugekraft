import { useState, type ChangeEvent } from 'react';
import { config } from '../config';
import { JobMap } from '../components/JobMap';
import { StepEdit } from '../components/Steps';
import { Avatar, Lightbox, Modal, More, StagePill, Thumbs } from '../components/ui';
import { updateJob } from '../store';
import { PHOTO_PROFILE, shrink } from '../lib/photos';
import { toast } from '../lib/toast';
import { isLive } from '../lib/mode';
import { cx, dayOffset, driver, fmtAmount, hours, isHaz, isNoMass, navUrl, nowHHMM, num, preferredMapApp, relDay, vehicle } from '../lib/utils';
import { FIELD_STEPS, guessMass, inTank, needsDepot, stepLabel, stepSideEffects, underway } from '../lib/steps';
import type { Job, StepKey } from '../types';
import { locale, tr, trd } from '../i18n';

/*
 * Sjåføren: dagens runde.
 *  - Forsiden viser hvor langt dagen har kommet, hva som ligger i tanken, jobben nå og resten av runden.
 *  - På jobben trykker sjåføren «Kjør hit», «Jeg er fremme» og «Ferdig her». Ingenting er påkrevd,
 *    og punktene kan tas i hvilken rekkefølge som helst, endres og angres.
 *  - Masser som skal leveres havner «i tanken». Flere jobber kan leveres samlet på mottaket
 *    (blandet last) med én kjøreseddel – da blir alle jobbene ferdige på én gang.
 *  - I demoen velger man hvilken sjåfør man er. Med ekte innlogging er sjåføren gitt.
 */

const PICK_KEY = `${config.storageKey}-driver`;
const DEPOT_KEY = `${config.storageKey}-mottak`;
const read = (k: string) => {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
const write = (k: string, v: string) => {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* ignorer */
  }
};

const byRound = (a: Job, b: Job) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99');

/** «4 m³ innhold sandfang + 3 m³ innhold fettutskiller» */
function massSummary(list: Job[]) {
  const m = new Map<string, number>();
  list.forEach(j => {
    if (!j.massType || isNoMass(j)) return;
    const k = `${trd(j.massType)}|${trd(j.unit)}`;
    m.set(k, (m.get(k) ?? 0) + (+j.amount || 0));
  });
  return [...m]
    .map(([k, v]) => {
      const [name, unit] = k.split('|');
      return v ? `${num(v)} ${unit} ${name.toLowerCase()}` : name;
    })
    .join(' + ');
}
const cubic = (list: Job[]) => list.reduce((a, j) => a + (j.unit === 'm³' && !isNoMass(j) ? +j.amount || 0 : 0), 0);

/** Lukk jobber: levert på mottak (depot) eller uten levering */
function closeJobs(list: Job[], d?: { depot: string; time: string; ticket: string; photos: string[] }) {
  const time = d?.time ?? nowHHMM();
  list.forEach(j => {
    const steps = { ...j.steps, ...(d ? { deponi: { time, comment: '' } } : {}), ferdig: { time, comment: '' } };
    updateJob(
      j.id,
      {
        steps,
        ...(d ? { disposal: d.depot, ticketNo: d.ticket.trim() || j.ticketNo, ticketPhotos: [...j.ticketPhotos, ...d.photos] } : {}),
        status: 'ferdig',
        closedAt: dayOffset(0),
        driverName: driver(j.driver)?.name ?? '',
      },
      true,
    );
  });
}

export function Driver({ jobs, personId, jobId, setJobId }: { jobs: Job[]; personId: string; jobId: string | null; setJobId: (id: string | null) => void }) {
  const [pick, setPick] = useState(() => (driver(read(PICK_KEY)) ? read(PICK_KEY) : ''));
  const me = isLive() ? personId : pick;
  const choose = (id: string) => {
    write(PICK_KEY, id);
    setPick(id);
    setJobId(null);
  };
  if (!me) return (
      <div className="driver">
        <DriverPicker jobs={jobs} onPick={choose} />
      </div>
    );
  const mine = jobs.filter(j => j.driver === me);
  const j = mine.find(x => x.id === jobId);
  return (
    <div className="driver">
      {j ? <DriverJob j={j} tank={mine.filter(inTank)} back={() => setJobId(null)} /> : <DriverHome me={me} mine={mine} open={setJobId} onSwitch={isLive() ? undefined : () => choose('')} />}
    </div>
  );
}

function DriverPicker({ jobs, onPick }: { jobs: Job[]; onPick: (id: string) => void }) {
  const today = dayOffset(0);
  return (
    <div className="pad">
      <div className="hello">
        <h2>{tr('Hvem kjører i dag?')}</h2>
        <p className="muted">{tr('Velg deg selv, så får du opp jobbene dine.')}</p>
      </div>
      <div className="pickers">
        {config.drivers.map(d => {
          const n = jobs.filter(j => j.driver === d.id && j.status === 'aktiv' && j.date <= today).length;
          return (
            <button key={d.id} className="pickcard" onClick={() => onPick(d.id)}>
              <Avatar name={d.name} size={48} />
              <span className="pc-text">
                <b>{d.name}</b>
                <small>{n ? tr('{n} jobb(er) i dag', { n }) : tr('Ingen jobber i dag')}</small>
              </span>
              <span className="chev" aria-hidden="true">
                ›
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DriverHome({ me, mine, open, onSwitch }: { me: string; mine: Job[]; open: (id: string) => void; onSwitch?: () => void }) {
  const [deliver, setDeliver] = useState(false);
  const today = dayOffset(0);
  const d = driver(me);
  const openNow = mine.filter(j => j.status === 'aktiv' && j.date <= today && !inTank(j)).sort(byRound);
  const tank = mine.filter(inTank).sort(byRound);
  const doneToday = mine.filter(j => j.status === 'ferdig' && j.closedAt === today).sort(byRound);
  const later = mine.filter(j => j.status === 'aktiv' && j.date > today).sort(byRound);
  const current = openNow.find(underway) ?? openNow[0];
  const rest = openNow.filter(j => j !== current);
  const round = [...doneToday, ...tank, ...openNow];
  const finished = doneToday.length + tank.length;
  const worked = [...doneToday, ...tank];
  const dateText = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="pad">
      <div className="hello spread">
        <div>
          <h2>{tr('Hei, {n}', { n: d?.name.split(' ')[0] ?? '' })}</h2>
          <span className="muted cap">{dateText}</span>
        </div>
        {onSwitch && (
          <button className="link small" onClick={onSwitch}>
            {tr('Bytt sjåfør')}
          </button>
        )}
      </div>

      {round.length > 0 && (
        <section className="daycard">
          <div className="dc-top">
            <span>
              <b className="dc-num">{finished}</b> <span className="muted">{tr('av {n} jobber ferdig', { n: round.length })}</span>
            </span>
            {finished === round.length && <span className="okline">{tr('Godt jobbet!')}</span>}
          </div>
          <div className="roundbar" aria-hidden="true">
            {round.map(j => (
              <i key={j.id} className={cx(j.status === 'ferdig' || inTank(j) ? 'done' : underway(j) ? 'now' : '')} />
            ))}
          </div>
          <div className="dc-stats">
            <span>
              <b>{num(cubic(worked))}</b> {tr('m³ hentet')}
            </span>
            <span>
              <b>{num(worked.reduce((a, j) => a + hours(j), 0))}</b> {tr('timer på stedet')}
            </span>
          </div>
        </section>
      )}

      {tank.length > 0 && (
        <section className="tank">
          <div className="tank-head">
            <span className="tank-ic" aria-hidden="true">
              ◐
            </span>
            <div>
              <b>{tr('I tanken')}</b>
              <small>{massSummary(tank) || tr('Masser fra {n} jobb(er)', { n: tank.length })}</small>
            </div>
          </div>
          <ul className="tank-list">
            {tank.map(j => (
              <li key={j.id}>
                <span>{j.customer}</span>
                <small>{fmtAmount(j)}</small>
              </li>
            ))}
          </ul>
          <button className="btn big" onClick={() => setDeliver(true)}>
            {tr('Lever på mottak')}
          </button>
        </section>
      )}

      {current && (
        <section className="dsec">
          <div className="lab">{underway(current) ? tr('Nå') : tr('Neste jobb')}</div>
          <JobCard j={current} big onOpen={() => open(current.id)} />
        </section>
      )}

      {rest.length > 0 && (
        <section className="dsec">
          <div className="lab">{tr('Resten av dagen')}</div>
          {rest.map(j => (
            <JobCard key={j.id} j={j} onOpen={() => open(j.id)} />
          ))}
        </section>
      )}

      {!openNow.length && !tank.length && <p className="empty big">{doneToday.length ? tr('Alle dagens jobber er ferdige.') : tr('Ingen jobber i dag.')}</p>}

      {doneToday.length > 0 && (
        <section className="dsec">
          <div className="lab">{tr('Ferdig i dag')}</div>
          <ul className="donelist">
            {doneToday.map(j => (
              <li key={j.id}>
                <button onClick={() => open(j.id)}>
                  <span className="ok" aria-hidden="true">
                    ✓
                  </span>
                  <span>
                    {j.customer}
                    <small>
                      {trd(j.service)}
                      {j.disposal ? ` · ${trd(j.disposal)}` : ''}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {later.length > 0 && (
        <More title={tr('Kommende dager')} hint={String(later.length)}>
          {later.map(j => (
            <JobCard key={j.id} j={j} onOpen={() => open(j.id)} />
          ))}
        </More>
      )}
      {openNow.length > 1 && (
        <More title={tr('Dagens jobber i kart')}>
          <div className="dmap">
            <JobMap jobs={openNow} onSelect={open} fitKey={`d${me}`} />
          </div>
        </More>
      )}

      {deliver && <DeliverDialog tank={tank} onClose={() => setDeliver(false)} />}
    </div>
  );
}

function JobCard({ j, big, onOpen }: { j: Job; big?: boolean; onOpen: () => void }) {
  const today = dayOffset(0);
  return (
    <div className={cx('jobcard', big && 'big')}>
      <button className="jc-main" onClick={onOpen}>
        <span className="jc-time">{j.date === today ? j.time || '–' : relDay(j.date)}</span>
        <span className="jc-text">
          <b>
            {j.urgent && <span className="hast">{tr('HAST')}</span>}
            {j.customer}
          </b>
          <small>{trd(j.service)}</small>
          <small>
            {j.address}
            {j.place ? `, ${j.place}` : ''}
          </small>
        </span>
        <StagePill j={j} />
      </button>
      {big && (
        <div className="jc-actions">
          <a className="btn alt" href={navUrl(j, preferredMapApp())} target="_blank" rel="noopener noreferrer">
            {tr('Naviger')}
          </a>
          <button className="btn" onClick={onOpen}>
            {tr('Åpne jobben')}
          </button>
        </div>
      )}
    </div>
  );
}

const ACTION: Record<string, string> = { kjoring: 'Kjør hit', ankommet: 'Jeg er fremme', fullfort: 'Ferdig her' };

function DriverJob({ j, tank, back }: { j: Job; tank: Job[]; back: () => void }) {
  const [edit, setEdit] = useState<StepKey | null>(null);
  const [deliver, setDeliver] = useState(false);
  const [ask, setAsk] = useState(false);
  const v = vehicle(j.car);
  const done = j.status === 'ferdig';
  const tanked = inTank(j);
  const next = FIELD_STEPS.find(k => !j.steps[k]);
  const set = (patch: Partial<Job>) => updateJob(j.id, patch);

  const mark = (k: StepKey) => {
    const time = nowHHMM();
    const patch: Partial<Job> = { steps: { ...j.steps, [k]: { time, comment: '' } }, ...stepSideEffects(k, time) };
    if (k === 'ankommet' && !j.massType) patch.massType = guessMass(j.service);
    updateJob(j.id, patch, true);
    toast(k === 'kjoring' ? tr('På vei {t}. Kunden ser at du kommer.', { t: time }) : tr('På stedet {t}. Tiden går.', { t: time }));
  };

  /** «Ferdig her»: i tanken hvis massene skal leveres, ellers ferdig med en gang */
  const finish = (job: Job) => {
    const time = nowHHMM();
    const steps = { ...job.steps, fullfort: job.steps.fullfort ?? { time, comment: '' } };
    const patch: Partial<Job> = { massType: job.massType, amount: job.amount, unit: job.unit, steps, end: steps.fullfort.time };
    if (needsDepot(job)) {
      updateJob(job.id, patch, true);
      toast(tr('Lagt i tanken. Lever når det passer – flere jobber kan leveres samlet.'));
    } else {
      updateJob(job.id, patch, true);
      closeJobs([{ ...job, ...patch }]);
      toast(tr('Ferdig! Rapporten er klar for kunden.'));
    }
    back();
  };
  const tapFinish = () => (j.massType ? finish(j) : setAsk(true));
  const tapStep = (k: StepKey) => {
    if (done) return;
    if (j.steps[k]) setEdit(k);
    else if (k === 'fullfort') tapFinish();
    else mark(k);
  };

  return (
    <div className="pad">
      <button className="back" onClick={back}>
        ‹ {tr('Dagens runde')}
      </button>
      <div className="jobhead">
        <div className="spread">
          <h2>{j.customer}</h2>
          <StagePill j={j} />
        </div>
        <span className="muted">
          {trd(j.service)} · {relDay(j.date)}
          {j.time ? ` ${tr('kl.')} ${j.time}` : ''}
          {v ? ` · ${v.name}` : ''}
        </span>
      </div>
      {j.urgent && !done && <p className="alert">{tr('Hasteoppdrag')}</p>}
      {j.note && <p className="notebox">{j.note}</p>}

      <section className="placecard">
        <div className="pl-addr">
          <b>{j.address}</b>
          {j.place && <small>{j.place}</small>}
          {j.pin === 'kart' && <small className="warntext">{tr('Ingen adresse – kjør etter nålen i kartet.')}</small>}
        </div>
        <div className="pl-actions">
          <a className="btn" href={navUrl(j, preferredMapApp())} target="_blank" rel="noopener noreferrer">
            {tr('Naviger')}
          </a>
          {j.phone && (
            <a className="btn alt" href={`tel:${j.phone.replace(/\s/g, '')}`}>
              {tr('Ring {n}', { n: j.contact.split(' ')[0] || tr('kunden') })}
            </a>
          )}
        </div>
        <More title={tr('Vis i kart')}>
          <div className="locmap">
            <JobMap jobs={[j]} selectedId={j.id} onSelect={() => undefined} fitKey={`loc${j.id}${j.lat}${j.lon}`} maxFitZoom={15} compact />
          </div>
        </More>
      </section>

      <section className="track" aria-label={tr('Fremdrift')}>
        {FIELD_STEPS.map((k, i) => {
          const st = j.steps[k];
          return (
            <button key={k} className={cx('trk', st && 'on', k === next && !done && 'next')} onClick={() => tapStep(k)} disabled={done}>
              <span className="trk-dot">{st ? '✓' : i + 1}</span>
              <span className="trk-label">{stepLabel(k)}</span>
              <span className="trk-time">{st?.time ?? ' '}</span>
            </button>
          );
        })}
      </section>

      {tanked && (
        <section className="tank small">
          <div className="tank-head">
            <span className="tank-ic" aria-hidden="true">
              ◐
            </span>
            <div>
              <b>{tr('Massene er i tanken')}</b>
              <small>{tr('Lever når det passer. Har du flere jobber i tanken, leveres de samlet.')}</small>
            </div>
          </div>
          <button className="btn big" onClick={() => setDeliver(true)}>
            {tr('Lever på mottak')}
          </button>
          <button
            className="link small center"
            onClick={() => {
              closeJobs([j]);
              toast(tr('Ferdig! Rapporten er klar for kunden.'));
              back();
            }}
          >
            {tr('Avslutt uten levering')}
          </button>
        </section>
      )}
      {done && (
        <p className="donebox">
          <b>✓ {tr('Jobben er ferdig')}</b>
          {j.disposal && <small>{tr('Levert på {d} kl. {t}', { d: trd(j.disposal), t: j.steps.deponi?.time ?? '' })}</small>}
        </p>
      )}

      <section className="card worked">
        <div className="sec-head">
          <h3>{tr('Hva ble gjort?')}</h3>
          <small className="muted">{done ? tr('Med i rapporten til kunden') : tr('Lagres automatisk · kommer med i rapporten')}</small>
        </div>
        <fieldset className="plain" disabled={done}>
          <MassFields j={j} set={set} />
          <PhotoField j={j} k="jobPhotos" label={tr('Bilder')} />
          <div className="field">
            <label htmlFor="j-comment">{tr('Kommentar')}</label>
            <textarea id="j-comment" rows={2} value={j.comment} placeholder={tr('F.eks. ekstra slange, ventetid eller hindringer')} onChange={e => set({ comment: e.target.value })} />
          </div>
          {(done || j.ticketNo || j.ticketPhotos.length > 0) && (
            <div className="field">
              <label htmlFor="j-ticket">{tr('Kjøreseddel')}</label>
              <input id="j-ticket" inputMode="numeric" value={j.ticketNo} onChange={e => set({ ticketNo: e.target.value })} />
            </div>
          )}
        </fieldset>
      </section>

      {!done && !tanked && next && (
        <div className="nextbar">
          <button className={cx('btn big', next === 'fullfort' && 'finish')} onClick={() => (next === 'fullfort' ? tapFinish() : mark(next))}>
            {tr(ACTION[next])}
          </button>
        </div>
      )}

      {edit && <StepEdit j={j} k={edit} onClose={() => setEdit(null)} />}
      {deliver && <DeliverDialog tank={tank.some(x => x.id === j.id) ? tank : [...tank, j]} onClose={() => setDeliver(false)} onDone={back} />}
      {ask && <FinishDialog j={j} onClose={() => setAsk(false)} onFinish={finish} />}
    </div>
  );
}

function MassFields({ j, set }: { j: Job; set: (p: Partial<Job>) => void }) {
  return (
    <>
      <div className="field">
        <label htmlFor="j-mass">{tr('Masse')}</label>
        <select id="j-mass" value={j.massType} onChange={e => set({ massType: e.target.value })}>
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
          <label htmlFor="j-amount">{tr('Mengde')}</label>
          <div className="amount">
            <input id="j-amount" type="number" min="0" step="0.5" inputMode="decimal" placeholder="0" value={j.amount} onChange={e => set({ amount: e.target.value })} />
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
      {isHaz(j) && (
        <div className="field">
          <label htmlFor="j-decl">{tr('Deklarasjonsnummer (Avfallsdeklarering.no)')}</label>
          <input id="j-decl" inputMode="numeric" value={j.decl} onChange={e => set({ decl: e.target.value })} />
        </div>
      )}
    </>
  );
}

/** Spør hva som ble hentet når sjåføren trykker «Ferdig her» uten å ha valgt masse */
function FinishDialog({ j, onClose, onFinish }: { j: Job; onClose: () => void; onFinish: (j: Job) => void }) {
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
          <button className="btn finish" onClick={() => onFinish(draft)}>
            {needsDepot(draft) ? tr('Legg i tanken') : tr('Ferdig')}
          </button>
        </>
      }
    >
      <p className="note">{tr('Kan stå tomt – du kan fylle ut senere.')}</p>
      <MassFields j={draft} set={p => setDraft(d => ({ ...d, ...p }))} />
    </Modal>
  );
}

/** Lever én eller flere jobber fra tanken på mottak – én kjøreseddel for hele lasset */
function DeliverDialog({ tank, onClose, onDone }: { tank: Job[]; onClose: () => void; onDone?: () => void }) {
  const [picked, setPicked] = useState(() => new Set(tank.map(j => j.id)));
  const [depot, setDepot] = useState(() => (config.depots.includes(read(DEPOT_KEY)) ? read(DEPOT_KEY) : ''));
  const [ticket, setTicket] = useState('');
  const [time, setTime] = useState(nowHHMM());
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const chosen = tank.filter(j => picked.has(j.id));

  const addPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const added: string[] = [];
      for (const f of files) added.push(await shrink(f, PHOTO_PROFILE.ticket));
      setPhotos(p => [...p, ...added]);
    } catch {
      toast(tr('Bildet kunne ikke leses. Velg et JPG- eller PNG-bilde.'));
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    closeJobs(chosen, { depot, time, ticket, photos });
    write(DEPOT_KEY, depot);
    toast(chosen.length > 1 ? tr('Levert! {n} jobber er ferdige, og rapportene er klare.', { n: chosen.length }) : tr('Levert! Jobben er ferdig, og rapporten er klar.'));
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
            {tr('Levert')}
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
                  {trd(j.massType) || trd(j.service)} · {fmtAmount(j)}
                </small>
              </span>
            </label>
          ))}
        </div>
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
          {busy ? tr('Behandler bilde …') : tr('Ta bilde av kjøreseddelen')}
          <input type="file" accept="image/*" capture="environment" onChange={addPhoto} />
        </label>
      </div>
    </Modal>
  );
}

function PhotoField({ j, k, label }: { j: Job; k: 'ticketPhotos' | 'jobPhotos'; label: string }) {
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const add = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    try {
      const added: string[] = [];
      for (const f of files) added.push(await shrink(f, k === 'ticketPhotos' ? PHOTO_PROFILE.ticket : PHOTO_PROFILE.job));
      updateJob(j.id, { [k]: [...j[k], ...added] }, true);
      toast(tr('Bildet er lagt ved jobben.'));
    } catch {
      toast(tr('Bildet kunne ikke leses. Velg et JPG- eller PNG-bilde.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="photofield">
      <span className="flabel">{label}</span>
      <Thumbs job={j} refs={j[k]} onOpen={setZoom} onRemove={j.status === 'ferdig' ? undefined : i => updateJob(j.id, { [k]: j[k].filter((_, n) => n !== i) }, true)} />
      {j.status !== 'ferdig' && (
        <label className={cx('upl', busy && 'busy')}>
          {busy ? tr('Behandler bilde …') : j[k].length ? tr('+ Legg til flere') : tr('Ta eller velg bilde')}
          <input type="file" accept="image/*" capture="environment" multiple onChange={add} />
        </label>
      )}
      {zoom && <Lightbox src={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

