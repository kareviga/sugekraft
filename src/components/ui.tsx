import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { config } from '../config';
import { onToast, type ToastAction } from '../lib/toast';
import { photoSrc } from '../lib/photos';
import { stage, STAGE_LABEL } from '../lib/steps';
import type { Job, Status } from '../types';
import { tr } from '../i18n';

/** Hvor langt jobben har kommet: Ikke fordelt, Planlagt, På vei, På stedet, I tanken, Ferdig */
export function StagePill({ j }: { j: Job }) {
  if (j.request === 'venter') return <span className="chip wait">{tr('Ny bestilling')}</span>;
  const s = stage(j);
  return <span className={`chip ${s}`}>{tr(STAGE_LABEL[s])}</span>;
}

/** Runde initialer for en person */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const ini = name
    .split(/\s+/)
    .map(w => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden="true">
      {ini}
    </span>
  );
}

export function Mark({ status }: { status: Status }) {
  return <i className={`mark ${status}`} aria-hidden="true" />;
}

export function Modal({
  title,
  onClose,
  children,
  wide,
  footer,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    const first = ref.current?.querySelector<HTMLElement>('input,select,textarea,button:not(.x)');
    first?.focus();
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="ov" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={`dlg${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" ref={ref}>
        <div className="dlghead">
          <h2>{title}</h2>
          <button className="x" type="button" aria-label={tr('Lukk')} onClick={onClose}>
            ×
          </button>
        </div>
        <div className="dlgbody">{children}</div>
        {footer && <div className="dlgfoot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Confirm({
  title,
  text,
  ok,
  danger,
  onOk,
  onClose,
}: {
  title: string;
  text: ReactNode;
  ok: string;
  danger?: boolean;
  onOk: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn alt" onClick={onClose}>
            {tr('Avbryt')}
          </button>
          <button
            className={`btn${danger ? ' danger' : ''}`}
            onClick={() => {
              onOk();
              onClose();
            }}
          >
            {ok}
          </button>
        </>
      }
    >
      <p style={{ margin: 0 }}>{text}</p>
    </Modal>
  );
}

export function Toasts() {
  const [msg, setMsg] = useState('');
  const [action, setAction] = useState<ToastAction | null>(null);
  useEffect(() => {
    let t = 0;
    return onToast((m, a) => {
      setMsg(m);
      setAction(a ?? null);
      clearTimeout(t);
      t = window.setTimeout(() => {
        setMsg('');
        setAction(null);
      }, a ? 7000 : 3800);
    });
  }, []);
  return (
    <div id="toast" role="status" aria-live="polite" className={msg ? '' : 'empty'}>
      {msg}
      {action && (
        <button
          className="toastbtn"
          onClick={() => {
            action.run();
            setMsg('');
            setAction(null);
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}

export function Thumbs({ job, refs, onRemove, onOpen }: { job: Job; refs: string[]; onRemove?: (i: number) => void; onOpen?: (src: string) => void }) {
  if (!refs.length) return null;
  return (
    <div className="thumbs">
      {refs.map((r, i) => (
        <div className="thumb" key={i + r.slice(-24)}>
          <img src={photoSrc(r, job)} alt={tr('Bilde {n}', { n: i + 1 })} onClick={() => onOpen?.(photoSrc(r, job))} style={onOpen ? { cursor: 'zoom-in' } : undefined} />
          {onRemove && (
            <button type="button" aria-label={tr('Fjern bilde {n}', { n: i + 1 })} onClick={() => onRemove(i)}>
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [onClose]);
  return createPortal(
    <div className="ov lightbox" onClick={onClose} role="dialog" aria-label={tr('Bilde')}>
      <img src={src} alt={tr('Forstørret bilde')} />
    </div>,
    document.body,
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  const [bad, setBad] = useState(!config.logo);
  if (bad) {
    const ini = config.company.name
      .split(/\s+/)
      .filter(w => !/^(AS|ASA|DA|ANS|SA)$/i.test(w))
      .map(w => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return (
      <span className="logo-ini" style={{ width: size, height: size, fontSize: size * 0.45 }}>
        {ini}
      </span>
    );
  }
  return <img className="logo" src={config.logo} alt="" style={{ height: size }} onError={() => setBad(true)} />;
}

/** Utvidbar seksjon: tittel alltid synlig, innholdet vises når man trykker. */
export function More({ title, hint, open, children }: { title: string; hint?: ReactNode; open?: boolean; children: ReactNode }) {
  // innholdet bygges først når seksjonen åpnes (kart trenger synlig størrelse)
  const [shown, setShown] = useState(!!open);
  return (
    <details className="more" open={open} onToggle={e => setShown(e.currentTarget.open)}>
      <summary>
        <span>{title}</span>
        {hint != null && hint !== '' && <small>{hint}</small>}
      </summary>
      {shown && <div className="more-body">{children}</div>}
    </details>
  );
}

/**
 * Felles sideramme: samme bredde, marger og overskrift på alle sider.
 * title til venstre med en kort forklaring under, knapper (actions) til høyre.
 */
export function Page({ title, sub, actions, className, children }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`page${className ? ` ${className}` : ''}`}>
      <header className="page-head">
        <div className="ph-text">
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
        </div>
        {actions && <div className="ph-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
