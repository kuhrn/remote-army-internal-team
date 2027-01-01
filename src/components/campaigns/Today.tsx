import { useEffect, useState } from 'react';
import { CHANNELS, gmailLink, message, profileLink, type Campaign, type CampaignSettings, type TodayItem } from '../../lib/campaigns';
import { leadKey, type LeadDue } from '../../lib/leads';
import { useApp } from '../../lib/context';
import { fmtDay, today } from '../../lib/time';
import { Badge, Empty } from '../ui';
import { Loaded } from '../hiring/common';
import { leadLink, useLoad } from '../leads/common';
import { campaignLink, count, notNowText } from './common';

const OPENED = 'ra-campaign-opened'; // messages opened in this tab, so "Mark as sent" is still there after a refresh
const idOf = (i: TodayItem) => `${i.campaign_id}:${i.lead_id}:${i.step}`;
const readOpened = (): string[] => { try { return JSON.parse(sessionStorage.getItem(OPENED) ?? '[]'); } catch { return []; } };

/** Who to contact today. A message is opened first and marked as sent after, so a double click can't tick off the next person. */
export default function Today({ campaigns, onChange }: { campaigns: Campaign[]; onChange: () => void }) {
  const { backend, run, store } = useApp();
  const { data, error, reload } = useLoad('today', () => Promise.all([backend.campaignToday(), backend.campaignSettings()]));
  const [only, setOnly] = useState(''), [opened, setOpened] = useState(readOpened), [busy, setBusy] = useState('');
  const me = store.me.full_name;
  useEffect(() => { window.addEventListener('focus', reload); return () => window.removeEventListener('focus', reload); }, [reload]); // back from Gmail: someone else may have done some
  const open = (i: TodayItem) => setOpened((o) => { const next = [...o.filter((x) => x !== idOf(i)), idOf(i)].slice(-300); sessionStorage.setItem(OPENED, JSON.stringify(next)); return next; });
  const act = async (i: TodayItem, fn: () => Promise<any>, said: string | ((r: any) => string)) => { setBusy(idOf(i)); await run(fn, said); setBusy(''); reload(); onChange(); };
  const running = campaigns.filter((c) => c.state === 'running'), sent = campaigns.reduce((n, c) => n + c.sent_today, 0);

  if (!running.length) return <div className="stack"><FollowUpsToo /><Empty>{campaigns.length ? <>No campaign is running. <a className="link" href={campaignLink({ view: 'campaigns' })}>Open one</a> and press Start.</> : 'No campaigns yet. Make one, add leads to it, and press Start.'}</Empty></div>;
  return (
    <Loaded data={data} error={error}>{([items, settings]) => {
      const shown = items.filter((i) => !only || i.campaign_id === only);
      return (
        <div className="stack">
          <div className="row-between">
            <p className="muted small" aria-live="polite">{count(shown.length, 'message')} to send today{sent > 0 && ` · ${sent} done`}{backend.mode === 'demo' ? ' (demo: made-up people)' : ''}</p>
            {running.length > 1 && <select className="camp-filter" aria-label="Filter by campaign" value={only} onChange={(e) => setOnly(e.target.value)}><option value="">All campaigns</option>{running.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
          </div>
          <FollowUpsToo />
          {!settings.footer && shown.some((i) => i.channel === 'email') && <p className="small"><Badge kind="alert">Before real emails</Badge> The footer with your business address and how to opt out is still empty. <a className="link" href={campaignLink({ view: 'templates' })}>Add it in Templates</a>.</p>}
          {shown.length === 0 && <Empty>{sent > 0 ? 'All done for today.' : 'Nothing to send today.'}</Empty>}
          {shown.map((i) => (
            <Item key={idOf(i)} i={i} settings={settings} me={me} opened={opened.includes(idOf(i))} busy={busy === idOf(i)} onOpen={() => open(i)}
              onDone={(sent) => act(i, () => backend.campaignStep(i, sent), sent ? `${i.name}: done` : `${i.name}: skipped`)}
              onNotNow={() => act(i, () => backend.notNow(i.lead_id), notNowText(i.name))}
              onReplied={() => act(i, () => backend.updateLeads([i.lead_id], { status: 'Replied' }), `${i.name} replied. Follow-ups stopped`)}
              onBlock={() => act(i, () => backend.block({ key: leadKey(i), label: i.name + (i.company ? ` · ${i.company}` : ''), reason: null }), `${i.name} won’t be contacted again`)} />
          ))}
        </div>
      );
    }}</Loaded>
  );
}

/** Dates people set on a lead themselves are another list, so it's named here. */
function FollowUpsToo() {
  const { backend } = useApp(), { data: c } = useLoad('follow-ups', () => backend.leadCounts());
  const due: LeadDue = c?.overdue ? 'overdue' : 'today', n = c ? c.overdue + c.today : 0;
  return n ? <p className="small">{count(n, 'follow-up')} you set on leads {n === 1 ? 'is' : 'are'} due too. <a className="link" href={leadLink({ view: 'follow-ups', due })}>Open Follow-ups</a></p> : null;
}

function Item({ i, settings, me, opened, busy, onOpen, onDone, onReplied, onNotNow, onBlock }: {
  i: TodayItem; settings: CampaignSettings; me: string; opened: boolean; busy: boolean; onOpen: () => void; onDone: (sent: boolean) => void; onReplied: () => void; onNotNow: () => void; onBlock: () => void;
}) {
  const { run } = useApp(), [sure, setSure] = useState<keyof typeof asks | null>(null);
  const m = message(i, settings, me), profile = profileLink(i.links), late = !i.nurture && !!i.due && i.due < today();
  // None of these can be undone with one click, so each says what happens first.
  const asks = {
    replied: [`${i.name} replied? Their follow-ups stop.`, 'Yes, they replied', onReplied],
    later: [`Stop for now and contact ${i.name} in a month?`, 'Yes, in a month', onNotNow],
    skip: [`Skip this message? ${i.step < i.steps ? 'The next one still comes on its day.' : 'It’s the last one, so this campaign is finished for them.'}`, 'Yes, skip it', () => onDone(false)],
    block: [`Never contact ${i.name} again?`, 'Yes, stop', onBlock],
  } as const;
  const copy = async () => { if (await run(() => navigator.clipboard.writeText(m.subject ? `${m.subject}\n\n${m.body}` : m.body), 'Copied')) onOpen(); };
  const cls = `btn btn-sm ${opened ? 'btn-ghost' : 'btn-primary'}`, to = { target: '_blank', rel: 'noopener noreferrer', onClick: onOpen };
  return (
    <article className="report camp-item" aria-label={i.name}>
      <div className="row-between">
        <div className="camp-who"><a href={leadLink({ lead: i.lead_id })}><strong>{i.name}</strong></a>{i.company && <span className="muted small"> · {i.company}</span>}
          <div className="muted small">{i.campaign}{i.channel === 'email' ? ` · ${i.email ?? 'no email any more'}` : i.channel === 'call' ? ` · ${i.phone ?? 'no phone number'}` : profile ? '' : ' · no link'}</div></div>
        <div className="chips">{late && <Badge kind="alert">{fmtDay(i.due)} · late</Badge>}<Badge kind="olive">{i.nurture ? `Nurture · email ${i.step} of ${i.steps}` : `${CHANNELS[i.channel].label} · step ${i.step} of ${i.steps}`}</Badge></div>
      </div>
      <details><summary className="small">{m.subject || 'Read the message'}</summary><p className="pre small camp-text">{m.body}</p></details>
      <div className="row-between">
        <div className="chips">
          {i.channel === 'email' && i.email && <a className={cls} href={gmailLink(i.email, m.subject, m.body, settings.send_from)} {...to}>Open in Gmail</a>}
          {i.channel === 'linkedin' && profile && <a className={cls} href={profile} {...to} onClick={() => { copy(); }}>Copy and open their page</a>}
          {i.channel === 'call' && i.phone && <a className={cls} href={`tel:${i.phone.replace(/[^\d+]/g, '')}`} onClick={onOpen}>Call</a>}
          <button className="btn btn-ghost btn-sm" onClick={copy}>Copy</button>
          {opened && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => onDone(true)}>{CHANNELS[i.channel].done}</button>}
        </div>
        <div className="chips">
          {sure ? <><span className="small" role="status">{asks[sure][0]}</span><button className="btn btn-ghost btn-xs" autoFocus onClick={() => setSure(null)}>Cancel</button><button className="btn btn-primary btn-xs" disabled={busy} onClick={asks[sure][2]}>{asks[sure][1]}</button></> : <>
            <button className="btn btn-ghost btn-xs" disabled={busy} onClick={() => setSure('replied')}>They replied</button>
            <button className="btn btn-ghost btn-xs" disabled={busy} title="They answered “not now”: contact them again in a month" onClick={() => setSure('later')}>Not now</button>
            <button className="btn btn-ghost btn-xs" disabled={busy} onClick={() => setSure('skip')}>Skip</button>
            <button className="btn btn-ghost btn-xs" disabled={busy} onClick={() => setSure('block')}>Do not contact</button></>}
        </div>
      </div>
    </article>
  );
}
