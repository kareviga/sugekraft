import { loginDemo } from '../lib/auth';
import { isLive } from '../lib/mode';
import { hideTour, useTour, type TourKey } from '../lib/tour';
import type { View } from '../types';
import { cx } from '../lib/utils';
import { Icon } from './Icon';
import { tr } from '../i18n';

/*
 * «Kom i gang» i demoen: fem små oppgaver som viser hele flyten fra bestilling til rapport.
 * Viser bare neste oppgave, så den tar lite plass. Oppgavene hukes av automatisk.
 */

export function Guide({ go }: { go: (v: View) => void }) {
  const tour = useTour();
  if (isLive() || tour.hidden) return null;
  const toNeeds = () => document.getElementById('trenger')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const tasks: [TourKey, string, () => void][] = [
    ['godta', tr('Godta den nye bestillingen under «Trenger deg»'), toNeeds],
    ['fordel', tr('Gi jobben uten sjåfør til Ola eller Kari'), toNeeds],
    ['sjafor', tr('Åpne Sjåfør og kjør en jobb'), () => go('sjafor')],
    ['kunde', tr('Bytt til Kunde og se varslene'), () => loginDemo('client')],
    ['rapport', tr('Last ned en rapport'), () => go('rapporter')],
  ];
  const n = tasks.filter(t => tour.done.includes(t[0])).length;
  const next = tasks.find(t => !tour.done.includes(t[0]));
  return (
    <section className={cx('guide', !next && 'alldone')}>
      <span className="guide-ic">
        <Icon name={next ? 'spark' : 'check'} size={18} />
      </span>
      <div className="guide-body">
        <span className="guide-top">
          <b>{next ? tr('Kom i gang') : tr('Du har prøvd hele flyten!')}</b>
          <span className="guide-dots" aria-label={tr('{a} av {b} gjort', { a: n, b: tasks.length })}>
            {tasks.map(([k]) => (
              <i key={k} className={cx(tour.done.includes(k) && 'on')} />
            ))}
          </span>
        </span>
        <small>{next ? `${n + 1}. ${next[1]}` : tr('Fra bestilling til rapport, med kunden oppdatert hele veien.')}</small>
      </div>
      {next && (
        <button className="btn small" onClick={next[2]}>
          {tr('Vis meg')}
        </button>
      )}
      <button className="x" aria-label={tr('Skjul')} title={tr('Skjul')} onClick={() => hideTour()}>
        ×
      </button>
    </section>
  );
}
