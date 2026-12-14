// Tests the Social Analytics sync core (supabase/functions/social/platforms.ts) with fake platform
// answers shaped like the official API docs. Run: node tests/social-sync.test.ts
import assert from 'node:assert/strict';
import { facebook, instagram, linkedin, tiktok, runPlatform, hasData, windowDays, platformError, AuthError, type Http, type DailyRow, type PostRow } from '../supabase/functions/social/platforms.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };

const today = '2026-12-15';
const days = windowDays(today); // Dec 8 … Dec 14
// Meta reports each day with end_time at the end of that day (Pacific time, 08:00 UTC next day).
const endOf = (day: string) => { const d = new Date(`${day}T08:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().replace('.000Z', '+0000'); };

class FakeHttp implements Http {
  calls: string[] = [];
  routes: [RegExp, unknown | ((u: string) => unknown)][];
  constructor(routes: [RegExp, unknown | ((u: string) => unknown)][]) { this.routes = routes; }
  async get(url: string) { return this.answer(url); }
  async post(url: string) { return this.answer(url); }
  private answer(url: string) {
    this.calls.push(url);
    const r = this.routes.find(([re]) => re.test(url));
    if (!r) throw new Error(`unexpected request ${url}`);
    const v = r[1];
    if (v instanceof Error) throw v;
    return typeof v === 'function' ? (v as (u: string) => unknown)(url) : v;
  }
}

console.log('Facebook Page');
const fbHttp = new FakeHttp([
  [/\/PAGE\/insights\?/, { data: [
    { name: 'page_follows', period: 'day', values: days.map((d, i) => ({ value: 1000 + i * 3, end_time: endOf(d) })) },
    { name: 'page_media_view', period: 'day', values: days.map((d) => ({ value: 500, end_time: endOf(d) })) },
    { name: 'page_total_media_view_unique', period: 'day', values: days.map((d) => ({ value: 320, end_time: endOf(d) })) },
    { name: 'page_post_engagements', period: 'day', values: days.map((d) => ({ value: 25, end_time: endOf(d) })) },
  ] }],
  [/\/PAGE\/posts\?/, { data: [{ id: 'P_1', created_time: '2026-12-10T03:00:00+0000', message: 'Hiring VAs   this week!', permalink_url: 'https://fb.com/p1', status_type: 'added_photos', comments: { summary: { total_count: 4 } } }] }],
  [/\/P_1\/insights\?/, { data: [
    { name: 'post_media_view', values: [{ value: 900 }] }, { name: 'post_total_media_view_unique', values: [{ value: 610 }] },
    { name: 'post_reactions_by_type_total', values: [{ value: { like: 30, love: 5 } }] }, { name: 'post_clicks', values: [{ value: 12 }] },
  ] }],
]);
const fb = await facebook(fbHttp, 'PAGE', 'tok', today);
ok(fbHttp.calls[0].includes('/v27.0/') && !/page_impressions|page_fans|post_impressions/.test(fbHttp.calls.join(' ')), 'uses Graph API v27.0 and no deprecated metrics (impressions, page_fans)');
ok(fb.daily.length === 7 && fb.daily[0].date === '2026-12-08' && fb.daily[6].date === '2026-12-14', 're-reads the last 7 days (data arrives 24–48 h late)');
ok(fb.daily[6].followers === 1018 && fb.daily[6].follower_change === 3, 'followers per day, with the net change worked out');
ok(fb.daily[0].views === 500 && fb.daily[0].reach === 320 && fb.daily[0].engagements === 25, '"Views" (page_media_view) and reach (page_total_media_view_unique) per day');
const p1 = fb.posts[0];
ok(p1.caption_excerpt === 'Hiring VAs this week!' && p1.metrics.likes_reactions === 35 && p1.metrics.comments === 4 && p1.metrics.shares === 0 && p1.metrics.clicks === 12, 'posts with views, reach, reactions, comments, shares and clicks');

console.log('Instagram');
const igHttp = new FakeHttp([
  [/\/IG\?fields=followers_count/, { followers_count: 2450 }],
  [/\/IG\/insights\?metric=reach/, { data: [{ name: 'reach', values: days.map((d, i) => ({ value: 700 + i, end_time: endOf(d) })) }] }],
  [/\/IG\/insights\?metric=views/, { data: [{ name: 'views', total_value: { value: 1500 } }, { name: 'total_interactions', total_value: { value: 88 } }, { name: 'profile_links_taps', total_value: { value: 6 } }, { name: 'comments', total_value: { value: 9 } }] }],
  [/\/IG\/media\?/, { data: [
    { id: 'M1', caption: 'Reel', media_product_type: 'REELS', permalink: 'https://ig/m1', timestamp: '2026-12-11T05:00:00+0000', like_count: 140, comments_count: 11 },
    { id: 'S1', media_product_type: 'STORY', timestamp: '2026-12-14T05:00:00+0000' },
  ] }],
  [/\/M1\/insights\?/, { data: [{ name: 'views', values: [{ value: 5000 }] }, { name: 'reach', values: [{ value: 3100 }] }, { name: 'saved', values: [{ value: 22 }] }, { name: 'shares', values: [{ value: 8 }] }] }],
]);
const ig = await instagram(igHttp, 'IG', 'tok', today);
ok(!/impressions|plays/.test(igHttp.calls.join(' ')), 'no deprecated Instagram metrics (impressions, plays)');
ok(ig.daily[6].followers === 2450 && ig.daily[0].followers === null, 'current follower total is stored for yesterday, so the daily job builds the history');
ok(ig.daily[3].reach === 703 && ig.daily[3].views === 1500 && ig.daily[3].engagements === 88 && ig.daily[3].link_clicks === 6, 'reach, views, interactions and link taps per day');
ok(ig.posts.length === 1 && ig.posts[0].post_type === 'reel' && ig.posts[0].metrics.saves === 22 && ig.posts[0].metrics.likes_reactions === 140, 'reels with views, reach, likes, saves; stories skipped');

console.log('LinkedIn company page');
const ms = (d: string) => new Date(`${d}T00:00:00+08:00`).getTime();
const liHttp = new FakeHttp([
  [/networkSizes/, { firstDegreeSize: 812 }],
  [/organizationalEntityFollowerStatistics/, { elements: days.map((d) => ({ timeRange: { start: ms(d), end: ms(d) + 864e5 }, followerGains: { organicFollowerGain: 2, paidFollowerGain: 0 } })) }],
  [/organizationPageStatistics/, { elements: days.map((d) => ({ timeRange: { start: ms(d), end: ms(d) + 864e5 }, totalPageStatistics: { views: { allPageViews: { pageViews: 14 } }, clicks: { desktopCustomButtonClickCounts: [{ clicks: 1 }], mobileCustomButtonClickCounts: [] } } })) }],
  [/organizationalEntityShareStatistics.*shares=List/, { elements: [{ share: 'urn:li:share:1', totalShareStatistics: { impressionCount: 400, uniqueImpressionsCount: 260, likeCount: 12, commentCount: 2, shareCount: 1, clickCount: 9 } }] }],
  [/organizationalEntityShareStatistics.*timeIntervals/, { elements: days.map((d) => ({ timeRange: { start: ms(d), end: ms(d) + 864e5 }, totalShareStatistics: { impressionCount: 90, uniqueImpressionsCounts: 60, likeCount: 4, commentCount: 1, shareCount: 0, clickCount: 3 } })) }],
  [/\/rest\/posts\?/, { elements: [{ id: 'urn:li:share:1', createdAt: ms('2026-12-09') + 3600e3, commentary: 'We are hiring' }] }],
]);
const li = await linkedin(liHttp, '123', 'tok', today);
ok(li.daily[6].followers === 812 && li.daily[2].follower_change === 2, 'follower total (network size) and daily follower gains');
ok(li.daily[0].profile_views === 14 && li.daily[0].link_clicks === 1 && li.daily[0].views === 90 && li.daily[0].reach === 60 && li.daily[0].engagements === 5, 'page views, button clicks, impressions shown as views, unique impressions as reach');
ok(li.posts[0].metrics.views === 400 && li.posts[0].metrics.clicks === 9 && li.posts[0].permalink!.includes('urn:li:share:1'), 'company-page posts with their statistics');

console.log('TikTok');
const ttHttp = new FakeHttp([
  [/user\/info/, { data: { user: { follower_count: 310 } } }],
  [/video\/list/, { data: { videos: [{ id: 'v1', create_time: Math.floor(ms('2026-12-12') / 1000), title: 'Day in the life', share_url: 'https://tiktok/v1', view_count: 2200, like_count: 180, comment_count: 7, share_count: 4 }] } }],
]);
const tt = await tiktok(ttHttp, 'tok', today);
ok(tt.daily[6].followers === 310 && tt.posts[0].metrics.views === 2200 && tt.posts[0].metrics.reach === null, 'follower count and per-video counts (reach isn’t available, so it stays empty, not zero)');

console.log('Running platforms');
const saved: { daily: DailyRow[]; posts: PostRow[] } = { daily: [], posts: [] };
const store = { async saveDaily(_p: string, r: DailyRow[]) { saved.daily.push(...r); return r.length; }, async savePosts(_p: string, p: PostRow[]) { saved.posts.push(...p); return p.length; } };
const noWait = async () => {};
let r = await runPlatform('tiktok', () => tiktok(ttHttp, 'tok', today), store, today, noWait);
ok(r.status === 'ok' && saved.daily.length === 1 && saved.daily.every(hasData), 'days with no numbers are not saved, so nothing shows as a fake zero');
ok((await runPlatform('linkedin', null, store, today, noWait)).status === 'skipped', 'a platform that isn’t connected is skipped');
let tries = 0;
r = await runPlatform('facebook', async () => { if (++tries === 1) throw new Error('timeout'); return fb; }, store, today, noWait);
ok(r.status === 'ok' && tries === 2, 'a failed request is retried once');
r = await runPlatform('instagram', async () => { throw new Error('Service unavailable'); }, store, today, noWait);
ok(r.status === 'error' && r.error === 'Service unavailable', 'a platform that keeps failing reports its error (and the others still run)');
r = await runPlatform('facebook', async () => { throw platformError(400, { error: { code: 190, type: 'OAuthException', message: 'Error validating access token' } }); }, store, today, noWait);
ok(r.status === 'auth' && /reconnect/i.test(r.error!), 'an expired or revoked token asks for Reconnect instead of retrying');
ok(platformError(401, {}) instanceof AuthError && !(platformError(500, { message: 'x' }) instanceof AuthError), 'only authentication errors are treated as Reconnect');

console.log(`\nAll ${passed} social sync checks passed.`);
