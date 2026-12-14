import { useMemo, useState } from 'react';
import type { LeadPlatform, SocialAccount, SocialData, SocialPlatform, SocialPostType } from '../lib/types';
import { useApp } from '../lib/context';
import {
  LEAD_LABEL, PLATFORM_LABEL, RANGE_LABEL, change, fmtChange, fmtCount, fmtHours, fmtPct, leadsIn, parseCsv, postRows, postsThisWeek,
  previousRange, rangeFor, responseStats, series, totals, type CsvParse, type PostRow, type Range, type RangeKey,
} from '../lib/social';
import { addDays, dayOfWeek, fmtDay, fmtWhen, today, weekStart } from '../lib/time';
import { kpi } from '../lib/stats';
import LineChart from './LineChart';
import { Badge, Empty, Modal, Progress, Section } from './ui';

const OWNERS = ['Kai', 'Sierra', 'Alec', 'Kern'];
const DEFAULT_TARGET = 3; // posts per week (the Marketing KPI's target is used when it has one)

/** Social Analytics section on the Marketing tab: Kern and the Marketing head only (enforced by the database). */
export default function SocialAnalytics() {
  const { store, isAdmin, backend, run } = useApp();
  const data = store.social;
  const [rangeKey, setRangeKey] = useState<RangeKey>('30d');
  const [custom, setCustom] = useState<Range>({ from: addDays(today(), -13), to: today() });
  const [platform, setPlatform] = useState<SocialPlatform | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);
  if (!data) return null;

  const r = rangeFor(rangeKey, custom);
  const accounts = data.accounts.filter((a) => platform === 'all' || a.platform === platform);
  const refresh = async () => { setRefreshing(true); await run(() => backend.socialRefresh(), 'Social numbers refreshed'); setRefreshing(false); };

  return (
    <section className="stack-lg social" aria-labelledby="social-title">
      <div className="row-between section-head wrap">
        <h2 id="social-title">Social Analytics</h2>
        {isAdmin && <button className="btn btn-ghost btn-sm" onClick={refresh} disabled={refreshing} title="Fetch the latest numbers from connected platforms (once every 15 minutes)">{refreshing ? 'Refreshing…' : 'Refresh now'}</button>}
      </div>
      <div className="social-filters">
        <div className="seg" role="radiogroup" aria-label="Date range">
          {(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={rangeKey === k} className={rangeKey === k ? 'on' : ''} onClick={() => setRangeKey(k)}>{RANGE_LABEL[k]}</button>
          ))}
        </div>
        {rangeKey === 'custom' && (
          <span className="row-start small">
            <input type="date" aria-label="From" value={custom.from} max={today()} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            <span className="muted">to</span>
            <input type="date" aria-label="To" value={custom.to} max={today()} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
          </span>
        )}
        <div className="seg" role="radiogroup" aria-label="Platform">
          {(['all', 'facebook', 'instagram', 'linkedin', 'tiktok'] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={platform === p} className={platform === p ? 'on' : ''} onClick={() => setPlatform(p)}>{p === 'all' ? 'All' : PLATFORM_LABEL[p]}</button>
          ))}
        </div>
      </div>

      {refreshing ? <SkeletonCards /> : <Overview data={data} accounts={accounts} range={r} platform={platform} />}
      <PlatformPanels data={data} initial={platform === 'all' ? 'facebook' : platform} range={r} />
      <div className="grid-2">
        <ChartCard title="Followers over time" data={data} accounts={accounts} range={r} field="followers" />
        <ChartCard title="Engagements over time" data={data} accounts={accounts} range={r} field="engagements" />
      </div>
      <TopPosts data={data} accounts={accounts} range={r} />
      <div className="grid-2">
        <Responses data={data} accounts={accounts} range={r} />
        <Leads data={data} range={r} platform={platform} />
      </div>
    </section>
  );
}

