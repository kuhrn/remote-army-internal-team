import { useState } from 'react';
import type { InboxInput } from '../lib/types';
import { useApp } from '../lib/context';
import { addDays, fmtDay, today, weekStart } from '../lib/time';
import { Avatar, Empty, Modal, Section } from './ui';

const LABEL_HINTS = ['Staff-MG', 'Staff-KC', 'Staff-CJ', 'Assigned/Carol', 'Assigned/Kai'];

/**
 * Shared hello@ / support@ inbox work by Gmail label (e.g. Staff-MG, Assigned/Carol).
 * Counts are entered or imported by Kern until Gmail is connected.
 */
export default function InboxActivity({ deptId }: { deptId?: string }) {
  const { store, person, isAdmin } = useApp();
  const [ws, setWs] = useState(weekStart(today()));
  const [entering, setEntering] = useState(false);
  const end = addDays(ws, 6);
  const rows = store.inbox.filter((r) => r.date >= ws && r.date <= end && (!deptId || r.department_id === deptId));
  if (deptId && !rows.length && !store.inbox.some((r) => r.department_id === deptId)) return null; // nothing for this department

  const byLabel = new Map<string, { label: string; mailboxes: Set<string>; count: number; owner_id: string | null }>();
  for (const r of rows) {
    const k = r.label.toLowerCase();
    const e = byLabel.get(k) ?? { label: r.label, mailboxes: new Set<string>(), count: 0, owner_id: r.owner_id };
    e.count += r.item_count; e.mailboxes.add(`${r.mailbox}@`);
    byLabel.set(k, e);
  }
  const list = [...byLabel.values()].sort((a, b) => b.count - a.count);
  const total = rows.reduce((s, r) => s + r.item_count, 0);
  const current = ws === weekStart(today());

  return (
    <Section title="Shared inbox (hello@ · support@)" action={isAdmin ? <button className="btn btn-ghost btn-sm" onClick={() => setEntering(true)}>Enter counts</button> : undefined}>
      <div className="row-between wrap">
        <div className="date-nav">
          <button className="btn-icon" onClick={() => setWs(addDays(ws, -7))} aria-label="Previous week">‹</button>
          <span className="small"><strong>{fmtDay(ws)} – {fmtDay(end)}</strong>{current ? ' · this week' : ''}</span>
          <button className="btn-icon" onClick={() => setWs(addDays(ws, 7))} disabled={current} aria-label="Next week">›</button>
        </div>
        <div className="small">Total <strong>{total}</strong></div>
      </div>
      {list.length === 0 ? <Empty>No inbox counts for this week.</Empty> : (
        <ul className="list compact">
          {list.map((e) => {
            const p = person(e.owner_id);
            return (
              <li key={e.label} className="list-row small">
                {p ? <Avatar p={p} size={22} /> : <span className="avatar" style={{ width: 22, height: 22, fontSize: 9 }}>?</span>}
                <span className="grow"><code>{e.label}</code> <span className="muted">· {[...e.mailboxes].join(', ')}{p ? ` · ${p.full_name}` : ''}</span></span>
                <span className="num"><strong>{e.count}</strong></span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted small">Counted by Gmail label: <code>Staff-&lt;initials&gt;</code> and <code>Assigned/&lt;Name&gt;</code> name the person who handled it.{isAdmin ? ' Entered by hand until Gmail is connected.' : ''}</p>
      {entering && <EnterCounts onClose={() => setEntering(false)} />}
    </Section>
  );
}

function EnterCounts({ onClose }: { onClose: () => void }) {
  const { backend, run, store } = useApp();
  const [f, setF] = useState<InboxInput>({ date: today(), mailbox: 'support', label: 'Assigned/Carol', item_count: 0 });
  const [csv, setCsv] = useState('');
  const [err, setErr] = useState('');
  const recent = [...store.inbox].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 8);

  function parseCsv(): InboxInput[] {
    const out: InboxInput[] = [];
    csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
      if (i === 0 && /date/i.test(line)) return; // header
      const [date, mailbox, label, count, deptName] = line.split(',').map((x) => x.trim());
      const mb = mailbox?.replace(/@.*$/, '').toLowerCase();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '') || !['hello', 'support'].includes(mb ?? '') || !label || !/^\d+$/.test(count ?? '')) {
        throw new Error(`Line ${i + 1} isn’t in the form date,mailbox,label,count (e.g. 2026-12-04,support,Assigned/Carol,6).`);
      }
      const dept = deptName ? store.departments.find((d) => d.name.toLowerCase() === deptName.toLowerCase() || d.slug === deptName.toLowerCase()) : undefined;
      if (deptName && !dept) throw new Error(`Line ${i + 1}: no department called “${deptName}”.`);
      out.push({ date, mailbox: mb as 'hello' | 'support', label, item_count: Number(count), department_id: dept?.id ?? null });
    });
    return out;
  }

  return (
    <Modal title="Shared inbox counts" onClose={onClose} wide>
      <div className="stack">
        <form className="stack editor" onSubmit={async (e) => { e.preventDefault(); await run(() => backend.saveInbox([f]), 'Saved'); }}>
          <h4>Add one count</h4>
          <div className="form-row">
            <label>Date<input type="date" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} required /></label>
            <label>Inbox<select value={f.mailbox} onChange={(e) => setF({ ...f, mailbox: e.target.value as 'hello' | 'support' })}><option value="hello">hello@</option><option value="support">support@</option></select></label>
            <label>Gmail label<input list="inbox-labels" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} required /></label>
            <label>Items<input type="number" min={0} value={f.item_count} onChange={(e) => setF({ ...f, item_count: Number(e.target.value) })} required /></label>
            <label>Department<select value={f.department_id ?? ''} onChange={(e) => setF({ ...f, department_id: e.target.value || null })}>
              <option value="">From the label</option>
              {store.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select></label>
            <button className="btn btn-primary align-end">Save</button>
          </div>
          <datalist id="inbox-labels">{LABEL_HINTS.map((l) => <option key={l} value={l} />)}</datalist>
          <p className="muted small">Entering the same date, inbox and label again replaces the earlier count. The owner comes from the label. Department defaults to the owner’s first department; pick one for people who head several (e.g. Mark).</p>
        </form>
        <form className="stack editor" onSubmit={async (e) => {
          e.preventDefault(); setErr('');
          let rows: InboxInput[];
          try { rows = parseCsv(); } catch (x) { setErr((x as Error).message); return; }
          if (rows.length && await run(() => backend.saveInbox(rows), `Imported ${rows.length} rows`)) setCsv('');
        }}>
          <h4>Import from a spreadsheet</h4>
          <p className="muted small">Paste rows as <code>date,mailbox,label,count</code>, one per line (a header row is fine). An optional 5th column sets the department, e.g. <code>…,Staff-MG,9,Email Outreach</code>.</p>
          <textarea rows={4} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={'2026-12-04,support,Assigned/Carol,6\n2026-12-04,hello,Staff-MG,11'} />
          {err && <p className="error">{err}</p>}
          <div className="row-end"><button className="btn btn-primary" disabled={!csv.trim()}>Import</button></div>
        </form>
        {recent.length > 0 && (
          <>
            <h4 className="sub">Recent entries</h4>
            <ul className="list compact">{recent.map((r) => (
              <li key={r.id} className="list-row small">
                <span className="grow">{fmtDay(r.date)} · {r.mailbox}@ · <code>{r.label}</code></span>
                <span className="num">{r.item_count}</span>
                <button className="link small danger" onClick={() => run(() => backend.deleteInbox(r.id), 'Removed')}>Remove</button>
              </li>
            ))}</ul>
          </>
        )}
      </div>
    </Modal>
  );
}
