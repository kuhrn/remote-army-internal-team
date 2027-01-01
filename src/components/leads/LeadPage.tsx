import { useEffect, useState } from 'react';
import { LEAD_ACTIVITIES, LEAD_DONE, LEAD_STATUSES, leadKey, nextFollowUp, nextStatus, type Lead, type LeadActivity, type LeadEvent, type LeadLog, type LeadStatus } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { addDays, fmtDay, fmtWhen, today } from '../../lib/time';
import { Badge, Empty, Section } from '../ui';
import { Loaded } from '../hiring/common';
import { campaignLink, notNowText } from '../campaigns/common';
import LeadForm from './LeadForm';
import { Sure } from './dialogs';
import { FollowUp, LeadBadge, Linked, NoContact, Options, lastList, useLoad } from './common';

/** One lead: details, what happened so far, and logging what's next. */
export default function LeadPage({ id }: { id: string }) {
  const { backend, run, person, isAdmin, store } = useApp();
  const { data, error, reload } = useLoad(id, async () => { const d = await backend.lead(id); if (!d) throw new Error('This lead isn’t here. It may have been deleted.'); return d; });
  const [open, setOpen] = useState<'edit' | 'delete' | 'block' | 'not now' | LeadEvent | null>(null), shut = () => setOpen(null);
  const camps = useLoad(`campaigns ${id}`, () => backend.leadCampaigns(id));
  useEffect(() => { window.scrollTo(0, 0); }, []); // in braces: newer browsers give back a promise, which React would take for a cleanup
  const who = (p: string | null) => (p ? person(p)?.full_name ?? 'Someone' : 'System');
  const again = () => { reload(); camps.reload(); };
  const act = async (fn: () => Promise<unknown>, said: string) => { const ok = await run(fn, said); if (ok) again(); return ok; };
  const notNow = async () => { if (await run(() => backend.notNow(id), notNowText(data!.lead.name))) { shut(); again(); } };
  const remove = async () => { if (await run(() => backend.deleteLead(id), 'Lead deleted')) window.location.hash = lastList.link; };

  return (
    <div className="stack-lg">
      <p><a href={lastList.link}>‹ All leads</a></p>
      <Loaded data={data} error={error}>{({ lead: l, events }) => (
        <>
          <div className="row-between lead-head">
            <div className="page-head"><h1>{l.name}</h1><p className="muted">{l.company ? `${l.company} · ` : ''}added {fmtWhen(l.created_at)}</p></div>
            <div className="chips"><LeadBadge s={l.status} />{l.do_not_contact && <Badge kind="alert">Do not contact</Badge>}<NoContact l={l} />
              <button className="btn btn-ghost btn-sm" onClick={() => setOpen('edit')}>Edit</button>{!l.do_not_contact && !LEAD_DONE.includes(l.status) && l.status !== 'New' && <button className="btn btn-ghost btn-sm" title="They answered “not now”: contact them again in a month" onClick={() => setOpen('not now')}>Not now</button>}{!l.do_not_contact && <button className="btn btn-ghost btn-sm" onClick={() => setOpen('block')}>Do not contact</button>}<button className="btn btn-ghost btn-sm danger" onClick={() => setOpen('delete')}>Delete</button></div>
          </div>
          <div className="dept-grid">
            <div className="stack-lg">
              <Log l={l} onSave={async (e) => {
                let why = '';
                await run(async () => { try { await backend.logLead(l.id, e); } catch (x) { why = (x as Error).message; throw x; } }, 'Saved to the history');
                again(); return why;
              }} />
              <Section title="History">
                <div className="stack">
                  {events.length === 0 && <Empty>Nothing logged yet.</Empty>}
                  {events.map((e) => (
                    <div key={e.id} className="report">
                      <div className="chips"><Badge kind={e.activity === 'status' ? 'muted' : 'olive'}>{e.activity === 'status' ? 'Status changed' : LEAD_ACTIVITIES[e.activity].label}</Badge>
                        {e.activity === 'status' && <span className="small">{e.from_status} → <strong>{e.to_status}</strong></span>}</div>
                      {e.body && <p className="pre"><Linked text={e.body} /></p>}
                      <div className="muted small">{who(e.user_id)} · {fmtWhen(e.created_at)}
                        {canRemove(e, store.me.id, isAdmin) && <> · <button className="link small danger" onClick={() => setOpen(e)}>Remove</button></>}</div>
                    </div>
                  ))}
                  <p className="muted small">Added by {who(l.created_by)} · {fmtWhen(l.created_at)}</p>
                </div>
              </Section>
            </div>
            <Section title="Details">
              <div className="stack">
                {([
                  ['Email', l.email && <a className="link" href={`mailto:${encodeURIComponent(l.email)}`}>{l.email}</a>], ['Phone', l.phone && <a className="link" href={`tel:${l.phone.replace(/[^\d+]/g, '')}`}>{l.phone}</a>], ['Country', l.country], ['Niche', l.niche], ['Lead source', l.source],
                  ['Priority', l.priority], ['Assigned to', l.owner && who(l.owner)], ['First contact', l.first_contact && fmtDay(l.first_contact)], ['Next follow-up', l.next_follow_up && <FollowUp l={l} />],
                ] as const).map(([k, v]) => <div key={k} className="row-between small"><span className="muted">{k}</span><strong className="lead-value">{v || '—'}</strong></div>)}
                {camps.error && <p className="error" role="alert">{camps.error}</p>}
                {!!camps.data?.length && <div className="report"><h5>Campaigns</h5>{camps.data.map((c) => <p key={c.campaign_id} className="lead-value"><a className="link" href={campaignLink({ campaign: c.campaign_id })}>{c.campaign}</a> <span className="muted">· {c.state === 'done' ? 'finished' : c.state === 'stopped' ? `stopped: ${c.reason}` : `step ${c.step} of ${c.steps}${c.due ? `, ${fmtDay(c.due)}` : ', waiting to start'}`}</span></p>)}</div>}
                <div className="report"><h5>Links</h5><p className="pre lead-value">{l.links ? <Linked text={l.links} /> : <span className="muted">None</span>}</p></div>
                <div className="report"><h5>Notes</h5><p className="pre lead-value">{l.notes ? <Linked text={l.notes} /> : <span className="muted">None</span>}</p></div>
              </div>
            </Section>
          </div>
          {open === 'edit' && <LeadForm lead={l} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); again(); }} />}
          {open === 'not now' && <Sure title="Not now?" yes="Contact in a month" onClose={shut} onYes={notNow}><p><strong>{l.name}</strong>{l.company && ` · ${l.company}`}</p><p>Use this when they answered “not now”. Their current follow-ups stop, and they come back in a month.</p></Sure>}
          {open === 'block' && <Sure title="Do not contact this person?" yes="Do not contact" onClose={shut} onYes={async () => { if (await act(() => backend.block({ key: leadKey(l), label: l.name + (l.company ? ` · ${l.company}` : ''), reason: null }), 'Won’t be contacted again')) shut(); }}>
            <p><strong>{l.name}</strong>{l.company && ` · ${l.company}`}</p><p>Their follow-ups stop, and they can’t be added to any campaign. You can undo this in Campaigns → Do not contact.</p></Sure>}
          {open === 'delete' && <Sure title="Delete this lead?" yes="Delete lead" danger onClose={shut} onYes={remove}>
            <p><strong>{l.name}</strong>{l.company && ` · ${l.company}`}</p><p>This permanently deletes the lead and its history. It can’t be undone. To keep the record, set the status to Not Interested instead.</p></Sure>}
          {open && typeof open === 'object' && <Sure title="Remove this from the history?" yes="Remove" danger onClose={shut} onYes={async () => { if (await act(() => backend.deleteLeadEvent(open.id), 'Removed from the history')) shut(); }}>
            <p>{open.activity !== 'status' && LEAD_ACTIVITIES[open.activity].label} · {fmtWhen(open.created_at)}</p>{open.body && <p className="pre lead-value">{open.body}</p>}<p>It can’t be undone. The lead itself stays as it is.</p></Sure>}
        </>
      )}</Loaded>
    </div>
  );
}

