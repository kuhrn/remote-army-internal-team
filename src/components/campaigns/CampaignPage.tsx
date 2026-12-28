import { useState } from 'react';
import { CHANNELS, type CampaignLead, type CampaignState } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { fmtDay, today } from '../../lib/time';
import { Badge, Empty, Modal, Section } from '../ui';
import { Loaded, Pager } from '../hiring/common';
import { leadLink, useLoad } from '../leads/common';
import CampaignForm from './CampaignForm';
import { ResultLine } from './Results';
import { StateBadge, campaignLink, count } from './common';

type Ask = 'edit' | 'start' | 'end' | 'delete';
/** One campaign: start or stop it, its steps, and where every lead is. */
export default function CampaignPage({ id, page }: { id: string; page: number }) {
  const { backend, run } = useApp();
  const one = useLoad(id, async () => { const c = (await backend.campaigns()).find((x) => x.id === id); if (!c) throw new Error('This campaign isn’t here. It may have been deleted.'); return c; });
  const leads = useLoad(`${id} ${page}`, () => backend.campaignLeads(id, page));
  const [ask, setAsk] = useState<Ask | null>(null);
  const act = async (fn: () => Promise<unknown>, said: string) => { if (await run(fn, said)) setAsk(null); one.reload(); leads.reload(); };
  const state = (s: CampaignState, said: string) => act(() => backend.setCampaignState(id, s), said);
  const care = !!one.data?.nurture, what = care ? 'nurture' : 'campaign', What = care ? 'Nurture' : 'Campaign';
  const where = (m: CampaignLead) => (m.state === 'done' ? (care ? 'Got every email' : 'Finished') : m.state === 'stopped' ? `Stopped: ${m.reason ?? '—'}` : !m.due ? (care ? 'Next in line' : 'Waiting to start') : care && m.due <= today() ? 'Next in line' : m.due < today() ? `Due ${fmtDay(m.due)} · late` : m.due === today() ? 'Due today' : `Next: ${fmtDay(m.due)}`);
  return (
    <div className="stack-lg">
      <p><a href={campaignLink({ view: care ? 'nurture' : 'campaigns' })}>‹ {care ? 'Nurture' : 'All campaigns'}</a></p>
      <Loaded data={one.data} error={one.error}>{(c) => {
        const total = c.waiting + c.going + c.done + c.stopped;
        return (
          <>
            <div className="row-between">
              <div className="page-head"><h1>{c.name}</h1><p className="muted">{count(total, 'lead')} · {care ? `up to ${c.per_day} emails a day` : `${c.per_day} new a day`} · {count(c.sent, 'message')} sent</p><ResultLine c={c} /></div>
              <div className="chips"><StateBadge s={c.state} />
                {(c.state === 'draft' || c.state === 'paused') && <button className="btn btn-primary btn-sm" disabled={!total && !care} title={total || care ? undefined : 'Add leads first'} onClick={() => (c.state === 'draft' ? setAsk('start') : state('running', `${What} resumed`))}>{c.state === 'draft' ? 'Start' : 'Resume'}</button>}
                {c.state === 'running' && <button className="btn btn-ghost btn-sm" onClick={() => state('paused', `${What} paused`)}>Pause</button>}
                {c.state !== 'ended' && <button className="btn btn-ghost btn-sm" onClick={() => setAsk('edit')}>Edit</button>}
                {(c.state === 'running' || c.state === 'paused') && <button className="btn btn-ghost btn-sm" onClick={() => setAsk('end')}>End</button>}
                <button className="btn btn-ghost btn-sm" onClick={() => setAsk('delete')}>Delete</button></div>
            </div>
            <div className="dept-grid">
              <Section title="Leads" action={c.state !== 'ended' ? <a className="btn btn-ghost btn-sm" href={leadLink()}>+ Add leads</a> : undefined}>
                <div className="stack">
                  <p className="muted small">{care ? `${c.waiting + c.going} on the list · ${c.done} got every email` : `${c.waiting} waiting · ${c.going} in follow-up · ${c.done} finished`} · {c.stopped} stopped</p>
                  <Loaded data={leads.data} error={leads.error}>{(d) => (d.rows.length === 0 ? <Empty>No leads yet. Open Leads, use the filters, tick the ones you want and press “Add to campaign…”.</Empty> : (
                    <>
                      <div className="table-wrap"><table className="table">
                        <thead><tr>{['Lead', care ? 'Email' : 'Step', 'Where it is', 'Sent', ''].map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
                        <tbody>{d.rows.map((m) => (
                          <tr key={m.lead_id}>
                            <td className="lead-name camp-who"><a href={leadLink({ lead: m.lead_id })}><strong>{m.name}</strong></a>{m.company && <div className="muted small">{m.company}</div>}</td>
                            <td className="nowrap">{m.step} of {c.steps.length}</td>
                            <td><Badge kind={m.state === 'done' ? 'done' : m.state === 'stopped' ? 'muted' : !care && m.due && m.due < today() ? 'alert' : 'progress'}>{where(m)}</Badge></td>
                            <td>{m.sent}</td>
                            <td>{m.state === 'active' && <button className="link small camp-nowrap" aria-label={`Take ${m.name} out`} onClick={() => act(() => backend.takeOutOfCampaign(id, m.lead_id), `${m.name} taken out`)}>Take out</button>}</td>
                          </tr>
                        ))}</tbody>
                      </table></div>
                      <Pager page={d.page} pages={d.pages} go={(n) => { window.location.hash = campaignLink({ campaign: id, page: n }); }} />
                    </>
                  ))}</Loaded>
                </div>
              </Section>
              <Section title={care ? 'Emails' : 'Steps'}>
                <div className="stack">{c.steps.map((s, i) => (
                  <div key={i} className="report"><div className="muted small">{care ? `Month ${i + 1}` : `Day ${s.day} · ${CHANNELS[s.channel].label}`}</div>
                    <details><summary className="small"><strong>{s.subject || 'Message'}</strong></summary><p className="pre small camp-text">{s.body}</p></details></div>
                ))}</div>
              </Section>
            </div>
            {ask === 'edit' && <CampaignForm c={c} onClose={() => setAsk(null)} onSaved={() => { setAsk(null); one.reload(); }} />}
            {ask === 'start' && <Sure title={`Start ${care ? 'nurture' : 'this campaign'}?`} yes="Start" onClose={() => setAsk(null)} onYes={() => state('running', `${What} started`)}>
              <p>It has {count(total, 'lead')}. {care ? `Each day, up to ${c.per_day} emails show up in Today. Every lead gets one a month.` : `Each day, up to ${c.per_day} new ones show up in Today, plus the follow-ups that are due.`} Nothing is sent until you send it yourself.</p><p>Once it has started, {care ? 'you can reword its emails and add more, but not remove any.' : 'you can reword its steps but not add or remove any.'}</p></Sure>}
            {ask === 'end' && <Sure title={`End ${care ? 'nurture' : 'this campaign'}?`} yes={`End ${what}`} onClose={() => setAsk(null)} onYes={() => state('ended', `${What} ended`)}>
              <p>The {care ? 'emails' : 'follow-ups'} of {count(c.waiting + c.going, 'lead')} stop, and it can’t be started again. To stop for a while, use Pause instead.</p></Sure>}
            {ask === 'delete' && <Sure title={`Delete ${care ? 'nurture' : 'this campaign'}?`} yes={`Delete ${what}`} onClose={() => setAsk(null)} onYes={async () => { if (await run(() => backend.deleteCampaign(id), `${What} deleted`)) window.location.hash = campaignLink({ view: care ? 'nurture' : 'campaigns' }); }}>
              <p>This permanently deletes {care ? 'the nurture list' : 'the campaign'} and its results. It can’t be undone. The leads and their history stay.</p></Sure>}
          </>
        );
      }}</Loaded>
    </div>
  );
}

function Sure({ title, yes, onYes, onClose, children }: { title: string; yes: string; onYes: () => Promise<void>; onClose: () => void; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return <Modal title={title} onClose={onClose}><div className="stack">{children}<div className="row-end"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); }}>{yes}</button></div></div></Modal>;
}
