// Social Analytics sync core: reads each platform's official API and turns the answers into rows.
// No database code here (index.ts supplies the store), so it can be tested with a fake HTTP client.
//
// Metric names were checked against the official docs in December 2026:
//   • Meta Graph API v27.0. Deprecated metrics are NOT used: page_impressions*, page_fans*, post_impressions*,
//     and Instagram "impressions" all return errors now. "Views" replaces impressions.
//   • LinkedIn Community Management API, LinkedIn-Version 202611 (Restli 2.0).
//   • TikTok Display API v2 (Login Kit scopes user.info.basic, user.info.stats, video.list). The Business
//     Accounts API needs a separate approval; see README "Switching TikTok to the Business API".
// Platforms change these often: if a sync starts failing with "invalid metric", check the docs first.

export type Platform = 'facebook' | 'instagram' | 'linkedin' | 'tiktok';
export const META_VERSION = 'v27.0';
export const LINKEDIN_VERSION = '202611';
export const DAYS_BACK = 7; // platforms report 24–48 hours late, so every run re-reads the last week

export interface DailyRow {
  date: string; followers: number | null; follower_change: number | null; reach: number | null; views: number | null;
  engagements: number | null; profile_views: number | null; link_clicks: number | null; comments: number | null; dms_received: number | null;
}
export interface PostRow {
  external_post_id: string; posted_at: string; post_type: 'post' | 'reel' | 'video' | 'story' | 'article';
  caption_excerpt: string | null; permalink: string | null;
  metrics: { views: number | null; reach: number | null; likes_reactions: number | null; comments: number | null; shares: number | null; saves: number | null; clicks: number | null };
}
export interface PlatformData { daily: DailyRow[]; posts: PostRow[]; warnings: string[] }

export interface Http {
  get(url: string, headers?: Record<string, string>): Promise<unknown>;
  post(url: string, body: unknown, headers?: Record<string, string>): Promise<unknown>;
}
/** Thrown when the token no longer works, so the account shows "Reconnect". */
export class AuthError extends Error {}

// --- dates (Manila) ---------------------------------------------------------
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
export const manilaDay = (d: string | number | Date) => dayFmt.format(new Date(d));
export function addDays(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const manilaStartSec = (day: string) => Math.floor(new Date(`${day}T00:00:00+08:00`).getTime() / 1000);
const manilaStartMs = (day: string) => new Date(`${day}T00:00:00+08:00`).getTime();

const blank = (date: string): DailyRow => ({ date, followers: null, follower_change: null, reach: null, views: null, engagements: null, profile_views: null, link_clicks: null, comments: null, dms_received: null });
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const sum = (...v: (number | null | undefined)[]) => (v.some((x) => typeof x === 'number') ? v.reduce<number>((a, x) => a + (x ?? 0), 0) : null);
const excerpt = (s: unknown) => (typeof s === 'string' && s.trim() ? s.trim().replace(/\s+/g, ' ').slice(0, 140) : null);
function rowsFor(days: string[]) { return new Map(days.map((d) => [d, blank(d)])); }
export function windowDays(today: string, back = DAYS_BACK) { return Array.from({ length: back }, (_, i) => addDays(today, i - back)); } // yesterday and the 6 days before
/** Net change from consecutive daily follower totals. */
function fillChanges(rows: DailyRow[]) {
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].follower_change == null && rows[i].followers != null && rows[i - 1].followers != null) rows[i].follower_change = rows[i].followers! - rows[i - 1].followers!;
  }
}

// --- Facebook Page ----------------------------------------------------------
type InsightValue = { value: unknown; end_time?: string };
type Insight = { name: string; period?: string; values?: InsightValue[]; total_value?: { value: unknown; breakdowns?: unknown } };

