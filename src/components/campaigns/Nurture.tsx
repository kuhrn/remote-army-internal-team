import { useState } from 'react';
import { addedText, type Campaign } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { Loaded } from '../hiring/common';
import { useLoad } from '../leads/common';
import CampaignForm from './CampaignForm';
import { ResultLine } from './Results';
import { StateBadge, campaignLink, count } from './common';

/** One light email a month for leads who didn't reply or said "not now". There is one list at a time. */
export default function Nurture({ all, onChange }: { all: Campaign[]; onChange: () => void }) {
  const { backend, run } = useApp();
  const ready = useLoad('nurture ready', () => backend.nurtureReady());
  const [making, setMaking] = useState(false), [busy, setBusy] = useState(false);
  const c = all.find((x) => x.nurture && x.state !== 'ended'), old = all.filter((x) => x.nurture && x.state === 'ended');
  const add = async (ids: string[]) => { setBusy(true); await run(() => backend.addToCampaign(c!.id, ids), addedText); setBusy(false); ready.reload(); onChange(); };
  return (
    <div className="stack">
      <p className="muted small">One light email a month, such as a tip, a client story or the free trial, for leads who didn’t reply or said “not now”. The emails show up in Today, and you send them yourself.</p>
      {!c ? <div className="report"><div className="row-between"><span>There’s no nurture list yet.</span><button className="btn btn-primary btn-sm camp-nowrap" onClick={() => setMaking(true)}>Set up nurture</button></div></div> : (
        <a className="report camp-item camp-link" href={campaignLink({ campaign: c.id })}>
          <div className="row-between"><strong className="camp-who">{c.name}</strong><StateBadge s={c.state} /></div>
          <p className="small">{count(c.waiting + c.going, 'lead')} on the list · {count(c.steps.length, 'email')} · {c.done} got every email · {c.stopped} stopped · {c.sent.toLocaleString('en-US')} sent</p>
          <ResultLine c={c} />
        </a>
      )}
      {c && <Loaded data={ready.data} error={ready.error}>{(ids) => (ids.length === 0 ? null : (
        <div className="report"><div className="row-between"><span className="small">{ids.length === 1 ? '1 lead has' : `${ids.length.toLocaleString('en-US')} leads have`} finished a campaign without a reply and {ids.length === 1 ? 'isn’t' : 'aren’t'} on the list yet.</span>
          <button className="btn btn-primary btn-sm camp-nowrap" disabled={busy} onClick={() => add(ids)}>{busy ? 'Adding…' : 'Add to nurture'}</button></div></div>
      ))}</Loaded>}
      <div className="report small"><h5>How leads get here</h5>
        <p>By themselves, when they finish every step of a campaign without a reply. Their first email comes a month later.</p>
        <p>With <strong>Not now</strong>, in Today or on the lead’s page.</p>
        <p>From the <a className="link" href="#/d/lead-generation/leads">Leads page</a>: filter, tick, then “Add to campaign…”.</p></div>
      {old.map((x) => <a key={x.id} className="report camp-item camp-link" href={campaignLink({ campaign: x.id })}><div className="row-between"><span className="camp-who">{x.name}</span><StateBadge s={x.state} /></div></a>)}
      {making && <CampaignForm nurture onClose={() => setMaking(false)} onSaved={(id) => { window.location.hash = campaignLink({ campaign: id }); }} />}
    </div>
  );
}
