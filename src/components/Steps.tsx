import { useState } from 'react';
import { updateJob } from '../store';
import { stepLabel, stepsFor, stepSideEffects, stepUndoEffects } from '../lib/steps';
import { toast } from '../lib/toast';
import { nowHHMM } from '../lib/utils';
import type { Job, StepKey } from '../types';
import { Modal } from './ui';
import { tr, trd } from '../i18n';

/** Tidslinje med det som er registrert på jobben (kontor, kunde, rapporter). */
export function StepTimeline({ j }: { j: Job }) {
  const list = stepsFor(j);
  if (!list.length) return <p className="note">{tr('Ikke startet ennå.')}</p>;
  return (
    <ol className="tl">
      {list.map(s => {
        const st = j.steps[s.key]!;
        return (
          <li key={s.key}>
            <span className="tl-time">{st.time}</span>
            <span className="tl-body">
              <b>{s.label}</b>
              {s.key === 'deponi' && j.disposal && <small>{trd(j.disposal)}</small>}
              {st.comment && <small className="muted">«{st.comment}»</small>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Endre tidspunkt eller angre et punkt (sjåføren). */
export function StepEdit({ j, k, onClose }: { j: Job; k: StepKey; onClose: () => void }) {
  const cur = j.steps[k];
  const [time, setTime] = useState(cur?.time ?? nowHHMM());
  const [comment, setComment] = useState(cur?.comment ?? '');
  const label = stepLabel(k);
  const save = () => {
    updateJob(j.id, { steps: { ...j.steps, [k]: { time, comment: comment.trim() } }, ...stepSideEffects(k, time) }, true);
    onClose();
  };
  const undo = () => {
    const steps = { ...j.steps };
    delete steps[k];
    updateJob(j.id, { steps, ...stepUndoEffects(k) }, true);
    toast(tr('«{s}» er angret.', { s: label }));
    onClose();
  };
  return (
    <Modal
      title={label}
      onClose={onClose}
      footer={
        <>
          {cur && (
            <button className="link warnlink reopen" onClick={undo}>
              {tr('Angre')}
            </button>
          )}
          <button className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button className="btn" onClick={save} disabled={!time}>
            {tr('Lagre')}
          </button>
        </>
      }
    >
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
