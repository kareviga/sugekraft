import type { Job } from '../types';
import { stage } from './steps';
import { driver, relDay } from './utils';
import { tr } from '../i18n';

export type Tone = 'wait' | 'no' | 'ok' | 'plan' | 'run' | 'done';

/** Status slik kunden ser den i portalen. */
export function clientStatus(j: Job): { label: string; tone: Tone; detail: string } {
  if (j.request === 'venter') return { label: tr('Venter på godkjenning'), tone: 'wait', detail: tr('Bestillingen er mottatt og blir behandlet.') };
  if (j.request === 'avvist') return { label: tr('Avvist'), tone: 'no', detail: j.requestNote || tr('Bestillingen kunne ikke tas.') };
  const who = (j.steps.planlagt?.who || j.driverName || driver(j.driver)?.name || '').split(' ')[0] || tr('Sjåføren');
  switch (stage(j)) {
    case 'ferdig':
      return { label: tr('Utført'), tone: 'done', detail: tr('Jobben er utført. Rapporten er klar.') };
    case 'itanken':
      return { label: tr('Utført'), tone: 'done', detail: tr('Jobben er utført på stedet {t}.', { t: j.steps.fullfort!.time }) };
    case 'pastedet':
      return { label: tr('Pågår'), tone: 'run', detail: tr('{d} er på stedet nå.', { d: who }) };
    case 'pavei':
      return { label: tr('På vei'), tone: 'run', detail: tr('{d} er på vei til dere.', { d: who }) };
    case 'planlagt':
      return { label: tr('Planlagt'), tone: 'plan', detail: tr('{d} kommer {w}{t}.', { d: who, w: relDay(j.date).toLowerCase(), t: j.time ? ` ${tr('kl.')} ${j.time}` : '' }) };
    default:
      return { label: tr('Bekreftet'), tone: 'ok', detail: tr('Bestillingen er godkjent og blir planlagt.') };
  }
}
