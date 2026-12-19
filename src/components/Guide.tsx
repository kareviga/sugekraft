import { loginDemo } from '../lib/auth';
import { isLive } from '../lib/mode';
import { hideTour, useTour, type TourKey } from '../lib/tour';
import type { View } from '../types';
import { cx } from '../lib/utils';
import { Icon } from './Icon';
import { tr } from '../i18n';

/*
 * «Kom i gang» i demoen: fem oppgaver som viser hele flyten fra bestilling til rapport.
 * Hukes av automatisk når de er gjort.
 */

export function Guide({ go }: { go: (v: View) => void }) {
  const tour = useTour();
  if (isLive() || tour.hidden) return null;
  const tasks: [TourKey, string, string, () => void][] = [
    ['godta', tr('Godta den nye bestillingen'), tr('Under «Trenger deg» – kunden får beskjed med en gang.'), () => document.getElementById('trenger')?.scrollIntoView({ behavior: 'smooth' })],
    ['fordel', tr('Gi en jobb til en sjåfør'), tr('Ett trykk på navnet. Jobben havner i sjåførens runde.'), () => document.getElementById('trenger')?.scrollIntoView({ behavior: 'smooth' })],
    ['sjafor', tr('Kjør en jobb som sjåfør'), tr('Trykk «På vei», «På stedet» og «Ferdig her» på mobilen.'), () => go('sjafor')],
    ['kunde', tr('Se hva kunden ser'), tr('Varsler og sporing av jobben – helt automatisk.'), () => loginDemo('client')],
    ['rapport', tr('Last ned en rapport'), tr('PDF med tider, masser, mottak og bilder.'), () => go('rapporter')],
  ];
  const n = tasks.filter(t => tour.done.includes(t[0])).length;
  const all = n === tasks.length;
  return (
    <section className={cx('card guide', all && 'alldone')}>
      <header className="guide-head">
        <span className="guide-ic">
          <Icon name="spark" size={20} />
        </span>
        <div>
          <h3>{all ? tr('Du har prøvd hele flyten!') : tr('Kom i gang – prøv hele flyten på et par minutter')}</h3>
          <small className="muted">
            {all ? tr('Fra bestilling til rapport, med kunden oppdatert hele veien.') : tr('{a} av {b} gjort. Oppgavene hukes av automatisk.', { a: n, b: tasks.length })}
          </small>
        </div>
        <button className="link small" onClick={() => hideTour()}>
          {tr('Skjul')}
        </button>
      </header>
      <div className="bar">
        <i style={{ width: `${(n / tasks.length) * 100}%` }} />
      </div>
      <ol className="guide-list">
        {tasks.map(([k, title, text, run], i) => {
          const ok = tour.done.includes(k);
          return (
            <li key={k} className={cx(ok && 'ok')}>
              <span className="gl-no">{ok ? <Icon name="check" size={14} /> : i + 1}</span>
              <span className="gl-text">
                <b>{title}</b>
                <small>{text}</small>
              </span>
              {!ok && (
                <button className="btn small alt" onClick={run}>
                  {tr('Vis meg')}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
