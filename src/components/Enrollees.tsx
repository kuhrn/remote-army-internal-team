import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EnrolleeSheet, EnrolleeStatus } from '../lib/types';
import { useApp } from '../lib/context';
import { fmtWhen } from '../lib/time';
import { Empty, Modal } from './ui';

const LONG_FROM = 7; // columns from "previous work experience" on hold long answers
const STATUSES: EnrolleeStatus[] = ['APPROVED', 'DECLINED', 'DUPLICATE'];
const nice = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** Short column titles, like the Members table; the sheet's full question shows on hover. */
const SHORT: [RegExp, string][] = [
  [/^status/i, 'Status'], [/start date/i, 'Start date'], [/last coaching/i, 'Last coaching'], [/email/i, 'Email'], [/full name|^name/i, 'Name'],
  [/contact|phone/i, 'Phone'], [/educational/i, 'Education'], [/work experience/i, 'Work experience'], [/why .*virtual assistant/i, 'Why a VA'],
  [/challenge/i, 'Recent challenge'], [/hear about/i, 'Heard about us'], [/certify/i, 'Certified'],
];
const shortTitle = (h: string) => SHORT.find(([re]) => re.test(h))?.[1] ?? h;

const statusClass = (s: string) => {
  const v = s.trim().toLowerCase();
  return v === 'approved' ? 'st-approved' : v === 'declined' ? 'st-declined' : v === 'duplicate' ? 'st-duplicate' : v ? 'st-other' : 'st-none';
};

