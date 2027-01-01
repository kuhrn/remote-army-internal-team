import { useState, type ReactNode } from 'react';
import { Modal } from '../ui';

/** Asks before something that can't be undone with one click. Starts on Cancel, so Enter alone never does it. */
export function Sure({ title, yes, no = 'Cancel', danger, onYes, onClose, children }: { title: string; yes: string; no?: string; danger?: boolean; onYes: () => unknown; onClose: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  return <Modal title={title} onClose={onClose}><div className="stack">{children}<div className="row-end"><button type="button" className="btn btn-ghost" autoFocus onClick={onClose}>{no}</button><button type="button" className={`btn ${danger ? 'btn-ghost danger' : 'btn-primary'}`} disabled={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); }}>{yes}</button></div></div></Modal>;
}

/** A form's dialog: when something was typed, closing it (✕, Esc, Cancel or a click outside) asks first. */
export function FormModal({ title, changed, onClose, children }: { title: string; changed: boolean; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const [ask, setAsk] = useState(false);
  const close = () => (changed ? setAsk(true) : onClose());
  return (
    <>
      <Modal title={title} wide onClose={close}>{children(close)}</Modal>
      {ask && <Sure title="Close without saving?" yes="Close without saving" no="Keep editing" danger onClose={() => setAsk(false)} onYes={onClose}><p>What you typed here will be lost.</p></Sure>}
    </>
  );
}
