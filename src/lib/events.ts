import { config, type NotifyKey } from '../config';
import { getSettings } from '../store';
import type { Job, StepKey } from '../types';
import { stepLabel } from './steps';
import { dayOffset, driver, relDay } from './utils';
import { tr, trd } from '../i18n';

/*
 * Alt som skjer med en jobb, som en logg: bestilt, godkjent, planlagt, på vei, på stedet, utført,
 * levert og ferdig. Loggen bygges av feltene på jobben, så den virker likt i demo og med database.
 *
 * Kundevarsler: hendelsene firmaet har slått på under Oppsett, sendes automatisk til kunden.
 * I demoen vises varslene i kundeportalen (SMS/e-post kobles på ved oppstart).
 */

export type EventKey = StepKey | 'bestilt';

export interface JobEvent {
  key: EventKey;
  job: Job;
  date: string;
  time: string;
  /** Sorterbar «YYYY-MM-DD HH:MM» */
  at: string;
  /** Hvem som registrerte: «Kontoret», sjåførens navn eller «Kunden» */
  by: string;
  /** Kort navn, f.eks. «På vei» */
  label: string;
  /** Setning til kontoret, f.eks. «Kari er på vei til Nordbygg Anlegg AS» */
  text: string;
  /** Beskjeden kunden får, eller null når kunden ikke får beskjed om dette */
  cust: string | null;
  comment: string;
}

/** Får kunden beskjed om denne hendelsen? */
export function notifies(j: Job, key: EventKey): boolean {
  if (!j.clientId && !j.phone) return false;
  if (key === 'bestilt') return j.orderedBy === 'kunde';
  if (key === 'avvist') return true;
  return key in config.settings.notify && getSettings().notify[key as NotifyKey];
}

export const CHANNEL_LABEL = { sms: 'SMS', epost: 'E-post', begge: 'SMS og e-post' } as const;
export const channelLabel = () => tr(CHANNEL_LABEL[getSettings().channel]);

const first = (name: string) => name.split(' ')[0];
/** Sjåføren på jobben, også for kunder som ikke ser sjåførlisten */
const driverOf = (j: Job) => j.steps.planlagt?.who || j.driverName || driver(j.driver)?.name || '';

export function jobEvents(j: Job): JobEvent[] {
  const out: JobEvent[] = [];
  const n = first(driverOf(j)) || tr('Sjåføren');
  const c = j.customer;
  const where = j.address || j.place;
  const push = (key: EventKey, date: string, time: string, by: string, text: string, cust: string, comment = '', notifyAs: EventKey = key) =>
    out.push({ key, job: j, date, time, at: `${date} ${time}`, by, label: key === 'bestilt' ? tr('Bestilt') : stepLabel(key), text, cust: notifies(j, notifyAs) ? cust : null, comment });
  const byName = (b?: string) => (!b || b === 'kontor' ? tr('Kontoret') : b);

  if (j.orderedAt) {
    const [d, t] = j.orderedAt.split(' ');
    const web = j.orderedBy === 'kunde';
    push(
      'bestilt',
      d,
      t || '',
      web ? tr('Kunden') : tr('Kontoret'),
      web ? tr('{c} har sendt en bestilling', { c }) : tr('Jobben for {c} er lagt inn', { c }),
      tr('Vi har mottatt bestillingen din: {s}, {a}. Du får beskjed når den er godkjent.', { s: trd(j.service), a: where }),
    );
  }
  const st = j.steps;
  const at = (k: StepKey) => st[k]!.date || j.date;
  const ev = (k: StepKey, text: string, cust: string, notifyAs: EventKey = k) =>
    st[k] && push(k, at(k), st[k]!.time, byName(st[k]!.by), text, cust, st[k]!.comment, notifyAs);

  ev('godkjent', tr('Bestillingen fra {c} er godkjent', { c }), tr('Bestillingen er godkjent: {s} {d}.', { s: trd(j.service), d: relDay(j.date).toLowerCase() }));
  ev('avvist', tr('Bestillingen fra {c} er avvist', { c }), tr('Bestillingen kunne dessverre ikke tas: «{r}»', { r: j.requestNote || st.avvist?.comment || '' }));
  if (st.planlagt) {
    const who = first(st.planlagt.who || driverOf(j));
    ev(
      'planlagt',
      tr('{n} er satt på jobben for {c}', { n: who || tr('Sjåfør'), c }),
      tr('Jobben er planlagt {d}{t}. Sjåfør: {n}.', { d: relDay(j.date).toLowerCase(), t: j.time ? ` ${tr('kl.')} ${j.time}` : '', n: st.planlagt.who || who }),
    );
  }
  ev('kjoring', tr('{n} er på vei til {c}', { n, c }), tr('{n} er på vei til {a}.', { n, a: where }));
  ev('ankommet', tr('{n} er på stedet hos {c}', { n, c }), tr('{n} er fremme og har startet jobben.', { n }));
  ev('arbeid', tr('{n} startet arbeidet hos {c}', { n, c }), '');
  ev('fullfort', tr('{n} er ferdig hos {c}', { n, c }), tr('Jobben på {a} er utført.', { a: where }));
  ev('kjortFra', tr('{n} kjørte fra {c}', { n, c }), '');
  const report = tr('Rapporten for {s} er klar. Du kan laste den ned her.', { s: trd(j.service) });
  // levert og ferdig samtidig (vanlig ved levering på mottak): én linje i loggen
  const together = st.deponi && st.ferdig && st.deponi.time === st.ferdig.time && at('deponi') === at('ferdig');
  const depot = trd(j.disposal) || tr('mottak');
  if (together) ev('deponi', tr('Massene fra {c} er levert på {d}. Jobben er ferdig.', { c, d: depot }), report, 'ferdig');
  else {
    ev('deponi', tr('Massene fra {c} er levert på {d}', { c, d: depot }), '');
    ev('ferdig', tr('Jobben for {c} er ferdig', { c }), report);
  }

  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/** Alle hendelser på jobbene, nyeste først */
export const allEvents = (jobs: Job[]) =>
  jobs
    .flatMap(jobEvents)
    .sort((a, b) => b.at.localeCompare(a.at));

/** Dagens hendelser på tvers av jobbene, nyeste først */
export const todayEvents = (jobs: Job[]) => allEvents(jobs).filter(e => e.date === dayOffset(0));

/** Beskjedene en kunde har fått, nyeste først */
export const customerFeed = (jobs: Job[]) => allEvents(jobs).filter(e => e.cust);

/** Kundens «sist lest» (per nettleser) */
const SEEN = (clientId: string) => `${config.storageKey}-lest-${clientId}`;
export function lastSeen(clientId: string) {
  try {
    return localStorage.getItem(SEEN(clientId)) ?? '';
  } catch {
    return '';
  }
}
export function markSeen(clientId: string, at: string) {
  try {
    localStorage.setItem(SEEN(clientId), at);
  } catch {
    /* ignorer */
  }
}
