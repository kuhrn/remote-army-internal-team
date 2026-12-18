import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Birthday, BirthdayInput } from '../lib/types';
import { useApp } from '../lib/context';
import { today } from '../lib/time';
import { birthdayLabel, daysBetween, monthName, nextBirthday, turning, whenLabel } from '../../supabase/functions/hr/birthdays';
import { EditableCell } from './AcademyMembers';
import { Empty, Modal } from './ui';

type SortKey = 'next' | 'name' | 'date';
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Human Resource → Birthdays: the team's birthdays, live from the Notion "Birthdays" database. */
export default function Birthdays() {
  const { backend, run } = useApp();
  const [list, setList] = useState<Birthday[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('');
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'next', desc: false });
  const [adding, setAdding] = useState(false);
  const day = today();

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setList(await backend.birthdays()); } catch (e) { setError((e as Error).message); }
    setLoading(false);
  }, [backend]);
  useEffect(() => { load(); }, [load]);

  const soon = useMemo(() => (list ?? []).filter((b) => b.date && daysBetween(day, nextBirthday(b.date, day)) <= 30)
    .sort((a, b) => nextBirthday(a.date!, day).localeCompare(nextBirthday(b.date!, day))), [list, day]);

  const rows = useMemo(() => {
    if (!list) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const key = (b: Birthday) => !b.date ? '' : sort.k === 'next' ? nextBirthday(b.date, day) : sort.k === 'date' ? b.date.slice(5) : b.name;
    return list.filter((b) => {
      if (month && (!b.date || +b.date.slice(5, 7) !== +month)) return false;
      return words.every((w) => `${b.name} ${b.date ? birthdayLabel(b.date) : ''} ${b.notes ?? ''}`.toLowerCase().includes(w));
    }).sort((a, b) => {
      const va = sort.k === 'name' ? a.name : key(a), vb = sort.k === 'name' ? b.name : key(b);
      if (!va && vb) return 1; if (va && !vb) return -1; // no date always last
      const c = va.localeCompare(vb, undefined, { sensitivity: 'base' });
      return sort.desc ? -c : c;
    });
  }, [list, q, month, sort, day]);

  const save = async (b: Birthday, field: keyof BirthdayInput, v: string) => {
    const next = v.trim();
    if ((b[field] ?? '') === next) return true;
    let saved: Birthday | undefined;
    const ok = await run(async () => { saved = await backend.updateBirthday(b.id, { [field]: next || null }); }, `Saved${backend.mode === 'demo' ? '' : ' to Notion'}`);
    if (ok && saved) setList((l) => l && l.map((x) => (x.id === b.id ? saved! : x)));
    return ok;
  };

  const filtered = q || month;
  const th = (k: SortKey, label: string) => (
    <th aria-sort={sort.k === k ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="th-sort" onClick={() => setSort({ k, desc: sort.k === k ? !sort.desc : false })}>{label}{sort.k === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>
    </th>
  );

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Birthdays</h1>
        <p className="muted">Everyone’s birthday, from the Notion Birthdays list. Click any field to change it; use Notes for gifts or compensation given and what the celebrant wishes for.</p>
      </div>

      {soon.length > 0 && (
        <section className="card glass" aria-label="Birthdays in the next 30 days">
          <div className="card-head"><h3>Coming up <span className="count">{soon.length}</span></h3><span className="muted small">next 30 days</span></div>
          <ul className="bday-soon">
            {soon.map((b) => {
              const t = turning(b.date!, day);
              const when = whenLabel(b.date!, day);
              return (
                <li key={b.id} className={when === 'Today' ? 'is-today' : ''}>
                  <span className="bday-cake" aria-hidden="true">{when === 'Today' ? '🎉' : '🎂'}</span>
                  <span><strong>{b.name}</strong><span className="muted small"> · {birthdayLabel(b.date!)}{t ? ` · turns ${t}` : ''}</span></span>
                  <span className={`small nowrap ${when === 'Today' ? 'bday-today' : 'muted'}`}>{when}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card glass" aria-labelledby="birthdays-title">
        <div className="card-head wrap">
          <h3 id="birthdays-title">Birthdays {list && <span className="count">{list.length}</span>}</h3>
          <div className="row-start">
            <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)} disabled={!list}>Add birthday</button>
          </div>
        </div>
        <div className="academy-filters bday-filters">
          <input type="search" aria-label="Search birthdays" placeholder="Search name, month or notes…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="">All months</option>
            {MONTHS.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
          {filtered && <button className="link small" onClick={() => { setQ(''); setMonth(''); }}>Clear filters</button>}
        </div>
        {error ? <p className="error" role="alert">{error}</p>
          : !list ? <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /><span /></div>
          : (
            <>
              <p className="muted small" aria-live="polite">{filtered ? `${rows.length} of ${list.length} people match` : `${list.length} people`} · from Notion{backend.mode === 'demo' ? ' (demo: made-up people)' : ''}</p>
              {rows.length === 0 ? <Empty>{filtered ? 'No birthdays match these filters.' : 'No birthdays yet.'}</Empty> : (
                <div className="table-wrap">
                  <table className="table academy-table">
                    <thead><tr>{th('name', 'Name')}{th('date', 'Birthday')}{th('next', 'Next birthday')}<th>Turns</th><th>Notes</th><th><span className="sr-only">Notion link</span></th></tr></thead>
                    <tbody>
                      {rows.map((b) => {
                        const when = b.date ? whenLabel(b.date, day) : null;
                        const t = b.date ? turning(b.date, day) : null;
                        return (
                          <tr key={b.id}>
                            <EditableCell kind="text" label={`Name for ${b.name}`} value={b.name} options={[]} view={<strong>{b.name}</strong>} className="nowrap" required
                              onSave={(v) => save(b, 'name', v)} />
                            <EditableCell kind="date" label={`Birthday for ${b.name}`} value={b.date ?? ''} options={[]} maxDate={null} className="nowrap"
                              view={b.date ? birthdayLabel(b.date) : <span className="muted">Add the date</span>} onSave={(v) => save(b, 'date', v)} />
                            <td className={`nowrap ${when === 'Today' ? 'bday-today' : ''}`}>{when ?? <span className="muted">—</span>}</td>
                            <td className="nowrap">{t ?? <span className="muted" title="The year in Notion isn’t a birth year">—</span>}</td>
                            <EditableCell kind="textarea" label={`Notes for ${b.name}`} value={b.notes ?? ''} options={[]} className="notes-cell"
                              view={b.notes ?? <span className="muted">Add a note</span>} onSave={(v) => save(b, 'notes', v)} />
                            <td className="row-links">{b.url && <a href={b.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${b.name} in Notion`} title="Open in Notion">↗</a>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
      </section>
      {adding && <AddBirthday onClose={() => setAdding(false)} onAdded={(b) => { setList((l) => [...(l ?? []), b]); setQ(''); setMonth(''); }} />}
    </div>
  );
}

function AddBirthday({ onClose, onAdded }: { onClose: () => void; onAdded: (b: Birthday) => void }) {
  const { backend, run } = useApp();
  const [f, setF] = useState<BirthdayInput>({ name: '', date: '', notes: '' });
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Add a birthday" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        let added: Birthday | undefined;
        const ok = await run(async () => { added = await backend.addBirthday({ name: f.name, date: f.date || null, notes: f.notes || null }); }, `${f.name.trim()} added${backend.mode === 'demo' ? '' : ' to Notion'}`);
        setBusy(false);
        if (ok && added) { onAdded(added); onClose(); }
      }}>
        <label>Name<input required value={f.name} maxLength={200} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Birthday<input type="date" required value={f.date ?? ''} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label>Notes<textarea rows={3} maxLength={2000} value={f.notes ?? ''} placeholder="Gift or compensation given, what they wish for…" onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
        <p className="muted small">If you don’t know the birth year, use this year: ages are only shown for real birth years. {backend.mode === 'demo' ? 'Demo mode: saved only in this browser.' : 'This adds a new row to the “Birthdays” database in Notion.'}</p>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add birthday'}</button></div>
      </form>
    </Modal>
  );
}