/** Academy enrollees: columns B–M of the "VA Academy – Remote Army Application Form (Responses)" sheet. The Status can be set here. */
export default function Enrollees() {
  const { backend, run } = useApp();
  const [sheet, setSheet] = useState<EnrolleeSheet | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setSheet(await backend.academyEnrollees()); } catch (e) { setError((e as Error).message); }
    setLoading(false);
  }, [backend]);
  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    sheet?.rows.forEach((r) => { const s = r[0] || '(no status)'; c.set(s, (c.get(s) ?? 0) + 1); });
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  }, [sheet]);

  const rows = useMemo(() => {
    if (!sheet) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return sheet.rows.map((r, i) => ({ r, i })).filter(({ r }) => {
      if (status && (r[0] || '(no status)') !== status) return false;
      if (!words.length) return true;
      const hay = r.join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [sheet, q, status]);

  const toggle = (i: number) => setOpen((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const filtered = q || status;

  const changeStatus = async (i: number, next: EnrolleeStatus) => {
    if (!sheet) return;
    const r = sheet.rows[i];
    const who = r[4] || r[3] || 'Enrollee';
    setSaving(i);
    await run(async () => {
      const res = await backend.setEnrolleeStatus(sheet.row_numbers[i], next, { email: r[3], name: r[4] });
      setSheet((s) => s && { ...s, rows: s.rows.map((x, j) => (j === i ? res.row : x)) });
      return res;
    }, (res) => {
      if (next !== 'APPROVED') return `${who} marked ${nice(next)}`;
      if (res.member.error) return { error: res.member.error };
      if (res.member.existing) return `${who} approved · already in Members`;
      return `${res.member.added?.name ?? who} approved · added to Members${backend.mode === 'demo' ? '' : ' in Notion'}`;
    });
    setSaving(null);
  };

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Enrollees</h1>
        <p className="muted">Applications from the VA Academy form, straight from the Google Sheet. Set a status here or add a new entry; approving someone adds them to Members. Click a row to read the full answers.</p>
      </div>
      <section className="card glass" aria-label="Enrollees">
        <div className="card-head wrap">
          <div className="status-counts" role="group" aria-label="Filter by status">
            <button type="button" className={`status-pill ${status === '' ? 'on' : ''}`} onClick={() => setStatus('')}>All <span className="count">{sheet?.rows.length ?? '…'}</span></button>
            {counts.map(([s, n]) => (
              <button key={s} type="button" className={`status-pill ${status === s ? 'on' : ''}`} onClick={() => setStatus(status === s ? '' : s)} aria-pressed={status === s}>
                <span className={`st-dot ${statusClass(s)}`} aria-hidden="true" />{s === '(no status)' ? 'No status' : nice(s)} <span className="count">{n}</span>
              </button>
            ))}
          </div>
          <div className="row-end">
            <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)} disabled={!sheet}>+ Add enrollee</button>
          </div>
        </div>
        <div className="enrollee-tools">
          <input type="search" aria-label="Search enrollees" placeholder="Search name, email, number, answers…" value={q} onChange={(e) => setQ(e.target.value)} />
          {filtered && <button className="link small" onClick={() => { setQ(''); setStatus(''); }}>Clear filters</button>}
        </div>
        {error ? <p className="error" role="alert">{error}</p>
          : !sheet ? <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /><span /></div>
          : rows.length === 0 ? <Empty>{filtered ? 'No enrollees match.' : 'No applications yet.'}</Empty>
          : (
            <>
              <p className="muted small" aria-live="polite">{filtered ? `${rows.length} of ${sheet.rows.length} enrollees match` : `${sheet.rows.length} enrollees`} · from the Google Sheet, {fmtWhen(sheet.fetched_at)}{backend.mode === 'demo' ? ' (demo: made-up applicants)' : ''}</p>
              <div className="table-wrap">
                <table className="table academy-table enrollee-table">
                  <thead><tr>{sheet.headers.map((h, i) => <th key={i} scope="col" title={shortTitle(h) !== h ? h : undefined}>{shortTitle(h)}</th>)}</tr></thead>
                  <tbody>
                    {rows.map(({ r, i }) => (
                      <tr key={sheet.row_numbers[i] ?? i} className={open.has(i) ? 'is-open' : ''} onClick={(e) => { if (!(e.target as HTMLElement).closest('a, select')) toggle(i); }}
                        tabIndex={0} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(i); } }} aria-expanded={open.has(i)}>
                        {r.map((c, j) => j === 0 ? (
                          <td key={j} className="nowrap">
                            <select className={`status-select ${statusClass(c)}`} value={c} disabled={saving === i} aria-label={`Status for ${r[4] || r[3]}`}
                              onChange={(e) => changeStatus(i, e.target.value as EnrolleeStatus)}>
                              {!c && <option value="" disabled>Set status</option>}
                              {c && !STATUSES.includes(c as EnrolleeStatus) && <option value={c} disabled>{nice(c)}</option>}
                              {STATUSES.map((s) => <option key={s} value={s}>{nice(s)}</option>)}
                            </select>
                          </td>
                        ) : (
                          <td key={j} className={j < LONG_FROM ? 'nowrap' : 'long-cell'}>
                            {!c ? <span className="muted">—</span>
                              : j === 3 ? <a href={`mailto:${c}`}>{c}</a>
                              : j === 4 ? <strong>{c}</strong>
                              : j >= LONG_FROM ? <div className="clamp">{c}</div> : c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
      </section>
      {adding && sheet && <AddEnrollee sheet={sheet} onClose={() => setAdding(false)} onAdded={(row, rowNumber) => {
        setSheet((x) => x && { ...x, rows: [...x.rows, row], row_numbers: [...x.row_numbers, rowNumber] });
        setQ(''); setStatus('');
      }} />}
    </div>
  );
}

const DATE_COLS = new Set([1, 2]);
const LONG_COLS = new Set([7, 8, 9]);
/** "2026-12-01" → "December 1, 2026", the way dates are written in the sheet. */
const sheetDay = (iso: string) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : '');

/** Form for a new enrollee: one field per sheet column (B–M). Saved as a new row at the bottom of the sheet. */
function AddEnrollee({ sheet, onClose, onAdded }: { sheet: EnrolleeSheet; onClose: () => void; onAdded: (row: string[], rowNumber: number) => void }) {
  const { backend, run } = useApp();
  const [v, setV] = useState<string[]>(() => sheet.headers.map(() => ''));
  const [busy, setBusy] = useState(false);
  const set = (i: number, x: string) => setV((a) => a.map((y, j) => (j === i ? x : y)));
  // Suggestions from answers already in the sheet (education, how they heard about us, the certify answer).
  const options = (i: number) => [...new Set(sheet.rows.map((r) => r[i]).filter(Boolean))].slice(0, 30);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const values = v.map((x, i) => (DATE_COLS.has(i) ? sheetDay(x) : x));
    const who = values[4] || values[3];
    let done = false;
    await run(async () => {
      const res = await backend.addEnrollee(values);
      onAdded(res.row, res.row_number); done = true;
      return res;
    }, (res) => {
      if (res.row[0] !== 'APPROVED') return `${who} added to the sheet`;
      if (res.member.error) return { error: res.member.error };
      if (res.member.existing) return `${who} added · already in Members`;
      return `${who} added · approved and added to Members${backend.mode === 'demo' ? '' : ' in Notion'}`;
    });
    setBusy(false);
    if (done) onClose();
  };

  return (
    <Modal title="Add an enrollee" onClose={onClose}>
      <form className="stack enrollee-form" onSubmit={submit}>
        <div className="form-grid two">
          {sheet.headers.map((h, i) => {
            if (LONG_COLS.has(i)) return null;
            const label = shortTitle(h);
            const common = { value: v[i], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(i, e.target.value) };
            return (
              <label key={i} title={label !== h ? h : undefined}>{label}{i === 3 || i === 4 ? ' *' : ''}
                {i === 0 ? (
                  <select {...common}><option value="">No status yet</option>{STATUSES.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select>
                ) : DATE_COLS.has(i) ? <input type="date" {...common} />
                  : i === 3 ? <input type="email" required maxLength={200} autoComplete="off" {...common} />
                  : i === 4 ? <input required maxLength={200} placeholder="Last Name, First Name, M.I." autoComplete="off" {...common} />
                  : i === 5 ? <input type="tel" maxLength={40} autoComplete="off" {...common} />
                  : <><input maxLength={500} list={`enr-opt-${i}`} {...common} /><datalist id={`enr-opt-${i}`}>{options(i).map((o) => <option key={o} value={o} />)}</datalist></>}
              </label>
            );
          })}
        </div>
        {sheet.headers.map((h, i) => LONG_COLS.has(i) && (
          <label key={i}>{h}<textarea rows={3} maxLength={4000} value={v[i]} onChange={(e) => set(i, e.target.value)} /></label>
        ))}
        <p className="muted small">Added as a new row at the bottom of the Google Sheet{backend.mode === 'demo' ? ' (demo: in this browser only)' : ''}. {v[0] === 'APPROVED' ? 'Approved entries are also added to Members.' : 'An email already in the sheet is refused, so no one is entered twice.'}</p>
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add enrollee'}</button>
        </div>
      </form>
    </Modal>
  );
}