const canRemove = (e: LeadEvent, me: string, admin: boolean) => e.activity !== 'status' && (admin || e.user_id === me);

/** onSave gives back what went wrong, or ''. What was typed stays until it's saved. */
function Log({ l, onSave }: { l: Lead; onSave: (e: LeadLog) => Promise<string> }) {
  const [activity, setActivity] = useState<LeadActivity>('email');
  const [body, setBody] = useState('');
  const [picked, setPicked] = useState<LeadStatus | null>(null), [date, setDue] = useState<string | null>(null); // null: not touched, so what's suggested
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const status = picked ?? nextStatus(l.status, activity), suggested = nextFollowUp(l.next_follow_up, activity, status, today(), addDays(today(), 7)), due = date ?? suggested ?? '';
  useEffect(() => { setPicked(null); setDue(null); }, [l.status, l.next_follow_up]); // the lead changed: start from its new details
  const save = async () => {
    setBusy(true); setError('');
    const why = await onSave({ activity, body, status, next_follow_up: due || null, seen: { status: l.status, next_follow_up: l.next_follow_up } });
    setBusy(false); setError(why);
    if (!why) { setActivity('email'); setBody(''); setPicked(null); setDue(null); }
  };
  return (
    <Section title="Log what happened">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="status-counts lead-pills" role="group" aria-label="What happened">
          {(Object.keys(LEAD_ACTIVITIES) as LeadActivity[]).map((a) => <button key={a} type="button" className={`status-pill ${a === activity ? 'on' : ''}`} aria-pressed={a === activity} onClick={() => setActivity(a)}>{LEAD_ACTIVITIES[a].label}</button>)}
        </div>
        <textarea aria-label="Details" rows={3} maxLength={4000} required={activity === 'note'} placeholder={activity === 'note' ? 'Write a note…' : 'What was said? (optional)'} value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="form-row">
          <label>Status after this<select value={status} onChange={(e) => setPicked(e.target.value as LeadStatus)}><Options list={LEAD_STATUSES} /></select></label>
          <label>Next follow-up<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        {date === null && suggested !== l.next_follow_up && <p className="muted small">It was due {fmtDay(l.next_follow_up)}, so this suggests a week from today. Change it if you need to.</p>}
        <div className="row-between">
          <div className="chips">{([['In 3 days', 3], ['In 1 week', 7], ['In 2 weeks', 14]] as const).map(([t, n]) => <button key={n} type="button" className="btn btn-ghost btn-xs" onClick={() => setDue(addDays(today(), n))}>{t}</button>)}
            {due && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setDue('')}>No follow-up</button>}</div>
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </Section>
  );
}
