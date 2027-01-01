import { useState } from 'react';
import { isEmail, type Block } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { fmtWhen } from '../../lib/time';
import { Empty, Modal } from '../ui';
import { Loaded } from '../hiring/common';
import { useLoad } from '../leads/common';
import { count } from './common';

/** People who asked not to be contacted. They can't be added to a campaign, also when they are imported again later. */
export default function Blocked() {
  const { backend, run, person } = useApp();
  const { data, error, reload } = useLoad('blocks', () => backend.blocks());
  const [email, setEmail] = useState(''), [off, setOff] = useState<Block | null>(null), [busy, setBusy] = useState(false);
  const add = async () => {
    const key = email.trim().toLowerCase(); setBusy(true);
    if (await run(async () => { if (!isEmail(key)) throw new Error('Enter one full email address.'); await backend.block({ key, label: key, reason: null }); }, `${key} won’t be contacted again`)) { setEmail(''); reload(); }
    setBusy(false);
  };
  return (
    <div className="stack">
      <p className="muted small">Their follow-ups stop at once and they can’t be added to any campaign. The list keeps the email, so it still works if the lead is deleted or imported again.</p>
      <form className="enrollee-tools camp-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input type="email" required maxLength={320} aria-label="Email address" placeholder="Email address of someone who opted out" value={email} onChange={(e) => setEmail(e.target.value)} /><button className="btn btn-primary btn-sm" disabled={busy}>Add</button>
      </form>
      <Loaded data={data} error={error}>{(list) => (list.length === 0 ? <Empty>Nobody yet.</Empty> : (
        <>
          <p className="muted small">{list.length === 1 ? '1 person' : count(list.length, 'person').replace('persons', 'people')}</p>
          {list.map((b) => (
            <div key={b.key} className="report"><div className="row-between"><div className="camp-who"><strong>{b.label}</strong>{b.key.includes('@') && b.key !== b.label && <span className="muted small"> · {b.key}</span>}
              <div className="muted small">{b.reason && `${b.reason} · `}{b.created_by ? `${person(b.created_by)?.full_name ?? 'Someone'} · ` : ''}{fmtWhen(b.created_at)}</div></div>
              <button className="link small camp-nowrap" aria-label={`Allow contact with ${b.label}`} onClick={() => setOff(b)}>Allow again</button></div></div>
          ))}
        </>
      ))}</Loaded>
      {off && <Modal title="Allow contact again?" onClose={() => setOff(null)}><div className="stack"><p><strong>{off.label}</strong> can be added to campaigns again. Do this only if they said it’s fine. Follow-ups that stopped don’t restart by themselves.</p>
        <div className="row-end"><button className="btn btn-ghost" onClick={() => setOff(null)}>Cancel</button><button className="btn btn-primary" onClick={async () => { if (await run(() => backend.unblock(off.key), 'Can be contacted again')) { setOff(null); reload(); } }}>Allow again</button></div></div></Modal>}
    </div>
  );
}