// --- overview cards ----------------------------------------------------------
function Overview({ data, accounts, range, platform }: { data: SocialData; accounts: SocialAccount[]; range: Range; platform: SocialPlatform | 'all' }) {
  const { store } = useApp();
  const prev = previousRange(range);
  const t = totals(data, accounts, range), p = totals(data, accounts, prev);
  const posts = postsThisWeek(data, accounts);
  const contentKpi = store.metrics.find((m) => /content published/i.test(m.name) && store.departments.find((d) => d.id === m.department_id)?.slug === 'marketing');
  const target = (contentKpi && kpi(store, contentKpi).target) || DEFAULT_TARGET;
  const resp = responseStats(data, accounts, range), respPrev = responseStats(data, accounts, prev);
  const leads = leadsIn(data, platform === 'all' ? 'all' : [platform], range).length;
  const leadsPrev = leadsIn(data, platform === 'all' ? 'all' : [platform], prev).length;
  const vs = `vs previous ${Math.round((Date.parse(range.to) - Date.parse(range.from)) / 864e5) + 1} days`;
  const none = !t.hasData;
  return (
    <div className="grid-kpis social-cards">
      <Stat label="Followers" value={fmtCount(t.followers)} empty={t.followers == null}
        sub={t.followerChange != null ? `${t.followerChange >= 0 ? '+' : ''}${fmtCount(t.followerChange)} in this period` : undefined} delta={change(t.followers, p.followers)} vs={vs} />
      <Stat label="Reach" value={fmtCount(t.reach)} empty={none || t.reach == null} delta={change(t.reach, p.reach)} vs={vs} />
      <Stat label="Views" value={fmtCount(t.views)} empty={none || t.views == null} delta={change(t.views, p.views)} vs={vs}
        sub={t.linkClicks != null ? `${fmtCount(t.linkClicks)} clicks to remotearmyph.com` : undefined} />
      <Stat label="Engagement rate" value={fmtPct(t.engagementRate)} empty={t.engagementRate == null} delta={change(t.engagementRate, p.engagementRate)} vs={vs}
        sub={t.engagements != null ? `${fmtCount(t.engagements)} engagements` : undefined}
        info={t.rateBasis === 'followers' ? 'Engagements ÷ followers × 100 (no reach numbers for this selection)' : 'Engagements ÷ reach × 100. Engagements = reactions/likes + comments + shares + saves.'} />
      <div className="card glass kpi">
        <div className="kpi-name">Posts this week</div>
        <div className="kpi-nums"><span className="kpi-actual">{posts}</span><span className="muted">/ {target} target</span></div>
        <Progress value={Math.min(1, posts / target)} tone={posts >= target ? 'ok' : undefined} />
        <div className="muted small">Mon {fmtDay(weekStart(today()))} – Sun {fmtDay(addDays(weekStart(today()), 6))}</div>
      </div>
      <Stat label="Avg response time" value={fmtHours(resp.avgHours)} empty={resp.avgHours == null} lowerIsBetter
        delta={change(resp.avgHours, respPrev.avgHours)} vs={vs}
        sub={resp.logged ? `${resp.comments} comments · ${resp.dms} DMs logged` : undefined}
        emptyText={t.comments != null || t.dms != null ? 'Not logged for this period' : undefined} />
      <Stat label="Leads from social" value={String(leads)} delta={change(leads, leadsPrev)} vs={vs} empty={false} />
    </div>
  );
}

function Stat({ label, value, sub, delta, vs, empty, emptyText, info, lowerIsBetter }: {
  label: string; value: string; sub?: string; delta?: number | null; vs: string; empty: boolean; emptyText?: string; info?: string; lowerIsBetter?: boolean;
}) {
  const d = fmtChange(delta ?? null);
  const good = d && d.dir !== 'flat' ? (d.dir === 'up') !== !!lowerIsBetter : null;
  return (
    <div className="card glass kpi">
      <div className="kpi-name">{label}{info && <span className="info" title={info} aria-label={info} tabIndex={0}>ⓘ</span>}</div>
      {empty ? <p className="muted small social-empty">{emptyText ?? 'No data for this period yet'}</p> : (
        <>
          <div className="kpi-nums"><span className="kpi-actual">{value}</span>
            {d && <span className={`delta ${good == null ? '' : good ? 'delta-good' : 'delta-bad'}`} title={vs}>{d.text}</span>}</div>
          {sub && <div className="muted small">{sub}</div>}
        </>
      )}
    </div>
  );
}

function SkeletonCards() {
  return <div className="grid-kpis social-cards" aria-busy="true" aria-label="Loading">{Array.from({ length: 7 }, (_, i) => <div key={i} className="card glass kpi skeleton"><span /><span /><span /></div>)}</div>;
}

