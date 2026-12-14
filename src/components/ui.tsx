import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Profile } from '../lib/types';

export const LOGO_URL = 'https://remotearmyph.com/wp-content/uploads/2026/02/cropped-REMOTE-ARMY-LOGO.png';

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="logo" style={{ width: size, height: size }}>
      <img src={LOGO_URL} alt="Remote Army" width={size} height={size}
        onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }} />
    </span>
  );
}

export function Progress({ value, tone }: { value: number | null; tone?: 'ok' | 'warn' | 'bad' }) {
  const pct = value == null ? 0 : Math.round(value * 100);
  return (
    <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <span className={tone ? `tone-${tone}` : ''} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Badge({ kind, children }: { kind: 'done' | 'overdue' | 'alert' | 'progress' | 'muted' | 'olive'; children: ReactNode }) {
  return <span className={`badge badge-${kind}`}>{children}</span>;
}

export function Avatar({ p, size = 24 }: { p?: Profile; size?: number }) {
  const name = p?.full_name || p?.email || '?';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join('');
  return <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} title={name}>{initials}</span>;
}

export const firstName = (p?: Profile) => (p?.full_name || p?.email || 'Unassigned').split(' ')[0];

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', onKey);
    if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal glass ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn-icon" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Section({ title, action, children, className = '' }: { title: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card glass ${className}`}>
      <div className="card-head">
        <h3>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
