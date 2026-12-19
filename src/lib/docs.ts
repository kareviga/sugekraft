import type { DocKey } from '../config';
import { getSettings } from '../store';
import type { Job } from '../types';
import { inTank, needsDepot } from './steps';
import { dayOffset, daysBetween, fmtAmount, isHaz, isNoMass } from './utils';
import { tr, trd } from '../i18n';

/*
 * Dokumentasjonen av en jobb, som en sjekkliste. Sjåføren og kontoret kan fylle ut hva som helst,
 * når som helst – ingenting hindrer at jobben avsluttes. Firmaet velger under Oppsett hva som
 * må være med. Det som mangler på ferdige jobber, vises på kontorets oversikt for oppfølging.
 */

export interface DocItem {
  key: DocKey;
  label: string;
  done: boolean;
  /** Firmaet krever dette (Oppsett) */
  required: boolean;
  /** Kort oppsummering av det som er fylt ut */
  value: string;
  /** Fylles naturlig ut senere (f.eks. mottak når lasset leveres) */
  later?: string;
}

export function docItems(j: Job): DocItem[] {
  const req = getSettings().require;
  const out: DocItem[] = [];
  const add = (key: DocKey, label: string, done: boolean, value: string, later?: string) => out.push({ key, label, done, required: req[key], value, later });

  add('tider', tr('Tid på stedet'), !!(j.start && j.end), j.start && j.end ? `${j.start}–${j.end}` : j.start ? tr('Fra {t}', { t: j.start }) : '');
  add(
    'masse',
    tr('Masse og mengde'),
    !!j.massType && (isNoMass(j) || +j.amount > 0),
    j.massType ? (isNoMass(j) ? trd(j.massType) : `${trd(j.massType)} · ${fmtAmount(j)}`) : '',
  );
  add('bilder', tr('Bilder av jobben'), j.jobPhotos.length > 0, j.jobPhotos.length ? tr('{n} bilde(r)', { n: j.jobPhotos.length }) : '');
  if (needsDepot(j) || j.disposal) {
    const later = inTank(j) || j.status !== 'ferdig' ? tr('Når lasset leveres') : undefined;
    add('mottak', tr('Levert på mottak'), !!j.disposal, trd(j.disposal), later);
    add(
      'kjoreseddel',
      tr('Kjøreseddel'),
      !!j.ticketNo.trim() || j.ticketPhotos.length > 0,
      [j.ticketNo && `${tr('nr.')} ${j.ticketNo}`, j.ticketPhotos.length && tr('{n} bilde(r)', { n: j.ticketPhotos.length })].filter(Boolean).join(' · '),
      later,
    );
  }
  if (isHaz(j)) add('deklarasjon', tr('Deklarasjonsnummer'), !!j.decl.trim(), j.decl);
  return out;
}

/** Påkrevde punkter som ikke er fylt ut */
export const docMissing = (j: Job) => docItems(j).filter(d => d.required && !d.done);

/** «4 av 5» for påkrevde punkter */
export function docCount(j: Job) {
  const r = docItems(j).filter(d => d.required);
  return { done: r.filter(d => d.done).length, total: r.length };
}

/** Ferdige jobber som mangler dokumentasjon – så lenge de er ferske nok til å følges opp */
export const FOLLOW_UP_DAYS = 14;
export const needsFollowUp = (jobs: Job[]) =>
  jobs
    .filter(j => j.status === 'ferdig' && daysBetween(j.closedAt || j.date, dayOffset(0)) <= FOLLOW_UP_DAYS)
    .map(j => ({ j, miss: docMissing(j) }))
    .filter(x => x.miss.length);
