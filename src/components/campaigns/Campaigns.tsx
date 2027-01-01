import { useEffect, useState } from 'react';
import { type Campaign } from '../../lib/campaigns';
import { useApp } from '../../lib/context';
import { Empty } from '../ui';
import { Loaded, Page, params } from '../hiring/common';
import { GuideLink, useLoad } from '../leads/common';
import Blocked from './Blocked';
import CampaignForm from './CampaignForm';
import CampaignPage from './CampaignPage';
import Nurture from './Nurture';
import Results from './Results';
import Templates from './Templates';
import Today from './Today';
import { StateBadge, campaignLink, count, planText, type View } from './common';

/** Lead Generation → Campaigns: today's list, the campaigns, their templates and who not to contact, or one campaign (?campaign=…). */
export default function Campaigns() {
  const p = params(), id = p.get('campaign');
  return id ? <CampaignPage key={id} id={id} page={Math.max(1, Number(p.get('page')) || 1)} /> : <Browse view={(VIEWS.find(([v]) => v === p.get('view'))?.[0] ?? '') as View} />;
}

const VIEWS: [View, string][] = [['', 'Today'], ['campaigns', 'Campaigns'], ['nurture', 'Nurture'], ['results', 'Results'], ['templates', 'Templates'], ['blocked', 'Do not contact']];

function Browse({ view }: { view: View }) {
  const { backend } = useApp();
  const list = useLoad(view, () => backend.campaigns());
  const [adding, setAdding] = useState(false);
  useEffect(() => setAdding(false), [view]);
  return (
    <Page title="Campaigns" text={<>Follow-up plans for your leads. The dashboard lists who to contact each day and writes the message; you send it, so nothing goes out by itself. <GuideLink /></>}>
      <section className="card glass" aria-label="Campaigns">
        <div className="card-head wrap">
          <div className="seg camp-tabs" role="group" aria-label="View">{VIEWS.map(([v, t]) => <button key={v} type="button" className={v === view ? 'on' : ''} aria-pressed={v === view} onClick={() => { window.location.hash = campaignLink({ view: v }); }}>{t}</button>)}</div>
          <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>+ New campaign</button>
        </div>
        {view === 'templates' ? <Templates /> : view === 'blocked' ? <Blocked /> : (
          <Loaded data={list.data} error={list.error}>{(all) => (view === '' ? <Today campaigns={all} onChange={list.reload} /> : view === 'nurture' ? <Nurture all={all} onChange={list.reload} /> : view === 'results' ? <Results all={all} /> : <List all={all.filter((c) => !c.nurture)} />)}</Loaded>
        )}
      </section>
      {adding && <CampaignForm onClose={() => setAdding(false)} onSaved={(id) => { window.location.hash = campaignLink({ campaign: id }); }} />}
    </Page>
  );
}

const List = ({ all }: { all: Campaign[] }) => (all.length === 0 ? <Empty>No campaigns yet. Make one, then add leads to it.</Empty> : (
  <div className="stack">
    {all.map((c) => (
      <a key={c.id} className="report camp-item camp-link" href={campaignLink({ campaign: c.id })}>
        <div className="row-between"><strong className="camp-who">{c.name}</strong><StateBadge s={c.state} /></div>
        <p className="muted small">{planText(c.steps)}</p>
        <p className="small">{count(c.waiting + c.going + c.done + c.stopped, 'lead')} · {c.waiting} waiting · {c.going} in follow-up · {c.done} finished · {c.stopped} stopped · {c.sent.toLocaleString('en-US')} sent</p>
      </a>
    ))}
  </div>
));
