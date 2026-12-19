import type { Job, StepKey } from '../types';
import { config } from '../config';
import { tr } from '../i18n';

/*
 * Fremdrift for en jobb. Sjåføren – eller kontoret på vegne av sjåføren – registrerer
 *
 *   På vei · På stedet · Ferdig på stedet · Levert på mottak · Ferdig
 *
 * med ett trykk, i hvilken rekkefølge som helst. Tidene kan endres og angres.
 * Jobber med masser som skal leveres havner «i tanken» når de er ferdige på stedet, og blir
 * ferdige når lasset leveres (flere jobber kan leveres samlet). Jobber uten masser blir ferdige
 * med en gang. Kontorets hendelser (godkjent, planlagt …) ligger i lib/events.ts.
 */

export interface StepDef {
  key: StepKey;
  readonly label: string;
}

const def = (key: StepKey, no: string): StepDef => ({
  key,
  get label() {
    return tr(no);
  },
});

/** Alle hendelser med navn */
const ALL: StepDef[] = [
  def('godkjent', 'Bestilling godkjent'),
  def('avvist', 'Bestilling avvist'),
  def('planlagt', 'Planlagt'),
  def('kjoring', 'På vei'),
  def('ankommet', 'På stedet'),
  def('arbeid', 'Startet arbeid'),
  def('fullfort', 'Ferdig på stedet'),
  def('kjortFra', 'Kjørt fra stedet'),
  def('deponi', 'Levert på mottak'),
  def('ferdig', 'Ferdig'),
];
export const stepLabel = (k: StepKey) => ALL.find(s => s.key === k)!.label;

/** Punktene fra utførelsen, i visningsrekkefølge (rapport og tidslinje) */
export const STEPS: StepDef[] = ALL.filter(s => !['godkjent', 'avvist', 'planlagt'].includes(s.key));

/** De tre punktene sjåføren trykker på ute hos kunden */
export const FIELD_STEPS: StepKey[] = ['kjoring', 'ankommet', 'fullfort'];

const noMass = (j: Job) => !!config.massTypes.find(m => m.name === j.massType)?.noMass;

/** Skal massene leveres på mottak? (masse er valgt og er ikke «ingen masse») */
export const needsDepot = (j: Job) => !!j.massType && !noMass(j);

/** Registrerte punkter fra utførelsen, i rekkefølge */
export const stepsFor = (j: Job) => STEPS.filter(s => j.steps[s.key]);
export const lastStep = (j: Job) => [...stepsFor(j)].reverse()[0];

/** Sjåføren har startet (på vei, på stedet eller ferdig på stedet) */
export const underway = (j: Job) => j.status === 'aktiv' && !!(j.steps.kjoring || j.steps.ankommet || j.steps.arbeid || j.steps.fullfort);

/** Ferdig på stedet, massene ligger i bilen og venter på levering */
export const inTank = (j: Job) => j.status === 'aktiv' && !!j.steps.fullfort;

export type Stage = 'ny' | 'planlagt' | 'pavei' | 'pastedet' | 'itanken' | 'ferdig';
export const STAGE_LABEL: Record<Stage, string> = {
  ny: 'Ikke fordelt',
  planlagt: 'Planlagt',
  pavei: 'På vei',
  pastedet: 'På stedet',
  itanken: 'I tanken',
  ferdig: 'Ferdig',
};

/** Hvor langt jobben har kommet akkurat nå */
export function stage(j: Job): Stage {
  if (j.status === 'ferdig') return 'ferdig';
  if (j.status === 'kommende') return 'ny';
  if (j.steps.fullfort) return 'itanken';
  if (j.steps.ankommet || j.steps.arbeid) return 'pastedet';
  if (j.steps.kjoring) return 'pavei';
  return 'planlagt';
}

/** Kort tekst om hvor langt jobben har kommet, f.eks. «På stedet 08:40» */
export function progress(j: Job): string {
  const l = lastStep(j);
  return l ? `${l.label} ${j.steps[l.key]!.time}` : tr('Ikke startet');
}

/** Felt som følger med punktene: arbeidstiden regnes fra «På stedet» til «Ferdig på stedet» */
export function stepSideEffects(key: StepKey, time: string): Partial<Job> {
  if (key === 'ankommet' || key === 'arbeid') return { start: time };
  if (key === 'fullfort') return { end: time };
  return {};
}
export function stepUndoEffects(key: StepKey): Partial<Job> {
  if (key === 'ankommet' || key === 'arbeid') return { start: '' };
  if (key === 'fullfort') return { end: '' };
  return {};
}

const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
/** Total tid fra første til siste punkt i utførelsen, i timer */
export function totalHours(j: Job) {
  const s = stepsFor(j);
  const a = s[0] && j.steps[s[0].key]!.time;
  const b = s.length > 1 && j.steps[s[s.length - 1].key]!.time;
  if (!a || !b) return 0;
  let d = toMin(b) - toMin(a);
  if (d < 0) d += 1440;
  return d / 60;
}

/** Forslag til masse ut fra oppdragstypen (kan endres) */
const GUESS: [RegExp, string][] = [
  [/septik/i, 'Septikslam'],
  [/tett tank/i, 'Avløpsvann (tett tank)'],
  [/oljeutskiller/i, 'Oljeholdig slam (oljeutskiller)'],
  [/fettutskiller/i, 'Innhold fettutskiller'],
  [/sandfang/i, 'Innhold sandfang'],
  [/spillolje/i, 'Spillolje'],
  [/farlig/i, 'Annet farlig avfall'],
  [/vakuumgraving/i, 'Gravemasser'],
  [/pukk/i, 'Pukk'],
  [/spyling|inspeksjon|tining/i, 'Ingen masse (kun spyling/inspeksjon)'],
];
export function guessMass(service: string): string {
  const hit = GUESS.find(([re]) => re.test(service))?.[1];
  return hit && config.massTypes.some(m => m.name === hit) ? hit : '';
}
