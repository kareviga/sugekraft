import type { JobEvent } from '../lib/events';
import { channelLabel } from '../lib/events';
import type { Job } from '../types';
import { cx, dayOffset, relDay } from '../lib/utils';
import { Icon } from './Icon';
import { tr, trd } from '../i18n';

const when = (date: string, time: string) => (date === dayOffset(0) ? time : `${relDay(date)} ${time}`);

/**
 * Logg over hendelser. «office»: kontorets tekst, hvem som registrerte og om kunden ble varslet.
 * «customer»: beskjedene kunden har fått.
 */
export function EventList({
  events,
  mode,
  onOpen,
  showJob,
  unreadAfter,
  compact,
}: {
  events: JobEvent[];
  mode: 'office' | 'customer';
  onOpen?: (id: string) => void;
  showJob?: boolean;
  unreadAfter?: string;
  /** Én linje per hendelse (oversikten): bare tid, tekst og en bjelle når kunden fikk beskjed */
  compact?: boolean;
}) {
  if (!events.length) return <p className="note">{mode === 'customer' ? tr('Ingen varsler ennå.') : tr('Ingenting har skjedd ennå.')}</p>;
  return (
    <ol className={cx('feed', mode, compact && 'compact')}>
      {events.map(e => {
        const body = compact ? (
          <span className="fd-text">
            {mode === 'customer' ? e.cust : e.text}
            {mode === 'office' && e.cust && (
              <span className="told" title={tr('Kunden fikk beskjed')} aria-label={tr('Kunden fikk beskjed')}>
                {' '}
                <Icon name="bell" size={13} />
              </span>
            )}
          </span>
        ) : (
          <>
            <span className="fd-text">{mode === 'customer' ? e.cust : e.text}</span>
            <small>
              {showJob && mode === 'customer' && <>{trd(e.job.service)} · </>}
              {mode === 'office' && e.by && <>{e.by}</>}
              {mode === 'office' && e.cust && (
                <span className="told" title={e.cust}>
                  <Icon name="bell" size={12} /> {tr('Kunden varslet')}
                </span>
              )}
              {mode === 'customer' && e.key !== 'bestilt' && <span className="told">{channelLabel()}</span>}
              {e.comment && mode === 'office' && <span className="muted"> · «{e.comment}»</span>}
            </small>
          </>
        );
        return (
          <li key={`${e.job.id}-${e.key}`} className={cx(unreadAfter !== undefined && e.at > unreadAfter && 'unread')}>
            <span className="fd-time">{when(e.date, e.time)}</span>
            <span className={cx('fd-dot', e.key)} aria-hidden="true" />
            {onOpen ? (
              <button className="fd-body" onClick={() => onOpen(e.job.id)}>
                {body}
              </button>
            ) : (
              <span className="fd-body">{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Kundens sporing: Mottatt → Planlagt → På vei → Utført → Rapport klar */
export function Tracker({ j }: { j: Job }) {
  const s = j.steps;
  const ordered = j.orderedAt.split(' ');
  const t = (k: keyof Job['steps']) => (s[k] ? when(s[k]!.date || j.date, s[k]!.time) : '');
  const steps: [string, boolean, string][] = [
    [j.request === 'venter' ? tr('Mottatt') : tr('Bekreftet'), true, s.godkjent ? t('godkjent') : ordered[1] ? when(ordered[0], ordered[1]) : ''],
    [tr('Planlagt'), !!j.driver || j.status === 'ferdig', t('planlagt')],
    [tr('På vei'), !!(s.kjoring || s.ankommet || s.fullfort) || j.status === 'ferdig', t('kjoring') || t('ankommet')],
    [tr('Utført'), !!s.fullfort || j.status === 'ferdig', t('fullfort') || t('ferdig')],
    [tr('Rapport klar'), j.status === 'ferdig', t('ferdig')],
  ];
  const cur = steps.map(x => x[1]).lastIndexOf(true);
  return (
    <ol className="tracker">
      {steps.map(([label, done, time], i) => (
        <li key={label} className={cx(done && 'done', i === cur && 'cur')}>
          <span className="tr-dot">{done && <Icon name="check" size={12} />}</span>
          <span className="tr-label">{label}</span>
          <span className="tr-time">{time}</span>
        </li>
      ))}
    </ol>
  );
}
