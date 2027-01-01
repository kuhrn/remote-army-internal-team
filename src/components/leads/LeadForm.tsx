import { useState } from 'react';
import { LEAD_NICHES, LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES, cleanLead, leadKey, type Lead, type LeadFields } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { FormModal } from './dialogs';
import { Options, leadLink, useOwners } from './common';

const BLANK: LeadFields = { name: '', company: null, email: null, phone: null, links: null, country: null, niche: null, source: null, priority: null, status: 'New', notes: null, first_contact: null, next_follow_up: null, owner: null };

/** Adds a lead, or edits one. A lead that seems to be here already is pointed out; nothing is merged. */
export default function LeadForm({ lead, onClose, onSaved }: { lead?: Lead; onClose: () => void; onSaved: (id: string) => void }) {
  const { backend, run } = useApp();
  const [start] = useState<LeadFields>(() => (lead ? (Object.fromEntries(Object.keys(BLANK).map((k) => [k, lead[k as keyof LeadFields]])) as unknown as LeadFields) : BLANK));
  const [f, setF] = useState(start);
  const [twin, setTwin] = useState<{ key: string; lead: Lead | null } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const owners = useOwners([lead?.owner]), changed = (Object.keys(BLANK) as (keyof LeadFields)[]).some((k) => (f[k] ?? '') !== (start[k] ?? ''));
  const bind = (k: keyof LeadFields) => ({ value: f[k] ?? '', onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  const save = async () => {
    setError('');
    let now: LeadFields;
    try { now = cleanLead(f); } catch (e) { setError((e as Error).message); return; }
    setBusy(true);
    try {
      const key = leadKey(now);
      if (key !== twin?.key && (!lead || key !== leadKey(lead)) && (await backend.leadKeysTaken([key])).length) {
        setTwin({ key, lead: now.email ? await backend.leadWithEmail(now.email) : null }); return;
      }
      if (!lead) { let id = ''; if (await run(async () => { id = (await backend.addLead(now)).id; }, 'Lead added')) onSaved(id); return; }
      // Only what changed is sent, so a colleague's edit to another field stays.
      const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== start[k as keyof LeadFields])) as Partial<LeadFields>;
      if (!Object.keys(changed).length || await run(() => backend.updateLeads([lead.id], changed), 'Lead saved')) onSaved(lead.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <FormModal title={lead ? 'Edit lead' : 'Add a lead'} changed={changed} onClose={onClose}>{(close) => (
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="form-row lead-fields">
          <label>Name<input required maxLength={200} {...bind('name')} /></label>
          <label>Company<input maxLength={300} {...bind('company')} /></label>
          <label>Email<input type="email" maxLength={320} {...bind('email')} /></label>
          <label>Phone<input maxLength={100} {...bind('phone')} /></label>
          <label>Country<input maxLength={100} {...bind('country')} /></label>
          <label>Status<select {...bind('status')}><Options list={LEAD_STATUSES} /></select></label>
          <label>Priority<select {...bind('priority')}><option value="">Not set</option><Options list={LEAD_PRIORITIES} /></select></label>
          <label>Niche<select {...bind('niche')}><option value="">Not set</option><Options list={LEAD_NICHES} now={start.niche} /></select></label>
          <label>Lead source<select {...bind('source')}><option value="">Not set</option><Options list={LEAD_SOURCES} now={start.source} /></select></label>
          <label>First contact<input type="date" {...bind('first_contact')} /></label>
          <label>Next follow-up<input type="date" {...bind('next_follow_up')} /></label>
          <label>Assigned to<select {...bind('owner')}><option value="">Nobody yet</option>{owners.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label>
        </div>
        <label>Links<textarea rows={2} maxLength={2000} placeholder="Website, LinkedIn profile…" {...bind('links')} /></label>
        <label>Notes<textarea rows={4} maxLength={10000} {...bind('notes')} /></label>
        {twin && <p className="error" role="alert">
          {twin.lead ? <>This email is already used by <a href={leadLink({ lead: twin.lead.id })} target="_blank" rel="noopener">{twin.lead.name}{twin.lead.company && ` · ${twin.lead.company}`}</a>.</> : 'A lead with this name and company is already here.'} Save again only if this is really another lead.
        </p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={close}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : twin ? 'Save anyway' : lead ? 'Save changes' : 'Add lead'}</button></div>
      </form>
    )}</FormModal>
  );
}