export async function facebook(http: Http, pageId: string, token: string, today: string): Promise<PlatformData> {
  const g = `https://graph.facebook.com/${META_VERSION}`;
  const days = windowDays(today);
  const rows = rowsFor(days);
  const warnings: string[] = [];
  const since = manilaStartSec(days[0]), until = manilaStartSec(today);
  const q = new URLSearchParams({
    metric: 'page_follows,page_daily_follows_unique,page_media_view,page_total_media_view_unique,page_post_engagements,page_views_total',
    period: 'day', since: String(since), until: String(until), access_token: token,
  });
  const ins = (await http.get(`${g}/${pageId}/insights?${q}`)) as { data: Insight[] };
  for (const m of ins.data ?? []) {
    for (const v of m.values ?? []) {
      // end_time marks the end of the day (07:00 UTC = midnight Pacific); the day reported is the one before it.
      const day = v.end_time ? addDays(manilaDay(v.end_time), -1) : null;
      const r = day ? rows.get(day) : undefined;
      if (!r) continue;
      const n = num(v.value);
      if (m.name === 'page_follows') r.followers = n;
      else if (m.name === 'page_media_view') r.views = n;
      else if (m.name === 'page_total_media_view_unique') r.reach = n;
      else if (m.name === 'page_post_engagements') r.engagements = n;
      else if (m.name === 'page_views_total') r.profile_views = n;
    }
  }
  const daily = [...rows.values()];
  fillChanges(daily);

  // Posts from the last 30 days, with lifetime totals.
  const posts: PostRow[] = [];
  const pq = new URLSearchParams({
    fields: 'id,created_time,message,permalink_url,status_type,shares,comments.summary(true).limit(0)',
    since: String(manilaStartSec(addDays(today, -30))), limit: '50', access_token: token,
  });
  const list = (await http.get(`${g}/${pageId}/posts?${pq}`)) as { data?: Record<string, any>[] };
  for (const p of list.data ?? []) {
    let views = null, reach = null, reactions = null, clicks = null;
    try {
      const mq = new URLSearchParams({ metric: 'post_media_view,post_total_media_view_unique,post_reactions_by_type_total,post_clicks', access_token: token });
      const pi = (await http.get(`${g}/${p.id}/insights?${mq}`)) as { data: Insight[] };
      for (const m of pi.data ?? []) {
        const v = m.values?.[0]?.value;
        if (m.name === 'post_media_view') views = num(v);
        else if (m.name === 'post_total_media_view_unique') reach = num(v);
        else if (m.name === 'post_clicks') clicks = num(v);
        else if (m.name === 'post_reactions_by_type_total' && v && typeof v === 'object') reactions = Object.values(v as Record<string, number>).reduce((a, x) => a + (x || 0), 0);
      }
    } catch (e) { if (e instanceof AuthError) throw e; warnings.push(`Facebook post ${p.id}: ${(e as Error).message}`); }
    posts.push({
      external_post_id: String(p.id), posted_at: new Date(p.created_time).toISOString(),
      post_type: String(p.status_type ?? '').includes('video') ? 'video' : 'post',
      caption_excerpt: excerpt(p.message), permalink: p.permalink_url ?? null,
      metrics: { views, reach, likes_reactions: reactions, comments: num(p.comments?.summary?.total_count), shares: num(p.shares?.count) ?? 0, saves: null, clicks },
    });
  }
  return { daily, posts, warnings };
}

