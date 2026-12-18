import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ClientSheet, DirectoryName } from '../lib/types';
import { useApp } from '../lib/context';
import { fmtWhen } from '../lib/time';
import { columnKind, requiredCols, rowLabel, statusColumn } from '../../supabase/functions/hr/clientFields';
import { EditableCell, type CellKind } from './AcademyMembers';
import { Empty, Modal } from './ui';

const cellKind = (h: string): CellKind => ({ email: 'email', phone: 'tel', long: 'textarea' } as Record<string, CellKind>)[columnKind(h)] ?? 'text';
/** Answers already in a column, as suggestions when typing (industry, status, HMO…). */
const suggestions = (sheet: ClientSheet, i: number) => [...new Set(sheet.rows.map((r) => r[i]).filter((v) => v && v.length <= 60))].sort().slice(0, 40);

const COPY: Record<DirectoryName, { title: string; one: string; many: string; Many: string; intro: string; source: string; fields: boolean }> = {
  clients: { title: 'Client Directory', one: 'client', many: 'placements', Many: 'Clients', source: 'client sheet', fields: false,
    intro: 'Our clients and the VAs placed with them, straight from the client list Google Sheet. Click any field to change it. Rates and payment details stay in the sheet and aren’t shown here.' },
  employees: { title: 'Employee Directory', one: 'employee', many: 'employees', Many: 'Employees', source: 'employee sheet', fields: true,
    intro: 'Our team, straight from the employee Google Sheet. Click any field to change it. Payroll and government ID numbers stay in the sheet and aren’t shown here.' },
};

/** "MM/DD/YYYY" (or anything Date understands) → time, or NaN. */
const when = (v: string) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v.trim()); return m ? new Date(+m[3], +m[1] - 1, +m[2]).getTime() : Date.parse(v); };
/** Rows with an End Date in the past count as Inactive when their Status is blank (or there's no Status column yet). */
const endedBy = (sheet: ClientSheet) => sheet.headers.findIndex((h) => /^end\s*date$/i.test(h.trim()));
const isEnded = (v: string | undefined) => !!v?.trim() && !(when(v) > Date.now());
const INACTIVE = /^(inactive|ended|resigned|separated|terminated|paused|on hold)$/i;
/** The Enrollees colours: Active green, Inactive (and the like) red, anything else grey. */
const tone = (v: string) => (/^active$/i.test(v.trim()) ? 'st-approved' : INACTIVE.test(v.trim()) ? 'st-declined' : v.trim() ? 'st-other' : 'st-none');
const STATUS = -1; // the Status column, wherever it is in the sheet (or not there yet)

export const ClientDirectory = () => <SheetDirectory which="clients" />;
export const EmployeeDirectory = () => <SheetDirectory which="employees" />;

