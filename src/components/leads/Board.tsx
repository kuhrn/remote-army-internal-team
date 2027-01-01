import { useState } from 'react';
import { LEAD_STATUSES, type Lead, type LeadQuery, type LeadStatus } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { Loaded } from '../hiring/common';
import { FollowUp, LeadBadge, NoContact, Options, lastList, leadLink, useLoad, useReturn } from './common';

const SHOWN = 20;
/** The leads by status, like Notion's Pipeline Board. Drag a card, or use its status list. */
export default function Board({ q, onMoved }: { q: LeadQuery; onMoved: () => void }) {
  const { backend, run, person } = useApp();
  const { data, error, reload } = useLoad(JSON.stringify(q), () => Promise.all(LEAD_STATUSES.map((status) => backend.leads({ ...q, status }, 1, SHOWN))));
  const [over, setOver] = useState<LeadStatus | null>(null);
  useReturn(!!data);
  const move = async (id: string, status: LeadStatus) => { if (await run(() => backend.updateLeads([id], { status }), `Moved to ${status}`)) { reload(); onMoved(); } };
  const card = (l: Lead) => (
    <article key={l.id} className="lead-card" data-lead={l.id} tabIndex={-1} draggable onDragStart={(e) => { e.dataTransfer.setData('text/lead', `${l.id} ${l.status}`); e.dataTransfer.effectAllowed = 'move'; }}>
      <a href={leadLink({ lead: l.id })} draggable={false} onClick={() => { lastList.lead = l.id; }}><strong>{l.name}</strong></a>
      {l.company && <span className="small muted">{l.company}</span>}
      <NoContact l={l} />
      {l.next_follow_up && <span className="small">Follow-up: <FollowUp l={l} /></span>}
      {l.owner && <span className="small muted">{person(l.owner)?.full_name}</span>}
      <select aria-label={`Status of ${l.name}`} value={l.status} onChange={(e) => move(l.id, e.target.value as LeadStatus)}><Options list={LEAD_STATUSES} /></select>
    </article>
  );
  return (
    <Loaded data={data} error={error}>{(lists) => (
      <div className="lead-board" tabIndex={0} role="group" aria-label="Leads by status">
        {LEAD_STATUSES.map((s, i) => (
          <section key={s} className={`lead-col ${over === s ? 'is-over' : ''}`} aria-label={s}
            onDragOver={(e) => { if (e.dataTransfer.types.includes('text/lead')) { e.preventDefault(); setOver(s); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={(e) => { e.preventDefault(); setOver(null); const [id, ...from] = e.dataTransfer.getData('text/lead').split(' '); if (id && from.join(' ') !== s) move(id, s); }}>
            <header className="row-between"><LeadBadge s={s} /><span className="muted small">{lists[i].total}</span></header>
            {lists[i].rows.map(card)}
            {lists[i].total > SHOWN && <a className="link small" href={leadLink({ ...q, status: s })}>See all {lists[i].total} in the list</a>}
          </section>
        ))}
      </div>
    )}</Loaded>
  );
}