// --- Instagram (business account linked to the Page) ------------------------
export async function instagram(http: Http, igUserId: string, token: string, today: string): Promise<PlatformData> {
  const g = `https://graph.facebook.com/${META_VERSION}`;
  const days = windowDays(today);
  const rows = rowsFor(days);
  const warnings: string[] = [];

  // Followers: IG only reports the current total, so the daily job stores it as yesterday's value to build history.
  const me = (await http.get(`${g}/${igUserId}?${new URLSearchParams({ fields: 'followers_count,username', access_token: token })}`)) as { followers_count?: number };
  rows.get(days[days.length - 1])!.followers = num(me.followers_count);

  // Reach as a daily series.
  const rq = new URLSearchParams({ metric: 'reach', period: 'day', metric_type: 'time_series', since: String(manilaStartSec(days[0])), until: String(manilaStartSec(today)), access_token: token });
  const reach = (await http.get(`${g}/${igUserId}/insights?${rq}`)) as { data: Insight[] };
  for (const v of reach.data?.[0]?.values ?? []) {
    const r = v.end_time ? rows.get(addDays(manilaDay(v.end_time), -1)) : undefined;
    if (r) r.reach = num(v.value);
  }
  // The other account metrics only come as totals over a range, so ask one day at a time.
  for (const day of days) {
    const tq = new URLSearchParams({
      metric: 'views,total_interactions,profile_links_taps,comments', period: 'day', metric_type: 'total_value',
      since: String(manilaStartSec(day)), until: String(manilaStartSec(addDays(day, 1))), access_token: token,
    });
    try {
      const t = (await http.get(`${g}/${igUserId}/insights?${tq}`)) as { data: Insight[] };
      const r = rows.get(day)!;
      for (const m of t.data ?? []) {
        const n = num(m.total_value?.value);
        if (m.name === 'views') r.views = n;
        else if (m.name === 'total_interactions') r.engagements = n;
        else if (m.name === 'profile_links_taps') r.link_clicks = n;
        else if (m.name === 'comments') r.comments = n;
      }
    } catch (e) { if (e instanceof AuthError) throw e; warnings.push(`Instagram ${day}: ${(e as Error).message}`); }
  }

  const posts: PostRow[] = [];
  const mq = new URLSearchParams({ fields: 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count', since: String(manilaStartSec(addDays(today, -30))), limit: '50', access_token: token });
  const media = (await http.get(`${g}/${igUserId}/media?${mq}`)) as { data?: Record<string, any>[] };
  for (const m of media.data ?? []) {
    const product = String(m.media_product_type ?? 'FEED');
    if (product === 'STORY') continue; // story insights disappear after 24 hours
    const met: PostRow['metrics'] = { views: null, reach: null, likes_reactions: num(m.like_count), comments: num(m.comments_count), shares: null, saves: null, clicks: null };
    try {
      const iq = new URLSearchParams({ metric: 'views,reach,saved,shares', access_token: token });
      const ins = (await http.get(`${g}/${m.id}/insights?${iq}`)) as { data: Insight[] };
      for (const x of ins.data ?? []) {
        const n = num(x.values?.[0]?.value ?? x.total_value?.value);
        if (x.name === 'views') met.views = n;
        else if (x.name === 'reach') met.reach = n;
        else if (x.name === 'saved') met.saves = n;
        else if (x.name === 'shares') met.shares = n;
      }
    } catch (e) { if (e instanceof AuthError) throw e; warnings.push(`Instagram post ${m.id}: ${(e as Error).message}`); }
    posts.push({
      external_post_id: String(m.id), posted_at: new Date(m.timestamp).toISOString(),
      post_type: product === 'REELS' ? 'reel' : 'post', caption_excerpt: excerpt(m.caption), permalink: m.permalink ?? null, metrics: met,
    });
  }
  return { daily: [...rows.values()], posts, warnings };
}

// --- LinkedIn company page --------------------------------------------------
export async function linkedin(http: Http, orgId: string, token: string, today: string): Promise<PlatformData> {
  const base = 'https://api.linkedin.com/rest';
  const h = { Authorization: `Bearer ${token}`, 'LinkedIn-Version': LINKEDIN_VERSION, 'X-Restli-Protocol-Version': '2.0.0' };
  const urn = encodeURIComponent(`urn:li:organization:${orgId}`);
  const days = windowDays(today);
  const rows = rowsFor(days);
  const warnings: string[] = [];
  const ti = `(timeRange:(start:${manilaStartMs(days[0]) - 1},end:${manilaStartMs(today)}),timeGranularityType:DAY)`;
  const dayOf = (e: { timeRange?: { start: number } }) => (e.timeRange ? rows.get(manilaDay(e.timeRange.start + 1)) : undefined);

  const net = (await http.get(`${base}/networkSizes/${urn}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`, h)) as { firstDegreeSize?: number };
  rows.get(days[days.length - 1])!.followers = num(net.firstDegreeSize);

  const fol = (await http.get(`${base}/organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity=${urn}&timeIntervals=${ti}`, h)) as { elements?: any[] };
  for (const e of fol.elements ?? []) {
    const r = dayOf(e); if (!r) continue;
    r.follower_change = sum(num(e.followerGains?.organicFollowerGain), num(e.followerGains?.paidFollowerGain));
  }
  const page = (await http.get(`${base}/organizationPageStatistics?q=organization&organization=${urn}&timeIntervals=${ti}`, h)) as { elements?: any[] };
  for (const e of page.elements ?? []) {
    const r = dayOf(e); if (!r) continue;
    const s = e.totalPageStatistics ?? {};
    r.profile_views = num(s.views?.allPageViews?.pageViews);
    const clicks = [...(s.clicks?.desktopCustomButtonClickCounts ?? []), ...(s.clicks?.mobileCustomButtonClickCounts ?? [])]
      .reduce((a: number, c: { clicks?: number }) => a + (c.clicks ?? 0), 0);
    r.link_clicks = clicks || null;
  }
  const share = (await http.get(`${base}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${urn}&timeIntervals=${ti}`, h)) as { elements?: any[] };
  for (const e of share.elements ?? []) {
    const r = dayOf(e); if (!r) continue;
    const s = e.totalShareStatistics ?? {};
    r.views = num(s.impressionCount);
    r.reach = num(s.uniqueImpressionsCount ?? s.uniqueImpressionsCounts); // the docs show both spellings
    r.engagements = sum(num(s.likeCount), num(s.commentCount), num(s.shareCount));
    r.comments = num(s.commentCount);
  }
  const daily = [...rows.values()];
  fillChanges(daily);

  // Recent posts and their lifetime totals.
  const posts: PostRow[] = [];
  try {
    const list = (await http.get(`${base}/posts?q=author&author=${urn}&count=20&sortBy=CREATED`, h)) as { elements?: any[] };
    const recent = (list.elements ?? []).filter((p) => p.createdAt && manilaDay(p.createdAt) >= addDays(today, -30));
    if (recent.length) {
      const shares = recent.filter((p) => String(p.id).startsWith('urn:li:share:')).map((p) => encodeURIComponent(p.id));
      const ugc = recent.filter((p) => String(p.id).startsWith('urn:li:ugcPost:')).map((p) => encodeURIComponent(p.id));
      const stats = new Map<string, any>();
      for (const [param, ids] of [['shares', shares], ['ugcPosts', ugc]] as const) {
        if (!ids.length) continue;
        const st = (await http.get(`${base}/organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=${urn}&${param}=List(${ids.join(',')})`, h)) as { elements?: any[] };
        for (const e of st.elements ?? []) stats.set(e.share ?? e.ugcPost, e.totalShareStatistics ?? {});
      }
      for (const p of recent) {
        const s = stats.get(p.id) ?? {};
        posts.push({
          external_post_id: String(p.id), posted_at: new Date(p.createdAt).toISOString(),
          post_type: p.content?.article ? 'article' : 'post', caption_excerpt: excerpt(p.commentary),
          permalink: `https://www.linkedin.com/feed/update/${p.id}/`,
          metrics: { views: num(s.impressionCount), reach: num(s.uniqueImpressionsCount ?? s.uniqueImpressionsCounts), likes_reactions: num(s.likeCount), comments: num(s.commentCount), shares: num(s.shareCount), saves: null, clicks: num(s.clickCount) },
        });
      }
    }
  } catch (e) { if (e instanceof AuthError) throw e; warnings.push(`LinkedIn posts: ${(e as Error).message}`); }
  return { daily, posts, warnings };
}

// --- TikTok (Display API) ---------------------------------------------------
export async function tiktok(http: Http, token: string, today: string): Promise<PlatformData> {
  const base = 'https://open.tiktokapis.com/v2';
  const h = { Authorization: `Bearer ${token}` };
  const days = windowDays(today);
  const rows = rowsFor(days);
  // The Display API gives current totals only (no reach or profile views): store them as yesterday's values.
  const u = (await http.get(`${base}/user/info/?fields=follower_count,likes_count,video_count`, h)) as { data?: { user?: { follower_count?: number } } };
  rows.get(days[days.length - 1])!.followers = num(u.data?.user?.follower_count);

  const posts: PostRow[] = [];
  const list = (await http.post(`${base}/video/list/?fields=id,create_time,title,video_description,share_url,view_count,like_count,comment_count,share_count`, { max_count: 20 }, h)) as { data?: { videos?: any[] } };
  for (const v of list.data?.videos ?? []) {
    const posted = new Date((v.create_time ?? 0) * 1000).toISOString();
    if (manilaDay(posted) < addDays(today, -30)) continue;
    posts.push({
      external_post_id: String(v.id), posted_at: posted, post_type: 'video',
      caption_excerpt: excerpt(v.title || v.video_description), permalink: v.share_url ?? null,
      metrics: { views: num(v.view_count), reach: null, likes_reactions: num(v.like_count), comments: num(v.comment_count), shares: num(v.share_count), saves: null, clicks: null },
    });
  }
  return { daily: [...rows.values()], posts, warnings: [] };
}

/** Days with nothing at all are dropped, so an empty answer never shows up as zeros. */
export const hasData = (r: DailyRow) => Object.entries(r).some(([k, v]) => k !== 'date' && v != null);

// --- running one platform with one retry ------------------------------------
export interface SyncStore {
  saveDaily(platform: Platform, rows: DailyRow[]): Promise<number>;
  savePosts(platform: Platform, posts: PostRow[], today: string): Promise<number>;
}
export interface RunResult { platform: Platform; status: 'ok' | 'error' | 'skipped' | 'auth'; rows: number; error?: string; warnings: string[] }

export async function runPlatform(platform: Platform, fetcher: (() => Promise<PlatformData>) | null, store: SyncStore, today: string,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<RunResult> {
  if (!fetcher) return { platform, status: 'skipped', rows: 0, warnings: [] };
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = await fetcher();
      const rows = (await store.saveDaily(platform, data.daily.filter(hasData))) + (await store.savePosts(platform, data.posts, today));
      return { platform, status: 'ok', rows, warnings: data.warnings };
    } catch (e) {
      lastErr = e;
      if (e instanceof AuthError) return { platform, status: 'auth', rows: 0, error: e.message, warnings: [] };
      if (attempt === 0) await wait(2000);
    }
  }
  return { platform, status: 'error', rows: 0, error: (lastErr as Error)?.message?.slice(0, 300) ?? 'Unknown error', warnings: [] };
}

/** Turns an HTTP error body from any of the four platforms into a plain-language error. */
export function platformError(status: number, body: any): Error {
  const meta = body?.error;
  if (meta && (meta.code === 190 || meta.type === 'OAuthException' && /token/i.test(meta.message ?? ''))) return new AuthError('The access token stopped working (password changed or admin rights removed). Please reconnect.');
  if (status === 401) return new AuthError('Access expired or was removed. Please reconnect.');
  const msg = meta?.message ?? body?.message ?? body?.error?.message ?? body?.error_description ?? `HTTP ${status}`;
  return new Error(String(msg).slice(0, 300));
}