/** Human Resource → Client / Employee Directory: a Google Sheet. Every cell can be edited; new entries are added as new rows. */
function SheetDirectory({ which }: { which: DirectoryName }) {
  const { backend, run } = useApp();
  const t = COPY[which];
  const [sheet, setSheet] = useState<ClientSheet | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<{ i: number; desc: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingField, setAddingField] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setSheet(await backend.directory(which)); } catch (e) { setError((e as Error).message); }
    setLoading(false);
  }, [backend, which]);
  useEffect(() => { load(); }, [load]);

  // Status: the sheet's Status (or Active/Inactive) column, shown first as a green/red dropdown. The client sheet has none
  // yet, so there it's worked out from End Date until someone sets one; that first change adds a Status column to the sheet.
  const statusCol = sheet ? statusColumn(sheet.headers) : -1;
  const endCol = sheet ? endedBy(sheet) : -1;
  const derived = (r: string[]) => (endCol < 0 ? '' : isEnded(r[endCol]) ? 'Inactive' : 'Active');
  const statusOf = (r: string[]) => (statusCol >= 0 && r[statusCol]?.trim() ? r[statusCol].trim() : derived(r));
  const statusOptions = sheet ? [...new Set(['Active', 'Inactive', ...(statusCol >= 0 ? suggestions(sheet, statusCol) : [])])] : [];
  const statusHeader = statusCol >= 0 ? sheet!.headers[statusCol] : 'Status';
  const order = sheet ? [STATUS, ...sheet.headers.map((_, c) => c).filter((c) => c !== statusCol)] : [];
  const nameCols = sheet ? requiredCols(sheet.headers) : [0];
  const by = sort ?? { i: nameCols[0], desc: false }; // by name until a heading is clicked
  const keyOf = (r: string[], c: number) => (c === STATUS ? statusOf(r) : r[c] ?? '');

  const rows = useMemo(() => {
    if (!sheet) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return sheet.rows.map((r, i) => ({ r, i })).filter(({ r }) => {
      if (status && statusOf(r) !== status) return false;
      const hay = `${r.join(' ')} ${r.map((c) => c.replace(/\D/g, '')).join(' ')}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    }).sort((a, b) => {
      const va = keyOf(a.r, by.i), vb = keyOf(b.r, by.i);
      if (!va && vb) return 1; if (va && !vb) return -1; // empty values last
      const c = va.localeCompare(vb, undefined, { sensitivity: 'base', numeric: true });
      return by.desc ? -c : c;
    });
  }, [sheet, q, status, statusCol, endCol, by.i, by.desc]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (i: number, col: number, v: string) => {
    if (!sheet) return false;
    const r = sheet.rows[i];
    if ((r[col] ?? '') === v.trim()) return true;
    let res: { row: string[] } | undefined;
    const ok = await run(async () => { res = await backend.updateDirectoryCell(which, sheet.row_numbers[i], col, v, r, sheet.headers[col]); },
      `Saved${backend.mode === 'demo' ? '' : ' to the sheet'}`);
    if (ok && res) setSheet((s) => s && { ...s, rows: s.rows.map((x, j) => (j === i ? res!.row : x)) });
    return ok;
  };

  const saveStatus = async (i: number, v: string) => {
    if (!sheet) return;
    if (statusCol >= 0) { await save(i, statusCol, v); return; }
    // No Status column yet: add one to the sheet, then set this row's status.
    const n = sheet.row_numbers[i];
    const ok = await run(async () => {
      await backend.addDirectoryField(which, 'Status');
      const fresh = await backend.directory(which);
      const col = statusColumn(fresh.headers), j = fresh.row_numbers.indexOf(n);
      if (col < 0 || j < 0) throw new Error('The sheet changed since this page loaded. Press Refresh and try again.');
      await backend.updateDirectoryCell(which, n, col, v, fresh.rows[j], 'Status');
      setSheet(await backend.directory(which));
    }, `Saved. Added a Status column to the ${t.source}`);
    if (!ok) load();
  };

  const filtered = q || status;
  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>{t.title}</h1>
        <p className="muted">{t.intro}</p>
      </div>
      <section className="card glass" aria-labelledby={`${which}-title`}>
        <div className="card-head wrap">
          <h3 id={`${which}-title`}>{t.Many} {sheet && <span className="count">{sheet.rows.length}</span>}</h3>
          <div className="row-start">
            <button className="btn btn-ghost btn-sm" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
            {t.fields && <button className="btn btn-ghost btn-sm" onClick={() => setAddingField(true)} disabled={!sheet}>Add field</button>}
            <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)} disabled={!sheet}>Add {t.one}</button>
          </div>
        </div>
        <div className="academy-filters">
          <input type="search" aria-label={`Search ${t.many}`} placeholder="Search any field…" value={q} onChange={(e) => setQ(e.target.value)} />
          {sheet && (
            <select aria-label={`Filter by ${statusHeader}`} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
          {filtered && <button className="link small" onClick={() => { setQ(''); setStatus(''); }}>Clear filters</button>}
        </div>
        {error ? <p className="error" role="alert">{error}</p>
          : !sheet ? <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /><span /></div>
          : (
            <>
              <p className="muted small" aria-live="polite">{filtered ? `${rows.length} of ${sheet.rows.length} ${t.many} match` : `${sheet.rows.length} ${t.many}`} · from the Google Sheet, {fmtWhen(sheet.fetched_at)}{backend.mode === 'demo' ? ` (demo: made-up ${t.many})` : ''}</p>
              {rows.length === 0 ? <Empty>{filtered ? `No ${t.many} match.` : `No ${t.many} yet.`}</Empty> : (
                <div className="table-wrap">
                  <table className="table academy-table">
                    <thead><tr>{order.map((c) => ({ c, h: c === STATUS ? statusHeader : sheet.headers[c] })).map(({ h, c }) => (
                      <th key={c} aria-sort={by.i === c ? (by.desc ? 'descending' : 'ascending') : 'none'}>
                        <button className="th-sort" onClick={() => setSort({ i: c, desc: by.i === c ? !by.desc : false })}>{h}{by.i === c ? (by.desc ? ' ↓' : ' ↑') : ''}</button>
                      </th>
                    ))}</tr></thead>
                    <tbody>
                      {rows.map(({ r, i }) => {
                        const who = rowLabel(sheet.headers, r) || `this ${t.one}`;
                        return (
                          <tr key={sheet.row_numbers[i]}>
                            {order.map((c) => {
                              if (c === STATUS) {
                                const v = statusOf(r), auto = !(statusCol >= 0 && r[statusCol]?.trim());
                                return (
                                  <td key="status" className="nowrap">
                                    <select className={`status-select ${tone(v)}`} aria-label={`${statusHeader} for ${who}`} value={v}
                                      title={auto && v ? 'From the End Date. Pick a status to set it in the sheet.' : undefined}
                                      onChange={(e) => saveStatus(i, e.target.value)}>
                                      {!v && <option value="">No status</option>}
                                      {[...new Set([...statusOptions, v].filter(Boolean))].map((o) => <option key={o} value={o}>{o}</option>)}
                                    </select>
                                  </td>
                                );
                              }
                              const h = sheet.headers[c];
                              const v = r[c] ?? '';
                              const kind = cellKind(h);
                              const isName = nameCols.includes(c);
                              return (
                                <EditableCell key={c} kind={kind} label={`${h} for ${who}`} value={v} options={[]} maxDate={null} required={isName}
                                  className={kind === 'textarea' ? 'notes-cell' : 'nowrap'}
                                  view={!v ? <span className="muted">{isName ? '(no name)' : '—'}</span>
                                    : isName ? <strong>{v}</strong>
                                    : /contract/i.test(h) && v.length <= 20 ? <span className={`topic-tag ${/^(pending|unsigned|not signed|n\/a)$/i.test(v) ? 'tag-muted' : ''}`}>{v}</span>
                                    : kind === 'textarea' ? <span className="clamp-1" title={v}>{v}</span>
                                    : v}
                                  onSave={(nv) => save(i, c, nv)} />
                              );
                            })}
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
      {addingField && sheet && <AddField which={which} sheet={sheet} onClose={() => setAddingField(false)} onAdded={load} />}
      {adding && sheet && <AddRow which={which} sheet={sheet} onClose={() => setAdding(false)} onAdded={(row, n) => {
        setSheet((s) => s && { ...s, rows: [...s.rows, row], row_numbers: [...s.row_numbers, n] });
        setQ(''); setStatus('');
      }} />}
    </div>
  );
}

function AddRow({ which, sheet, onClose, onAdded }: { which: DirectoryName; sheet: ClientSheet; onClose: () => void; onAdded: (row: string[], rowNumber: number) => void }) {
  const { backend, run } = useApp();
  const t = COPY[which];
  const statusCol = statusColumn(sheet.headers);
  const [v, setV] = useState<string[]>(() => sheet.headers.map((_, i) => (i === statusCol ? 'Active' : '')));
  const [busy, setBusy] = useState(false);
  const set = (i: number, x: string) => setV((a) => a.map((y, j) => (j === i ? x : y)));
  const req = requiredCols(sheet.headers);
  const short = sheet.headers.map((h, i) => ({ h, i })).filter(({ h }) => columnKind(h) !== 'long');
  const long = sheet.headers.map((h, i) => ({ h, i })).filter(({ h }) => columnKind(h) === 'long');
  return (
    <Modal title={`Add ${/^[aeiou]/.test(t.one) ? 'an' : 'a'} ${t.one}`} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        let res: { row: string[]; row_number: number } | undefined;
        const ok = await run(async () => { res = await backend.addDirectoryRow(which, v); },
          `${rowLabel(sheet.headers, v) || `New ${t.one}`} added${backend.mode === 'demo' ? '' : ' to the sheet'}`);
        setBusy(false);
        if (ok && res) { onAdded(res.row, res.row_number); onClose(); }
      }}>
        <div className="form-grid two">
          {short.map(({ h, i }) => {
            if (i === statusCol) return (
              <label key={i}>{h}
                <select value={v[i]} onChange={(e) => set(i, e.target.value)}>
                  {[...new Set(['Active', 'Inactive', ...suggestions(sheet, i)])].map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </label>
            );
            const kind = columnKind(h);
            const opts = kind === 'text' && !req.includes(i) ? suggestions(sheet, i) : [];
            return (
              <label key={i}>{h}{req.includes(i) ? ' *' : ''}
                <input type={kind === 'email' ? 'email' : kind === 'phone' ? 'tel' : kind === 'url' ? 'url' : 'text'} required={req.includes(i)} maxLength={500} autoComplete="off"
                  list={opts.length ? `${which}-opt-${i}` : undefined} value={v[i]} onChange={(e) => set(i, e.target.value)} />
                {opts.length > 0 && <datalist id={`${which}-opt-${i}`}>{opts.map((o) => <option key={o} value={o} />)}</datalist>}
              </label>
            );
          })}
        </div>
        {long.map(({ h, i }) => <label key={i}>{h}<textarea rows={3} maxLength={5000} value={v[i]} onChange={(e) => set(i, e.target.value)} /></label>)}
        <p className="muted small">Added as a new row at the bottom of the {t.source}{backend.mode === 'demo' ? ' (demo: in this browser only)' : ''}.
          {which === 'employees' ? ' Payroll and government ID numbers are entered in the sheet itself.' : ''}</p>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : `Add ${t.one}`}</button></div>
      </form>
    </Modal>
  );
}

/** Adds a new field: a new column at the end of the sheet, with this title. It then shows on every row, empty until filled in. */
function AddField({ which, sheet, onClose, onAdded }: { which: DirectoryName; sheet: ClientSheet; onClose: () => void; onAdded: () => void }) {
  const { backend, run } = useApp();
  const t = COPY[which];
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Add a field" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const ok = await run(async () => { await backend.addDirectoryField(which, name); }, `“${name.trim()}” added${backend.mode === 'demo' ? '' : ' to the sheet'}`);
        setBusy(false);
        if (ok) { onAdded(); onClose(); }
      }}>
        <label>Field name *
          <input required maxLength={80} autoFocus autoComplete="off" placeholder="e.g. Laptop issued, T-shirt size, Team" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted small">Adds a new column at the end of the {t.source}, after “{sheet.headers[sheet.headers.length - 1]}”. It shows for every {t.one}, empty until you fill it in{backend.mode === 'demo' ? ' (demo: in this browser only)' : ''}.
          Pay, rate and government ID fields can only be added in the sheet itself, and aren’t shown here.</p>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add field'}</button></div>
      </form>
    </Modal>
  );
}
