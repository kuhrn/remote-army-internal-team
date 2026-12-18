import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AcademyMember, AcademyMemberInput } from '../lib/types';
import { useApp } from '../lib/context';
import { addDays, fmtDay, today } from '../lib/time';
import { Empty, Modal } from './ui';

type Coached = 'any' | '7' | '30' | 'over30' | 'never';
type SortKey = 'name' | 'last_coaching' | 'next_topic' | 'created_at';
const COACHED_LABEL: Record<Coached, string> = { any: 'Any time', '7': 'Coached in the last 7 days', '30': 'Coached in the last 30 days', over30: 'Not coached in 30+ days', never: 'Never coached' };

/** Academy members, read live from the Notion "VA Academy Members" database. */
export default function AcademyMembers() {
  const { backend, run } = useApp();
  const [data, setData] = useState<{ members: AcademyMember[]; topics: string[] } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState('');
  const [coached, setCoached] = useState<Coached>('any');
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'name', desc: false });
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await backend.academyMembers()); } catch (e) { setError((e as Error).message); }
    setLoading(false);
  }, [backend]);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    if (!data) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const d7 = addDays(today(), -7), d30 = addDays(today(), -30);
    const out = data.members.filter((m) => {
      if (topic && (topic === '__none' ? m.next_topic : m.next_topic !== topic)) return false;
      const lc = m.last_coaching;
      if (coached === '7' && !(lc && lc >= d7)) return false;
      if (coached === '30' && !(lc && lc >= d30)) return false;
      if (coached === 'over30' && !(lc && lc < d30)) return false;
      if (coached === 'never' && lc) return false;
      if (!words.length) return true;
      const hay = [m.name, m.email, m.phone, m.phone?.replace(/\D/g, ''), m.phone?.replace(/\D/g, '').replace(/^63/, '0'), m.next_topic, m.notes].filter(Boolean).join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    return out.sort((a, b) => {
      const va = a[sort.k] ?? '', vb = b[sort.k] ?? '';
      // Empty values always go last.
      if (!va && vb) return 1; if (va && !vb) return -1;
      const c = String(va).localeCompare(String(vb), undefined, { sensitivity: 'base' });
      return sort.desc ? -c : c;
    });
  }, [data, q, topic, coached, sort]);

  /** Saves one field; the row updates in place with what was stored. */
  const save = async (m: AcademyMember, field: keyof AcademyMemberInput, v: string) => {
    const next = v.trim() === '' ? null : v.trim();
    if ((m[field] ?? null) === next) return true;
    let saved: AcademyMember | undefined;
    const ok = await run(async () => { saved = await backend.updateAcademyMember(m.id, { [field]: field === 'name' ? v.trim() : next }); }, `Saved${backend.mode === 'demo' ? '' : ' to Notion'}`);
    if (ok && saved) setData((d) => d && { ...d, members: d.members.map((x) => (x.id === m.id ? saved! : x)) });
    return ok;
  };

  const filtered = q || topic || coached !== 'any';
  const th = (k: SortKey, label: string) => (
    <th aria-sort={sort.k === k ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="th-sort" onClick={() => setSort({ k, desc: sort.k === k ? !sort.desc : k === 'last_coaching' })}>{label}{sort.k === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>
    </th>
  );

  return (
    <section className="card glass" aria-labelledby="academy-members-title">
      <div className="card-head wrap">
        <h3 id="academy-members-title">Academy members {data && <span className="count">{data.members.length}</span>}</h3>
        <div className="row-start">
          <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
          <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)} disabled={!data}>Add member</button>
        </div>
      </div>
      <div className="academy-filters">
        <input type="search" aria-label="Search members" placeholder="Search name, email, phone, notes…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Next topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
          <option value="">All next topics</option>
          {data?.topics.map((t) => <option key={t} value={t}>{t}</option>)}
          <option value="__none">No topic set</option>
        </select>
        <select aria-label="Last coaching" value={coached} onChange={(e) => setCoached(e.target.value as Coached)}>
          {(Object.keys(COACHED_LABEL) as Coached[]).map((k) => <option key={k} value={k}>{COACHED_LABEL[k]}</option>)}
        </select>
        {filtered && <button className="link small" onClick={() => { setQ(''); setTopic(''); setCoached('any'); }}>Clear filters</button>}
      </div>
      {error ? <p className="error" role="alert">{error}</p>
        : !data ? <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /><span /></div>
        : (
          <>
            <p className="muted small" aria-live="polite">{filtered ? `${rows.length} of ${data.members.length} members match` : `${data.members.length} members`} · from Notion{backend.mode === 'demo' ? ' (demo: made-up members)' : ''}</p>
            {rows.length === 0 ? <Empty>{filtered ? 'No members match these filters.' : 'No members yet.'}</Empty> : (
              <div className="table-wrap">
                <table className="table academy-table">
                  <thead><tr>{th('name', 'Name')}{th('last_coaching', 'Last coaching')}<th>Phone</th><th>Email</th>{th('next_topic', 'Next topic')}<th>Notes</th><th><span className="sr-only">Notion link</span></th></tr></thead>
                  <tbody>
                    {rows.map((m) => {
                      const cell = (field: keyof AcademyMemberInput, kind: CellKind, view: ReactNode, cls = '') => (
                        <EditableCell key={field} className={cls} label={`${FIELD_LABEL[field]} for ${m.name}`} kind={kind} value={m[field] ?? ''} options={data.topics} view={view}
                          onSave={(v) => save(m, field, v)} />
                      );
                      return (
                        <tr key={m.id}>
                          {cell('name', 'text', <strong>{m.name}</strong>, 'nowrap')}
                          {cell('last_coaching', 'date', m.last_coaching ? fmtDay(m.last_coaching) : <span className="muted">Never</span>, `nowrap ${m.last_coaching && m.last_coaching < addDays(today(), -30) ? 'muted' : ''}`)}
                          {cell('phone', 'tel', m.phone ?? <span className="muted">—</span>, 'nowrap')}
                          {cell('email', 'email', m.email ?? <span className="muted">—</span>)}
                          {cell('next_topic', 'select', m.next_topic ? <span className="topic-tag">{m.next_topic}</span> : <span className="muted">—</span>, 'nowrap')}
                          {cell('notes', 'textarea', m.notes ?? <span className="muted">Add a note</span>, 'notes-cell')}
                          <td className="row-links">{m.url && <a href={m.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${m.name} in Notion`} title="Open in Notion">↗</a>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      {adding && data && <AddMember topics={data.topics} onClose={() => setAdding(false)} onAdded={(m) => { setData({ ...data, members: [...data.members, m] }); setQ(''); setTopic(''); setCoached('any'); }} />}
    </section>
  );
}

function AddMember({ topics, onClose, onAdded }: { topics: string[]; onClose: () => void; onAdded: (m: AcademyMember) => void }) {
  const { backend, run } = useApp();
  const [f, setF] = useState<AcademyMemberInput>({ name: '', email: null, phone: null, last_coaching: null, next_topic: topics[0] ?? null, notes: null });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof AcademyMemberInput, v: string) => setF({ ...f, [k]: v.trim() === '' && k !== 'name' ? null : v });
  return (
    <Modal title="Add an Academy member" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        let added: AcademyMember | undefined;
        const ok = await run(async () => { added = await backend.addAcademyMember(f); }, `${f.name.trim()} added${backend.mode === 'demo' ? '' : ' to Notion'}`);
        setBusy(false);
        if (ok && added) { onAdded(added); onClose(); }
      }}>
        <label>Name<input required value={f.name} maxLength={200} onChange={(e) => set('name', e.target.value)} /></label>
        <div className="form-grid two">
          <label>Email<input type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></label>
          <label>Phone<input type="tel" value={f.phone ?? ''} placeholder="+63 9XX XXX XXXX" onChange={(e) => set('phone', e.target.value)} /></label>
          <label>Last coaching<input type="date" value={f.last_coaching ?? ''} max={today()} onChange={(e) => set('last_coaching', e.target.value)} /></label>
          <label>Next topic<select value={f.next_topic ?? ''} onChange={(e) => set('next_topic', e.target.value)}>
            <option value="">—</option>{topics.map((t) => <option key={t} value={t}>{t}</option>)}
          </select></label>
        </div>
        <label>Notes<textarea rows={3} maxLength={2000} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></label>
        <p className="muted small">{backend.mode === 'demo' ? 'Demo mode: saved only in this browser.' : 'This adds a new row to the “VA Academy Members” database in Notion.'}</p>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add member'}</button></div>
      </form>
    </Modal>
  );
}

export type CellKind = 'text' | 'email' | 'tel' | 'date' | 'select' | 'textarea';
const FIELD_LABEL: Record<keyof AcademyMemberInput, string> = { name: 'Name', email: 'Email', phone: 'Phone', last_coaching: 'Last coaching', next_topic: 'Next topic', notes: 'Notes' };

/** A table cell that turns into an input when clicked. Enter or clicking away saves; Esc cancels. */
export function EditableCell({ kind, value, view, options, label, className, onSave, maxDate = today(), required }: {
  kind: CellKind; value: string; view: ReactNode; options: string[]; label: string; className?: string; onSave: (v: string) => Promise<boolean>;
  /** Latest date allowed (default today); null for none. */
  maxDate?: string | null; required?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const done = useRef(false);
  const start = () => { setDraft(value); done.current = false; setEditing(true); };
  const finish = async (v = draft) => {
    if (done.current) return;
    done.current = true; setSaving(true);
    const ok = await onSave(v);
    setSaving(false);
    if (ok) setEditing(false); else done.current = false;
  };
  const cancel = () => { done.current = true; setEditing(false); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    if (e.key === 'Enter' && (kind !== 'textarea' || e.metaKey || e.ctrlKey)) { e.preventDefault(); finish(); }
  };
  if (!editing) {
    return <td className={className}><button type="button" className="cell-edit" onClick={start} aria-label={`Edit ${label}`} title="Click to edit">{view}</button></td>;
  }
  const common = { autoFocus: true, 'aria-label': label, disabled: saving, onKeyDown: onKey, onBlur: () => finish() };
  return (
    <td className={`${className ?? ''} editing`}>
      {kind === 'select' ? (
        <select {...common} value={draft} onChange={(e) => { setDraft(e.target.value); finish(e.target.value); }}>
          <option value="">—</option>{options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : kind === 'textarea' ? (
        <textarea {...common} rows={3} maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} />
      ) : (
        <input {...common} type={kind} required={required ?? label.startsWith('Name')} max={kind === 'date' ? maxDate ?? undefined : undefined} maxLength={kind === 'date' ? undefined : 200}
          value={draft} onChange={(e) => setDraft(e.target.value)} />
      )}
      {kind === 'textarea' && <span className="muted small">⌘/Ctrl + Enter to save · Esc to cancel</span>}
    </td>
  );
}
