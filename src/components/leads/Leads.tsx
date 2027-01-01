import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ANY_LEAD, LEAD_NICHES, LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES, leadsCsv, type Lead, type LeadDue, type LeadFields, type LeadQuery, type LeadStatus } from '../../lib/leads';
import { CAMPAIGN_STATES, addedText } from '../../lib/campaigns';
import { followLink } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { fmtDay, manilaDay, today } from '../../lib/time';
import { Badge, Empty, Modal } from '../ui';
import { Loaded, Page, Pager, params, saveFile } from '../hiring/common';
import { campaignLink, count } from '../campaigns/common';
import Board from './Board';
import Guide from './Guide';
import ImportLeads from './ImportLeads';
import LeadForm from './LeadForm';
import LeadPage from './LeadPage';
import { FollowUp, GuideLink, LeadBadge, NoContact, Options, lastList, leadLink, readQuery, useLoad, useOwners, useReturn, type View } from './common';

/** Lead Generation → Leads: the list, board and follow-ups, one lead when the link names one (?lead=…), or the guide (?view=guide). */
export default function Leads() {
  const p = params(), id = p.get('lead');
  return id ? <LeadPage key={id} id={id} /> : p.get('view') === 'guide' ? <Guide /> : <Browse />;
}

const many = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'lead' : 'leads'}`;
const VIEWS: [View, string][] = [['', 'List'], ['board', 'Board'], ['follow-ups', 'Follow-ups']];
const DUES: [Exclude<LeadDue, ''>, string][] = [['overdue', 'Overdue'], ['today', 'Today'], ['week', 'Next 7 days']];

const dash = <span className="muted">—</span>;
type Column = 'Name' | 'Status' | 'Contact' | 'Niche' | 'Source' | 'Priority' | 'Follow-up' | 'Assigned to' | 'Added';
/** The list's columns. hide-sm: not on a phone, where they'd push the others out of sight; they're on the lead's page. */
const COLUMNS: Record<Column, { cls?: string; cell: (l: Lead, name: (id: string) => string) => ReactNode }> = {
  Name: { cls: 'lead-name', cell: (l) => <><strong>{l.name}</strong>{l.company && <div className="muted small">{l.company}</div>}</> },
  Status: { cls: 'nowrap', cell: (l) => <><LeadBadge s={l.status} />{l.do_not_contact && <div><Badge kind="alert">Do not contact</Badge></div>}</> },
  Contact: { cls: 'lead-contact', cell: (l) => <>{l.email && <a href={`mailto:${encodeURIComponent(l.email)}`} title={l.email}>{l.email}</a>}{l.phone && <div className="muted small">{l.phone}</div>}{!l.email && !l.phone && l.links && <span className="muted">Link only</span>}<NoContact l={l} /></> },
  Niche: { cls: 'hide-sm', cell: (l) => l.niche ?? dash },
  Source: { cls: 'nowrap hide-sm', cell: (l) => l.source ?? dash },
  Priority: { cls: 'hide-sm', cell: (l) => l.priority ?? dash },
  'Follow-up': { cls: 'nowrap', cell: (l) => <FollowUp l={l} /> },
  'Assigned to': { cls: 'nowrap', cell: (l, name) => (l.owner ? name(l.owner) : dash) },
  Added: { cls: 'nowrap hide-sm', cell: (l) => fmtDay(manilaDay(l.created_at)) },
};

function Browse() {
  const { backend, run, person } = useApp();
  const p = params(), view = (VIEWS.find(([v]) => v === p.get('view'))?.[0] ?? '') as View, page = Math.max(1, Number(p.get('page')) || 1);
  const asked = readQuery(p), to = p.get('to') ?? ''; // to: opened from a campaign with “+ Add leads”
  // Follow-ups is the list of what's due, soonest first; the board has a column per status.
  const q: LeadQuery = view === 'follow-ups' ? { ...asked, due: asked.due || 'overdue', sort: asked.sort || 'follow-up' } : view === 'board' ? { ...asked, status: '', due: '' } : asked;
  const counts = useLoad('counts', () => backend.leadCounts());
  const list = useLoad(view === 'board' ? 'board' : JSON.stringify([q, page]), async () => (view === 'board' ? null : backend.leads(q, page)));
  const [text, setText] = useState(q.search);
  const [open, setOpen] = useState<'add' | 'import' | 'export' | 'bulk' | 'campaign' | null>(null);
  const [busy, setBusy] = useState(false), [more, setMore] = useState(false); // more: the filters, folded away on a phone
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [whole, setWhole] = useState(false); // every lead that matches, not only this page's
  const owners = useOwners([...(counts.data?.owners ?? []), q.owner === 'none' ? '' : q.owner]); // everyone who has leads, also someone who left
  const here = leadLink({ ...asked, view, page, to });
  useEffect(() => { lastList.link = here; setPicked(new Set()); setWhole(false); }, [here]);
  const set = (change: Partial<LeadQuery> & { page?: number; view?: View }) => { window.location.hash = leadLink({ ...asked, view, to, ...change }); };
  useEffect(() => setText((t) => followLink(t, q.search)), [q.search]);
  useEffect(() => { if (text.trim() === q.search) return; const t = setTimeout(() => set({ search: text.trim() }), 350); return () => clearTimeout(t); });
  const refresh = () => { list.reload(); counts.reload(); setPicked(new Set()); setWhole(false); };
  const filtered = Object.keys(ANY_LEAD).some((k) => k !== 'sort' && !(k === 'due' && view === 'follow-ups') && q[k as keyof LeadQuery]);
  const d = view === 'board' ? null : list.data, c = counts.data;
  const onPage = d?.rows.map((l) => l.id) ?? [], all = onPage.length > 0 && onPage.every((id) => picked.has(id));
  const chosen = whole ? d?.total ?? 0 : picked.size;

  const inUse = (['niche', 'source', 'priority', 'owner'] as const).filter((k) => q[k]).length;
  useReturn(!!d);
  const pills = useRef<HTMLDivElement>(null); // on a phone the statuses are one row that scrolls: keep the chosen one in sight
  useEffect(() => { const row = pills.current, on = row?.querySelector<HTMLElement>('.on'); if (row && on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 16; }, [q.status, q.missing, view]);

  const columns = (Object.keys(COLUMNS) as Column[]).sort((a, b) => (view === 'follow-ups' ? +(b === 'Name') - +(a === 'Name') || +(b === 'Follow-up') - +(a === 'Follow-up') : 0)); // there, the date comes right after the name
  const name = (id: string) => person(id)?.full_name ?? 'Someone';

  const pick = (k: 'niche' | 'source' | 'priority', label: string, any: string, options: readonly string[]) => (
    <select aria-label={label} value={q[k]} onChange={(e) => set({ [k]: e.target.value })}><option value="">{any}</option><Options list={options} now={q[k]} /></select>
  );
  const download = async () => {
    setBusy(true);
    const ok = await run(async () => saveFile(new Blob([leadsCsv(await backend.exportLeads(q), (id) => person(id)?.full_name ?? '')], { type: 'text/csv' }), `remote-army-leads-${today()}.csv`), 'Leads exported');
    setBusy(false); if (ok) setOpen(null);
  };

  return (
    <Page title="Leads" text={<>Everyone Lead Generation is reaching out to. Click a lead to read its details, log a call or email, and set the next follow-up. <GuideLink /></>}>
      <section className="card glass" aria-label="Leads">
        <div className="card-head wrap">
          <div className="seg" role="group" aria-label="View">{VIEWS.map(([v, t]) => <button key={v} type="button" className={v === view ? 'on' : ''} aria-pressed={v === view} onClick={() => set({ view: v, due: '', sort: '', status: '' })}>{t}</button>)}</div>
          <div className="row-end lead-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => setOpen('import')}>Import</button>
            <button className="btn btn-ghost btn-sm" disabled={!d?.total} onClick={() => setOpen('export')}>Export CSV</button>
            <button className="btn btn-primary btn-sm" onClick={() => setOpen('add')}>+ Add lead</button>
          </div>
        </div>
        {to && <PickedFor id={to} />}
        {view === 'follow-ups' && <MessagesToo />}
        {counts.error && <p className="error" role="alert">{counts.error}</p>}
        {view === '' && <div ref={pills} className="status-counts section-head lead-pills lead-statuses" role="group" aria-label="Filter by status">
          <button type="button" className={`status-pill ${q.status === '' && !q.missing ? 'on' : ''}`} aria-pressed={!q.status && !q.missing} onClick={() => set({ status: '', missing: '' })}>All{c && <span className="muted">{Object.values(c.statuses).reduce((a, b) => a + b, 0)}</span>}</button>
          {LEAD_STATUSES.map((s) => <button key={s} type="button" className={`status-pill ${q.status === s ? 'on' : ''}`} aria-pressed={q.status === s} onClick={() => set({ status: q.status === s ? '' : s })}>{s}{c && <span className="muted">{c.statuses[s] ?? 0}</span>}</button>)}
          <button type="button" className={`status-pill ${q.missing ? 'on' : ''}`} aria-pressed={!!q.missing} onClick={() => set({ missing: q.missing ? '' : '1' })}>No contact info{c && <span className="muted">{c.missing}</span>}</button>
        </div>}
        {view === 'follow-ups' && <div className="status-counts section-head lead-pills" role="group" aria-label="When it’s due">
          {DUES.map(([k, t]) => <button key={k} type="button" className={`status-pill ${q.due === k ? 'on' : ''}`} aria-pressed={q.due === k} onClick={() => set({ due: k })}>{t}{c && <span className="muted">{c[k]}</span>}</button>)}
        </div>}
        <div className="enrollee-tools">
          <input type="search" aria-label="Search leads" placeholder="Search name, company or email…" title="Also searches phone, links, country and notes" value={text} maxLength={160} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn btn-ghost btn-sm lead-more" aria-expanded={more} aria-controls="lead-filters" onClick={() => setMore(!more)}>{more ? 'Hide filters' : `Filters and sorting${inUse ? ` · ${inUse} on` : ''}`}</button>
          {filtered && <button className="link small" onClick={() => { setText(''); window.location.hash = leadLink({ view, to }); }}>Clear filters</button>}
        </div>
        <div id="lead-filters" className={`form-row section-head lead-filters ${more ? 'is-open' : ''}`}>
          {pick('niche', 'Filter by niche', 'All niches', LEAD_NICHES)}
          {pick('source', 'Filter by lead source', 'All sources', LEAD_SOURCES)}
          {pick('priority', 'Filter by priority', 'Any priority', LEAD_PRIORITIES)}
          <select aria-label="Filter by who it’s assigned to" value={q.owner} onChange={(e) => set({ owner: e.target.value })}><option value="">Assigned: anyone</option><option value="none">Nobody yet</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select>
          {view !== 'board' && <select aria-label="Sort leads" value={q.sort} onChange={(e) => set({ sort: e.target.value as LeadQuery['sort'] })}>
            {view === '' && <option value="">Newest first</option>}<option value="follow-up">Follow-up date</option><option value="name">Name</option><option value="oldest">Oldest first</option>
          </select>}
        </div>
        {view === 'board' ? <Board q={q} onMoved={counts.reload} /> : (
          <Loaded data={d} error={list.error}>{(d) => d.rows.length === 0 ? <Empty>{filtered ? 'No leads match.' : view === 'follow-ups' ? 'Nothing due here.' : 'No leads yet. Add one, or import a CSV.'}</Empty> : (
            <div className="stack">
              <div className={`row-between lead-bulk ${chosen > 0 ? 'is-on' : ''}`}>
                <p className="muted small" aria-live="polite">{many(d.total)}{filtered ? (d.total === 1 ? ' matches' : ' match') : ''}{backend.mode === 'demo' ? ' (demo: made-up people)' : ''}{chosen > 0 && ` · ${chosen.toLocaleString('en-US')} selected`}</p>
                {chosen > 0 && <div className="chips">
                  {all && !whole && d.total > onPage.length && <button className="link small" onClick={() => setWhole(true)}>Select all {many(d.total)}</button>}
                  <button className="link small" onClick={() => { setPicked(new Set()); setWhole(false); }}>Clear</button>
                  <button className={`btn btn-sm ${to ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setOpen('campaign')}>Add to campaign…</button>
                  <button className={`btn btn-sm ${to ? 'btn-ghost' : 'btn-primary'}`} onClick={() => setOpen('bulk')}>Assign or change…</button>
                </div>}
              </div>
              <div className="table-wrap">
                <table className="table academy-table enrollee-table">
                  <thead><tr>
                    <th scope="col" className="lead-pick"><label className="lead-tick"><input className="tick" type="checkbox" aria-label="Select every lead on this page" checked={all} onChange={() => { setWhole(false); setPicked(new Set(all ? [] : onPage)); }} /></label></th>
                    {columns.map((h) => <th key={h} scope="col" className={COLUMNS[h].cls}>{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {d.rows.map((l) => {
                      const go = () => { lastList.lead = l.id; window.location.hash = leadLink({ lead: l.id }); };
                      return (
                        <tr key={l.id} data-lead={l.id} tabIndex={0} onClick={(e) => { if (!(e.target as HTMLElement).closest('a, input, .lead-pick')) go(); }} onKeyDown={(e) => { if (e.target === e.currentTarget && e.key === 'Enter') go(); }}>
                          <td className="lead-pick"><label className="lead-tick"><input className="tick" type="checkbox" aria-label={`Select ${l.name}`} checked={whole || picked.has(l.id)} onChange={() => { const next = new Set(whole ? onPage : picked); if (!next.delete(l.id)) next.add(l.id); setWhole(false); setPicked(next); }} /></label></td>
                          {columns.map((h) => <td key={h} className={COLUMNS[h].cls}>{COLUMNS[h].cell(l, name)}</td>)}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pager page={d.page} pages={d.pages} go={(n) => set({ page: n })} />
            </div>
          )}</Loaded>
        )}
      </section>
      {open === 'add' && <LeadForm onClose={() => setOpen(null)} onSaved={(id) => { window.location.hash = leadLink({ lead: id }); }} />}
      {open === 'import' && <ImportLeads onClose={() => setOpen(null)} onDone={() => { setOpen(null); refresh(); }} />}
      {open === 'bulk' && <Bulk n={chosen} onClose={() => setOpen(null)} onSave={async (patch) => {
        if (await run(() => backend.updateLeads(whole ? q : [...picked], patch), (n) => `${many(n)} changed`)) { setOpen(null); refresh(); }
      }} />}
      {open === 'campaign' && <ToCampaign n={chosen} start={to} onClose={() => setOpen(null)} onAdd={async (id) => {
        if (await run(() => backend.addToCampaign(id, whole ? q : [...picked]), addedText)) { setOpen(null); if (id === to) window.location.hash = campaignLink({ campaign: id }); else refresh(); }
      }} />}
      {open === 'export' && d && (
        <Modal title="Export leads?" onClose={() => setOpen(null)}>
          <div className="stack">
            <p>Download a CSV of {many(d.total)}{filtered || view ? ' matching your filters' : ''}, on every page, with all their details?</p>
            <p className="muted small">The file holds personal data. Keep it private and delete it when you’re done.</p>
            <div className="row-end"><button className="btn btn-ghost" onClick={() => setOpen(null)}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={download}>{busy ? 'Exporting…' : 'Download CSV'}</button></div>
          </div>
        </Modal>
      )}
    </Page>
  );
}

/** Opened from a campaign: says which one the leads are for, and the way back. */
function PickedFor({ id }: { id: string }) {
  const { backend } = useApp(), { data } = useLoad('campaigns', () => backend.campaigns());
  const c = data?.find((x) => x.id === id && x.state !== 'ended');
  return c ? <div className="report section-head"><div className="row-between lead-head"><span>Adding leads to <strong>{c.name}</strong>. In the list, tick the ones you want, then press “Add to campaign…”.</span><a className="link small camp-nowrap" href={campaignLink({ campaign: id })}>Back to the campaign</a></div></div> : null;
}

/** Campaign messages are another list, so it's named here. */
function MessagesToo() {
  const { backend } = useApp(), n = useLoad('today', () => backend.campaignToday()).data?.length ?? 0;
  return n ? <p className="small section-head">{count(n, 'campaign message')} {n === 1 ? 'is' : 'are'} waiting today too. <a className="link" href={campaignLink()}>Open Campaigns</a></p> : null;
}

function ToCampaign({ n, start, onClose, onAdd }: { n: number; start: string; onClose: () => void; onAdd: (id: string) => Promise<void> }) {
  const { backend } = useApp();
  const { data, error } = useLoad('campaigns', () => backend.campaigns());
  const [id, setId] = useState(start), [busy, setBusy] = useState(false);
  return (
    <Modal title={`Add ${many(n)} to a campaign`} onClose={onClose}>
      <Loaded data={data} error={error}>{(all) => {
        const open = all.filter((c) => c.state !== 'ended'), now = open.some((c) => c.id === id) ? id : open[0]?.id;
        return !now ? <div className="stack"><p>There’s no campaign to add them to yet.</p><div className="row-end"><a className="btn btn-primary" href={campaignLink({ view: 'campaigns' })}>Go to Campaigns</a></div></div> : (
          <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onAdd(now); setBusy(false); }}>
            <label>Campaign<select value={now} onChange={(e) => setId(e.target.value)}>{open.map((c) => <option key={c.id} value={c.id}>{c.name} ({CAMPAIGN_STATES[c.state].toLowerCase()})</option>)}</select></label>
            <p className="muted small">Left out by themselves: people marked do not contact, already in a campaign, who replied or are finished, or have no email when the campaign sends one.</p>
            <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : `Add ${many(n)}`}</button></div>
          </form>
        );
      }}</Loaded>
    </Modal>
  );
}

/** One change for many leads: who has them, their status, or when to follow up. */
function Bulk({ n, onClose, onSave }: { n: number; onClose: () => void; onSave: (patch: Partial<LeadFields>) => Promise<void> }) {
  const owners = useOwners();
  const [owner, setOwner] = useState(''), [status, setStatus] = useState(''), [due, setDue] = useState(''), [busy, setBusy] = useState(false);
  const patch: Partial<LeadFields> = { ...(owner && { owner: owner === 'none' ? null : owner }), ...(status && { status: status as LeadStatus }), ...(due && { next_follow_up: due }) };
  return (
    <Modal title={`Change ${many(n)}`} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onSave(patch); setBusy(false); }}>
        <label>Assign to<select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Leave as is</option><option value="none">Nobody</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select></label>
        <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Leave as is</option><Options list={LEAD_STATUSES} /></select></label>
        <label>Next follow-up<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        <p className="muted small">Only what you fill in changes, for all {many(n)}.</p>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !Object.keys(patch).length}>{busy ? 'Saving…' : `Change ${many(n)}`}</button></div>
      </form>
    </Modal>
  );
}
