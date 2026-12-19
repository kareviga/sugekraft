import { updateJob } from '../store';
import type { Job, Step, StepKey } from '../types';
import { notifies, type EventKey } from './events';
import { guessMass, needsDepot, stepLabel, stepSideEffects, stepUndoEffects } from './steps';
import { toast } from './toast';
import { tourDone } from './tour';
import { dayOffset, driver, nowHHMM } from './utils';
import { tr } from '../i18n';

/*
 * Det som skjer når noen registrerer fremdrift på en jobb – sjåføren ute, eller kontoret
 * på vegne av sjåføren. «by» er sjåførens navn eller «kontor», og vises i jobbens logg.
 * Kunden får beskjed automatisk om hendelsene firmaet har slått på (lib/events.ts).
 */

export type Actor = string;
export const OFFICE: Actor = 'kontor';

const stamp = (by: Actor, time = nowHHMM(), comment = ''): Step => ({ time, comment, date: dayOffset(0), by });
const done = (by: Actor) => by !== OFFICE && tourDone('sjafor');

/** « Kunden har fått beskjed.» når kunden varsles om hendelsen */
export const told = (j: Job, k: EventKey) => (notifies(j, k) ? ` ${tr('Kunden har fått beskjed.')}` : '');

/** Registrer På vei / På stedet nå */
export function registerStep(j: Job, key: StepKey, by: Actor) {
  const s = stamp(by);
  const patch: Partial<Job> = { steps: { ...j.steps, [key]: s }, ...stepSideEffects(key, s.time) };
  if (key === 'ankommet' && !j.massType) patch.massType = guessMass(j.service);
  updateJob(j.id, patch, true);
  done(by);
  toast(`${stepLabel(key)} ${s.time}.${told(j, key)}`);
}

export function editStep(j: Job, key: StepKey, time: string, comment: string) {
  const cur = j.steps[key];
  updateJob(j.id, { steps: { ...j.steps, [key]: { ...cur, time, comment } }, ...stepSideEffects(key, time) }, true);
}

export function undoStep(j: Job, key: StepKey) {
  const steps = { ...j.steps };
  delete steps[key];
  updateJob(j.id, { steps, ...stepUndoEffects(key) }, true);
  toast(tr('«{s}» er angret.', { s: stepLabel(key) }));
}

export interface Delivery {
  depot: string;
  time: string;
  ticket: string;
  photos: string[];
}

/** Avslutt jobber: levert på mottak (d) eller uten levering. extra legges på hver jobb. */
export function closeJobs(list: Job[], by: Actor, d?: Delivery, extra: Partial<Job> = {}) {
  const time = d?.time ?? nowHHMM();
  list.forEach(j => {
    const steps = { ...j.steps, ...extra.steps, ...(d ? { deponi: stamp(by, time) } : {}), ferdig: stamp(by, time) };
    updateJob(
      j.id,
      {
        ...extra,
        steps,
        ...(d ? { disposal: d.depot, ticketNo: d.ticket.trim() || j.ticketNo, ticketPhotos: [...j.ticketPhotos, ...d.photos] } : {}),
        status: 'ferdig',
        closedAt: dayOffset(0),
        driverName: driver(j.driver)?.name || j.driverName || '',
      },
      true,
    );
  });
  done(by);
}

/** «Ferdig her»: i tanken når massene skal leveres, ellers er jobben ferdig med en gang */
export function finishHere(j: Job, by: Actor, patch: Partial<Job> = {}) {
  const job = { ...j, ...patch };
  const s = job.steps.fullfort ?? stamp(by);
  const steps = { ...job.steps, fullfort: s };
  if (needsDepot(job)) {
    updateJob(j.id, { ...patch, steps, end: s.time }, true);
    done(by);
    toast(tr('Lagt i tanken. Lever når det passer – flere jobber kan leveres samlet.') + told(j, 'fullfort'));
  } else {
    closeJobs([job], by, undefined, { ...patch, steps, end: s.time });
    toast(tr('Ferdig! Rapporten er klar.') + told(j, 'ferdig'));
  }
}

/** Lever ett eller flere lass fra tanken på mottak – alle jobbene blir ferdige */
export function deliver(list: Job[], d: Delivery, by: Actor) {
  closeJobs(list, by, d);
  const msg = list.length > 1 ? tr('Levert! {n} jobber er ferdige, og rapportene er klare.', { n: list.length }) : tr('Levert! Jobben er ferdig, og rapporten er klar.');
  toast(msg + (list.some(j => notifies(j, 'ferdig')) ? ` ${tr('Kundene har fått beskjed.')}` : ''));
}

/** Åpne en ferdig jobb igjen (for retting) */
export function reopenJob(j: Job) {
  const steps = { ...j.steps };
  delete steps.ferdig;
  updateJob(j.id, { status: 'aktiv', closedAt: '', steps }, true);
  toast(tr('{id} er åpnet igjen.', { id: j.no }));
}