// --- per-platform panels -------------------------------------------------------
export function StatusBadge({ a }: { a: SocialAccount }) {
  if (a.status === 'connected') return <Badge kind="done">Connected</Badge>;
  if (a.status === 'pending_approval') return <Badge kind="progress">Waiting for platform approval</Badge>;
  if (a.status === 'needs_reconnect') return <Badge kind="alert">Needs reconnect</Badge>;
  if (a.status === 'error') return <Badge kind="alert">Sync problem</Badge>;
  return <Badge kind="muted">Manual mode</Badge>;
}
export function statusLine(a: SocialAccount): string {
  if (a.status === 'connected') return a.last_synced_at ? `Last synced ${fmtWhen(a.last_synced_at)} (Asia/Manila)` : 'Connected. First sync runs at 6:00 AM.';
  if (a.status === 'pending_approval') return `Numbers are entered by hand until ${PLATFORM_LABEL[a.platform]} approves API access.`;
  if (a.status === 'needs_reconnect' || a.status === 'error') return a.last_error ?? 'The last sync failed.';
  return 'Numbers are entered by hand. Connect the API in People & setup when access is approved.';
}

function PlatformPanels({ data, initial, range }: { data: SocialData; initial: SocialPlatform; range: Range }) {
  const { isAdmin, backend, run, person } = useApp();
  const [tab, setTab] = useState<SocialPlatform>(initial);
  const [adding, setAdding] = useState(false);
  const a = data.accounts.find((x) => x.platform === tab)!;
  const t = totals(data, [a], range);
  const mine = data.daily.filter((x) => x.account_id === a.id && x.source !== 'api').slice(-6).reverse();
  const reconnect = () => run(async () => {
    const url = await backend.socialConnect(a.platform, window.location.origin + window.location.pathname);
    if (url) window.location.assign(url);
  });
  return (
    <section className="card glass">
      <div className="card-head wrap">
        <div className="pills" role="tablist" aria-label="Platforms">
          {data.accounts.map((x) => (
            <button key={x.platform} role="tab" aria-selected={tab === x.platform} className={`pill ${tab === x.platform ? 'on' : ''}`} onClick={() => setTab(x.platform)}>
              <i className={`dot-platform c-${x.platform}`} aria-hidden="true" />{PLATFORM_LABEL[x.platform]}
            </button>
          ))}
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>Add weekly numbers</button>
      </div>
      <div className="row-start wrap platform-status">
        <StatusBadge a={a} />
        <span className={`small ${a.status === 'needs_reconnect' || a.status === 'error' ? 'error-text' : 'muted'}`}>{statusLine(a)}</span>
        {isAdmin && (a.status === 'needs_reconnect' || a.status === 'error') && (a.platform === 'linkedin' || a.platform === 'tiktok') && <button className="btn btn-ghost btn-sm" onClick={reconnect}>Reconnect</button>}
        {a.handle && <span className="muted small">· {a.handle}</span>}
      </div>
      {!t.hasData ? (
        <Empty>No data for this period yet. <button className="link" onClick={() => setAdding(true)}>Add numbers</button></Empty>
      ) : (
        <div className="platform-metrics">
          <Metric k="Followers" v={fmtCount(t.followers)} /><Metric k="Net growth" v={t.followerChange == null ? '—' : `${t.followerChange >= 0 ? '+' : ''}${fmtCount(t.followerChange)}`} />
          <Metric k="Reach" v={fmtCount(t.reach)} /><Metric k="Views" v={fmtCount(t.views)} />
          <Metric k="Engagements" v={fmtCount(t.engagements)} /><Metric k="Engagement rate" v={fmtPct(t.engagementRate)} />
          <Metric k="Profile views" v={fmtCount(t.profileViews)} /><Metric k="Link clicks" v={fmtCount(t.linkClicks)} />
          <Metric k="Comments" v={fmtCount(t.comments)} /><Metric k="DMs received" v={a.platform === 'linkedin' || a.platform === 'tiktok' ? (t.dms == null ? 'Manual only' : fmtCount(t.dms)) : fmtCount(t.dms)} />
        </div>
      )}
      {mine.length > 0 && (
        <details className="entries">
          <summary className="small">Numbers entered by hand ({mine.length} most recent)</summary>
          <ul className="list compact">
            {mine.map((x) => (
              <li key={x.id} className="list-row small">
                <span className="grow">{x.source === 'csv' ? 'CSV' : 'Weekly numbers'} for {fmtDay(x.date)}{x.superseded ? <span className="muted"> · replaced by API data</span> : null}
                  {x.entered_by ? <span className="muted"> · {person(x.entered_by)?.full_name ?? 'Someone'}</span> : null}</span>
                <button className="btn-icon" aria-label={`Delete numbers for ${fmtDay(x.date)}`} onClick={() => confirm('Delete these numbers?') && run(() => backend.deleteSocialDaily(x.id), 'Deleted')}>🗑</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {adding && <AddNumbers account={a} onClose={() => setAdding(false)} />}
    </section>
  );
}
const Metric = ({ k, v }: { k: string; v: string }) => <div className="pm"><span className="muted small">{k}</span><strong>{v}</strong></div>;

function lastSunday() { const d = today(); return dayOfWeek(d) === 0 ? d : addDays(weekStart(d), -1); }
const NUM_FIELDS = [
  ['followers', 'Total followers'], ['follower_change', 'New followers (net)'], ['reach', 'Reach'], ['views', 'Views'],
  ['engagements', 'Engagements'], ['profile_views', 'Profile / page views'], ['link_clicks', 'Link clicks'], ['comments', 'Comments'], ['dms_received', 'DMs received'],
] as const;

function AddNumbers({ account, onClose }: { account: SocialAccount; onClose: () => void }) {
  const { backend, run } = useApp();
  const [mode, setMode] = useState<'form' | 'csv'>('form');
  const [date, setDate] = useState(lastSunday());
  const [vals, setVals] = useState<Record<string, string>>({});
  const [csv, setCsv] = useState<CsvParse | null>(null);
  const [err, setErr] = useState('');
  const toNum = (s: string | undefined) => (s == null || s.trim() === '' ? null : Math.round(Number(s)));
  const save = async () => {
    if (mode === 'form') {
      if (!NUM_FIELDS.some(([k]) => toNum(vals[k]) != null)) { setErr('Enter at least one number.'); return; }
      const row = { account_id: account.id, date, source: 'manual' as const, followers: null, follower_change: null, reach: null, views: null, engagements: null, profile_views: null, link_clicks: null, comments: null, dms_received: null,
        ...Object.fromEntries(NUM_FIELDS.map(([k]) => [k, toNum(vals[k])])) };
      if (await run(() => backend.saveSocialDaily([row]), `${PLATFORM_LABEL[account.platform]} numbers saved`)) onClose();
    } else if (csv) {
      if (await run(() => backend.saveSocialDaily(csv.rows.map((r) => ({ ...r, account_id: account.id, source: 'csv' as const }))), `${csv.rows.length} rows imported`)) onClose();
    }
  };
  return (
    <Modal title={`Add ${PLATFORM_LABEL[account.platform]} numbers`} onClose={onClose} wide>
      <div className="stack">
        <div className="seg" role="radiogroup" aria-label="How to add numbers">
          <button type="button" role="radio" aria-checked={mode === 'form'} className={mode === 'form' ? 'on' : ''} onClick={() => setMode('form')}>Type weekly numbers</button>
          <button type="button" role="radio" aria-checked={mode === 'csv'} className={mode === 'csv' ? 'on' : ''} onClick={() => setMode('csv')}>Upload CSV export</button>
        </div>
        {mode === 'form' ? (
          <>
            <label className="field small">Week ending (Sunday)<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></label>
            <div className="form-grid">
              {NUM_FIELDS.map(([k, l]) => (
                <label key={k} className="field small">{l}<input inputMode="numeric" type="number" min={k === 'follower_change' ? undefined : 0} value={vals[k] ?? ''} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></label>
              ))}
            </div>
            <p className="muted small">Totals for the whole week (Mon–Sun), copied from {PLATFORM_LABEL[account.platform]}’s own analytics. Leave a box empty if the number isn’t available: it shows as “—”, never as 0. Saving the same week again updates it.</p>
          </>
        ) : (
          <>
            <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={async (e) => {
              setErr(''); setCsv(null);
              const f = e.target.files?.[0]; if (!f) return;
              try { setCsv(parseCsv(await f.text())); } catch (x) { setErr((x as Error).message); }
            }} />
            <p className="muted small">Use the CSV exported from {account.platform === 'linkedin' ? 'the LinkedIn page’s Analytics tab (Followers, Visitors or Content)' : account.platform === 'tiktok' ? 'TikTok Studio → Analytics' : 'Meta Business Suite → Insights'}. It needs a Date column; other columns are matched by name. Re-uploading the same dates updates them.</p>
            {csv && (
              <div className="stack">
                <p className="small"><strong>{csv.rows.length} rows</strong> found{csv.skipped ? ` (${csv.skipped} without a date skipped)` : ''}. Columns used: {csv.mapped.map((m) => NUM_FIELDS.find(([k]) => k === m)?.[1]).join(', ')}.</p>
                <div className="table-wrap"><table className="table small">
                  <thead><tr><th>Date</th>{csv.mapped.map((m) => <th key={m}>{NUM_FIELDS.find(([k]) => k === m)?.[1]}</th>)}</tr></thead>
                  <tbody>{csv.rows.slice(0, 5).map((r) => <tr key={r.date}><td>{fmtDay(r.date)}</td>{csv.mapped.map((m) => <td key={m} className="num">{fmtCount((r as unknown as Record<string, number | null>)[m])}</td>)}</tr>)}</tbody>
                </table></div>
              </div>
            )}
          </>
        )}
        {err && <p className="error" role="alert">{err}</p>}
        <div className="row-end"><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={mode === 'csv' && !csv?.rows.length}>Save</button></div>
      </div>
    </Modal>
  );
}

// --- charts --------------------------------------------------------------------
function ChartCard({ title, data, accounts, range, field }: { title: string; data: SocialData; accounts: SocialAccount[]; range: Range; field: 'followers' | 'engagements' }) {
  const s = useMemo(() => series(data, accounts, range, field), [data, accounts, range, field]);
  return (
    <section className="card glass">
      <div className="card-head"><h3>{title}</h3></div>
      {s.length === 0 ? <Empty>No data for this period yet.</Empty> : <LineChart series={s} from={range.from} to={range.to} label={title} />}
      {field === 'engagements' && s.some((x) => x.points.length > 1 && accounts.find((a) => a.platform === x.key)?.mode === 'manual') &&
        <p className="muted small">Weekly numbers show as one point per week (Sunday).</p>}
    </section>
  );
}

// --- top posts -----------------------------------------------------------------
type SortKey = 'day' | 'views' | 'reach' | 'engagements' | 'rate';
function TopPosts({ data, accounts, range }: { data: SocialData; accounts: SocialAccount[]; range: Range }) {
  const { backend, run } = useApp();
  const [sort, setSort] = useState<{ k: SortKey; desc: boolean }>({ k: 'engagements', desc: true });
  const [adding, setAdding] = useState(false);
  const rows = postRows(data, accounts, range);
  const top = [...rows].sort((a, b) => (b.engagements ?? -1) - (a.engagements ?? -1)).slice(0, 10)
    .sort((a, b) => {
      const va = a[sort.k], vb = b[sort.k];
      const c = va == null ? -1 : vb == null ? 1 : va < vb ? -1 : va > vb ? 1 : 0;
      return sort.desc ? -c : c;
    });
  const th = (k: SortKey, label: string) => (
    <th aria-sort={sort.k === k ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="th-sort" onClick={() => setSort({ k, desc: sort.k === k ? !sort.desc : true })}>{label}{sort.k === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</button>
    </th>
  );
  const owners = [...new Set([...OWNERS, ...data.posts.map((p) => p.owner).filter((o): o is string => !!o)])];
  return (
    <section className="card glass">
      <div className="card-head wrap">
        <h3>Top posts <span className="muted small">· top 10 by engagement, {rows.length} posts in this period</span></h3>
        <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>Add post</button>
      </div>
      {top.length === 0 ? <Empty>No posts in this period yet. <button className="link" onClick={() => setAdding(true)}>Add a post</button></Empty> : (
        <div className="table-wrap">
          <table className="table posts-table">
            <thead><tr>{th('day', 'Date')}<th>Platform</th><th>Post</th><th>Owner</th>{th('views', 'Views')}{th('reach', 'Reach')}{th('engagements', 'Engagements')}{th('rate', 'Eng. rate')}</tr></thead>
            <tbody>
              {top.map((x: PostRow) => (
                <tr key={x.post.id}>
                  <td className="nowrap">{fmtDay(x.day)}</td>
                  <td><span className="row-start nowrap"><i className={`dot-platform c-${x.platform}`} aria-hidden="true" />{PLATFORM_LABEL[x.platform]}</span></td>
                  <td className="post-cell">{x.post.permalink ? <a href={x.post.permalink} target="_blank" rel="noopener noreferrer">{x.post.caption_excerpt || 'View post'}</a> : (x.post.caption_excerpt || '—')}
                    <span className="muted small"> · {x.post.post_type}</span></td>
                  <td>
                    <select className="owner-select" aria-label="Owner" value={x.post.owner ?? ''} onChange={(e) => {
                      let v: string | null = e.target.value;
                      if (v === '__other') { v = prompt('Who made this post?')?.trim() || null; if (!v) return; }
                      run(() => backend.setPostOwner(x.post.id, v || null));
                    }}>
                      <option value="">—</option>
                      {owners.map((o) => <option key={o} value={o}>{o}</option>)}
                      <option value="__other">Other…</option>
                    </select>
                  </td>
                  <td className="num">{fmtCount(x.views)}</td><td className="num">{fmtCount(x.reach)}</td>
                  <td className="num">{fmtCount(x.engagements)}</td><td className="num">{fmtPct(x.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddPost accounts={data.accounts} owners={owners} onClose={() => setAdding(false)} />}
    </section>
  );
}

const manilaIso = (local: string) => new Date(`${local}:00+08:00`).toISOString();
const nowLocal = () => `${today()}T${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit' }).format(new Date())}`;

function AddPost({ accounts, owners, onClose }: { accounts: SocialAccount[]; owners: string[]; onClose: () => void }) {
  const { backend, run } = useApp();
  const [f, setF] = useState({ account_id: accounts[0].id, when: nowLocal(), post_type: 'post' as SocialPostType, caption: '', link: '', owner: '' });
  const [m, setM] = useState<Record<string, string>>({});
  const n = (s?: string) => (s == null || s.trim() === '' ? null : Math.round(Number(s)));
  return (
    <Modal title="Add a post" onClose={onClose} wide>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(() => backend.saveSocialPost({
          account_id: f.account_id, posted_at: manilaIso(f.when), post_type: f.post_type, caption_excerpt: f.caption.trim() || null, permalink: f.link.trim() || null, owner: f.owner.trim() || null,
          metrics: { views: n(m.views), reach: n(m.reach), likes_reactions: n(m.likes), comments: n(m.comments), shares: n(m.shares), saves: n(m.saves), clicks: n(m.clicks) },
        }), 'Post added');
        if (ok) onClose();
      }}>
        <div className="form-grid">
          <label className="field small">Platform<select value={f.account_id} onChange={(e) => setF({ ...f, account_id: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{PLATFORM_LABEL[a.platform]}</option>)}</select></label>
          <label className="field small">Posted (Manila time)<input type="datetime-local" required value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} /></label>
          <label className="field small">Type<select value={f.post_type} onChange={(e) => setF({ ...f, post_type: e.target.value as SocialPostType })}>{['post', 'reel', 'video', 'story', 'article'].map((t) => <option key={t}>{t}</option>)}</select></label>
          <label className="field small">Owner<input list="post-owners" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} placeholder="Kai, Sierra, Alec…" /></label>
        </div>
        <datalist id="post-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
        <label className="field small">Caption (first line is enough)<input value={f.caption} maxLength={200} onChange={(e) => setF({ ...f, caption: e.target.value })} /></label>
        <label className="field small">Link to the post<input type="url" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /></label>
        <h4 className="sub">Numbers so far (optional)</h4>
        <div className="form-grid">
          {[['views', 'Views'], ['reach', 'Reach'], ['likes', 'Likes / reactions'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves'], ['clicks', 'Clicks']].map(([k, l]) => (
            <label key={k} className="field small">{l}<input type="number" min={0} inputMode="numeric" value={m[k] ?? ''} onChange={(e) => setM({ ...m, [k]: e.target.value })} /></label>
          ))}
        </div>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary">Add post</button></div>
      </form>
    </Modal>
  );
}

// --- response times ------------------------------------------------------------
function Responses({ data, accounts, range }: { data: SocialData; accounts: SocialAccount[]; range: Range }) {
  const { backend, run } = useApp();
  const [adding, setAdding] = useState(false);
  const ids = new Set(accounts.map((a) => a.id));
  const s = responseStats(data, accounts, range);
  const rows = data.responses.filter((x) => ids.has(x.account_id) && x.received_at.slice(0, 10) >= addDays(range.from, -1) && x.received_at.slice(0, 10) <= range.to).slice(0, 8);
  const plat = (id: string) => PLATFORM_LABEL[data.accounts.find((a) => a.id === id)!.platform];
  return (
    <Section title={<>Response times {s.avgHours != null && <span className="muted small">· avg {fmtHours(s.avgHours)}</span>}</>}
      action={<button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>Log a reply</button>}>
      {rows.length === 0 ? <Empty>No replies logged for this period. Response time isn’t available from the APIs yet, so log comments and DMs here.</Empty> : (
        <ul className="list compact">
          {rows.map((x) => (
            <li key={x.id} className="list-row small">
              <span className="grow">{plat(x.account_id)} {x.channel === 'dm' ? 'DM' : 'comment'} · received {fmtWhen(x.received_at)}{x.replied_by ? ` · ${x.replied_by}` : ''}</span>
              <strong className="num">{x.first_reply_at ? fmtHours((Date.parse(x.first_reply_at) - Date.parse(x.received_at)) / 3600e3) : 'No reply yet'}</strong>
              {x.source === 'manual' && <button className="btn-icon" aria-label="Delete" onClick={() => confirm('Delete this entry?') && run(() => backend.deleteSocialResponse(x.id))}>🗑</button>}
            </li>
          ))}
        </ul>
      )}
      {adding && <AddResponse accounts={data.accounts} onClose={() => setAdding(false)} />}
    </Section>
  );
}

function AddResponse({ accounts, onClose }: { accounts: SocialAccount[]; onClose: () => void }) {
  const { backend, run } = useApp();
  const [f, setF] = useState({ account_id: accounts[0].id, channel: 'dm' as 'dm' | 'comment', received: nowLocal(), replied: '', by: 'Kai' });
  return (
    <Modal title="Log a reply" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        const ok = await run(() => backend.saveSocialResponse({ account_id: f.account_id, channel: f.channel, received_at: manilaIso(f.received), first_reply_at: f.replied ? manilaIso(f.replied) : null, replied_by: f.by.trim() || null }), 'Reply logged');
        if (ok) onClose();
      }}>
        <div className="form-grid two">
          <label className="field small">Platform<select value={f.account_id} onChange={(e) => setF({ ...f, account_id: e.target.value })}>{accounts.map((a) => <option key={a.id} value={a.id}>{PLATFORM_LABEL[a.platform]}</option>)}</select></label>
          <label className="field small">Type<select value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value as 'dm' | 'comment' })}><option value="dm">DM</option><option value="comment">Comment</option></select></label>
          <label className="field small">Message received (Manila time)<input type="datetime-local" required value={f.received} onChange={(e) => setF({ ...f, received: e.target.value })} /></label>
          <label className="field small">First reply (leave empty if not yet)<input type="datetime-local" value={f.replied} min={f.received} onChange={(e) => setF({ ...f, replied: e.target.value })} /></label>
        </div>
        <label className="field small">Replied by<input list="post-owners-r" value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })} /></label>
        <datalist id="post-owners-r">{OWNERS.map((o) => <option key={o} value={o} />)}</datalist>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
      </form>
    </Modal>
  );
}

// --- leads ---------------------------------------------------------------------
function Leads({ data, range, platform }: { data: SocialData; range: Range; platform: SocialPlatform | 'all' }) {
  const { backend, run } = useApp();
  const rows = leadsIn(data, platform === 'all' ? 'all' : [platform], range);
  const [f, setF] = useState({ date: today(), platform: 'linkedin_kern_personal' as LeadPlatform, name: '', notes: '', utm: '' });
  return (
    <Section title={<>Leads from social <span className="muted small">· {rows.length} in this period</span></>}>
      <form className="lead-form" onSubmit={async (e) => {
        e.preventDefault();
        if (!f.name.trim()) return;
        const ok = await run(() => backend.saveSocialLead({ date: f.date, platform: f.platform, lead_name_or_company: f.name.trim(), notes: f.notes.trim() || null, utm_source: f.utm.trim() || null }), 'Lead added');
        if (ok) setF({ ...f, name: '', notes: '', utm: '' });
      }}>
        <input aria-label="Lead name or company" placeholder="Name or company" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <select aria-label="Source" value={f.platform} onChange={(e) => setF({ ...f, platform: e.target.value as LeadPlatform })}>
          {(Object.keys(LEAD_LABEL) as LeadPlatform[]).map((p) => <option key={p} value={p}>{LEAD_LABEL[p]}</option>)}
        </select>
        <input aria-label="Date" type="date" value={f.date} max={today()} onChange={(e) => setF({ ...f, date: e.target.value })} />
        <input aria-label="Notes" placeholder="Notes (optional)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <input aria-label="UTM source" placeholder="utm_source (optional)" value={f.utm} onChange={(e) => setF({ ...f, utm: e.target.value })} />
        <button className="btn btn-primary btn-sm">Add lead</button>
      </form>
      {rows.length === 0 ? <Empty>No leads logged for this period.</Empty> : (
        <div className="table-wrap">
          <table className="table small">
            <thead><tr><th>Date</th><th>Lead</th><th>Source</th><th>Notes</th><th><span className="sr-only">Delete</span></th></tr></thead>
            <tbody>{rows.map((l) => (
              <tr key={l.id}>
                <td className="nowrap">{fmtDay(l.date)}</td><td>{l.lead_name_or_company}</td>
                <td className="nowrap">{LEAD_LABEL[l.platform]}{l.utm_source ? <span className="muted"> · {l.utm_source}</span> : null}</td>
                <td className="muted">{l.notes ?? ''}</td>
                <td><button className="btn-icon" aria-label={`Delete ${l.lead_name_or_company}`} onClick={() => confirm('Delete this lead?') && run(() => backend.deleteSocialLead(l.id))}>🗑</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function SocialConnections() {
  const { store, backend, run, isAdmin } = useApp();
  const data = store.social;
  if (!data) return null;
  const connect = (p: SocialPlatform) => run(async () => {
    const url = await backend.socialConnect(p, window.location.origin + window.location.pathname);
    if (url) window.location.assign(url);
  }, backend.mode === 'demo' ? `${PLATFORM_LABEL[p]} connected (demo)` : undefined);
  const lastRun = data.runs[0];
  return (
    <Section title="Social connections" action={isAdmin ? <button className="btn btn-ghost btn-sm" onClick={() => run(() => backend.socialRefresh(), 'Social numbers refreshed')}>Refresh now</button> : undefined}>
      <ul className="list">
        {data.accounts.map((a) => (
          <li key={a.id} className="list-row wrap">
            <i className={`dot-platform c-${a.platform}`} aria-hidden="true" />
            <div className="grow">
              <div className="title">{PLATFORM_LABEL[a.platform]} <span className="muted small">{a.mode === 'api' ? 'API' : 'Manual'}</span> <StatusBadge a={a} /></div>
              <div className={`small ${a.status === 'needs_reconnect' || a.status === 'error' ? 'error-text' : 'muted'}`}>{statusLine(a)}</div>
            </div>
            {isAdmin && (a.platform === 'linkedin' || a.platform === 'tiktok' ? (
              a.status === 'connected'
                ? <button className="btn btn-ghost btn-sm danger" onClick={() => confirm(`Disconnect ${PLATFORM_LABEL[a.platform]}? It goes back to manual entry.`) && run(() => backend.socialDisconnect(a.platform), 'Disconnected')}>Disconnect</button>
                : <button className="btn btn-primary btn-sm" onClick={() => connect(a.platform)}>{a.status === 'needs_reconnect' || a.status === 'error' ? 'Reconnect' : 'Connect'}</button>
            ) : <span className="muted small">{a.status === 'connected' ? 'Page token saved as a secret' : 'Add the Page token as a secret (README)'}</span>)}
          </li>
        ))}
      </ul>
      <p className="muted small">Syncs every day at 6:00 AM Manila time and re-reads the last 7 days. {lastRun ? `Last run ${fmtWhen(lastRun.started_at)}.` : ''} Tokens are kept on the server only and are never shown here.{!isAdmin ? ' Only Kern can connect or disconnect accounts.' : ''}</p>
    </Section>
  );
}

