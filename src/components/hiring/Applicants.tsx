import { useEffect, useState } from 'react';
import { followLink, type ApplicantList, type Choice } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { fmtWhen, today } from '../../lib/time';
import { Empty, Modal } from '../ui';
import Applicant from './Applicant';
import { Loaded, Page, Pager, StageBadge, link, params, saveFile, useHiring } from './common';

/** Applications → Applicants: the list, or one applicant when the link names one (?ref=RA-2026-00001). */
export default function Applicants() {
  const ref = params().get('ref');
  return ref ? <Applicant key={ref} reference={ref} /> : <List />;
}

const KEYS = ['search', 'status', 'position', 'hours', 'sort', 'page'] as const;
function List() {
  const { backend, run } = useApp();
  const p = params();
  const q = Object.fromEntries(KEYS.map((k) => [k, p.get(k) ?? ''])) as Record<typeof KEYS[number], string>;
  const { data, error, loading, reload } = useHiring<ApplicantList>('applicants', q);
  const [text, setText] = useState(q.search);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof q>) => { window.location.hash = link('applicants', { ...q, page: '', ...change }); };
  useEffect(() => setText((t) => followLink(t, q.search)), [q.search]); // Back must not bring the old search back
  // Search once typing pauses.
  useEffect(() => { if (text.trim() === q.search) return; const t = setTimeout(() => set({ search: text.trim() }), 350); return () => clearTimeout(t); });
  const filtered = !!(q.search || q.status || q.position || q.hours);
  const reset = () => { setText(''); window.location.hash = link('applicants'); };

  const pick = (k: 'position' | 'hours' | 'sort', label: string, options: Choice[], any?: string) => (
    <select aria-label={label} value={q[k] || (any ? '' : options[0].key)} onChange={(e) => set({ [k]: e.target.value })}>
      {any && <option value="">{any}</option>}{options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
    </select>
  );
  const download = async () => {
    setBusy(true);
    const { page: _, ...filters } = q;
    const ok = await run(async () => saveFile(await backend.hiringFile({ path: 'export', method: 'POST', query: filters, data: { confirm_export: true } }), `remote-army-applications-${today()}.csv`), 'Applications exported');
    setBusy(false); if (ok) setExporting(false);
  };

  return (
    <Page title="Applicants" text="Everyone who applied through the Remote Army form. Click a row to read the full application, add notes or change their status.">
      <section className="card glass" aria-label="Applicants">
        <div className="card-head wrap">
          <div className="status-counts" role="group" aria-label="Filter by status">
            <button type="button" className={`status-pill ${q.status === '' ? 'on' : ''}`} onClick={() => set({ status: '' })}>All</button>
            {data?.statuses.map((s) => (
              <button key={s.key} type="button" className={`status-pill ${q.status === s.key ? 'on' : ''}`} aria-pressed={q.status === s.key} onClick={() => set({ status: q.status === s.key ? '' : s.key })}>{s.label}</button>
            ))}
          </div>
          <div className="row-end">
            <button className="btn btn-ghost btn-sm" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
            {data?.can.export && <button className="btn btn-primary btn-sm" onClick={() => setExporting(true)}>Export CSV</button>}
          </div>
        </div>
        <div className="enrollee-tools">
          <input type="search" aria-label="Search applicants" placeholder="Search name, email, WhatsApp, skills, tools or reference…" value={text} maxLength={160} onChange={(e) => setText(e.target.value)} />
          {filtered && <button className="link small" onClick={reset}>Clear filters</button>}
        </div>
        {data && <div className="form-row section-head">
            {pick('position', 'Filter by position', [...data.positions, { key: 'unassigned', label: 'Not specified / previous roles' }], 'All positions')}
            {pick('hours', 'Filter by weekly hours', data.hours, 'Any weekly hours')}
            {pick('sort', 'Sort applicants', [{ key: 'newest', label: 'Newest first' }, { key: 'oldest', label: 'Oldest first' }])}
        </div>}
        <Loaded data={data} error={error}>{(d) => d.rows.length === 0 ? <Empty>{filtered ? 'No applicants match.' : 'No applications yet. New ones appear here.'}</Empty> : (
          <div className="stack">
            <p className="muted small" aria-live="polite">{d.total} {d.total === 1 ? 'applicant' : 'applicants'}{filtered ? ' match' : ''}{backend.mode === 'demo' ? ' (demo: made-up people)' : ''}</p>
            <div className="table-wrap">
              <table className="table academy-table enrollee-table">
                <thead><tr>{['Status', 'Name', 'Position', 'Email', 'WhatsApp', 'Weekly hours', 'Expected rate', 'Applied'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {d.rows.map((a) => {
                    const open = () => { window.location.hash = link('applicants', { ref: a.reference }); };
                    return (
                      <tr key={a.reference} tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) open(); }} onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === 'Enter') open(); }}>
                        <td className="nowrap"><StageBadge s={a.status} /></td>
                        <td className="nowrap"><strong>{a.name}</strong><div className="muted small">{a.reference}</div></td>
                        <td className="nowrap">{a.position ?? <span className="muted">—</span>}</td>
                        <td className="nowrap"><a href={`mailto:${a.email}`}>{a.email}</a></td>
                        <td className="nowrap">{a.mobile}</td>
                        <td className="nowrap">{a.hours ?? <span className="muted">—</span>}</td>
                        <td className="nowrap">{a.rate || <span className="muted">—</span>}</td>
                        <td className="nowrap">{a.applied_at ? fmtWhen(a.applied_at) : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager page={d.page} pages={d.pages} go={(n) => set({ page: String(n) })} />
          </div>
        )}</Loaded>
      </section>
      {exporting && data && (
        <Modal title="Export applications?" onClose={() => setExporting(false)}>
          <div className="stack">
            <p>Download a CSV of {data.total} {data.total === 1 ? 'application' : 'applications'}{filtered ? ' matching your filters' : ''}, on every page, with all their details?</p>
            <p className="muted small">The file holds personal data. Keep it private and delete it when you’re done. The export is recorded in Hiring activity.</p>
            <div className="row-end"><button className="btn btn-ghost" onClick={() => setExporting(false)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={download}>{busy ? 'Exporting…' : 'Download CSV'}</button></div>
          </div>
        </Modal>
      )}
    </Page>
  );
}
