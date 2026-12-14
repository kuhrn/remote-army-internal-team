// Social Analytics calculations: ranges, totals, engagement rate, posts per week, response time.
// All days are Asia/Manila dates (YYYY-MM-DD). Superseded manual/CSV rows are ignored (API data wins).
import type { LeadPlatform, SocialAccount, SocialDaily, SocialData, SocialPlatform, SocialPost, SocialPostMetric } from './types';
import { addDays, manilaDay, monthStart, today, weekStart } from './time';

export type RangeKey = '7d' | '30d' | 'month' | 'custom';
export interface Range { from: string; to: string }
export const RANGE_LABEL: Record<RangeKey, string> = { '7d': 'Last 7 days', '30d': 'Last 30 days', month: 'This month', custom: 'Custom' };
export const PLATFORM_LABEL: Record<SocialPlatform, string> = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', tiktok: 'TikTok' };
export const LEAD_LABEL: Record<LeadPlatform, string> = {
  facebook: 'Facebook', instagram: 'Instagram', linkedin_company: 'LinkedIn (company page)',
  linkedin_kern_personal: 'LinkedIn (Kern’s personal)', tiktok: 'TikTok', other: 'Other',
};
/** Which lead sources belong to which platform filter. */
const LEAD_PLATFORM: Record<LeadPlatform, SocialPlatform | null> = {
  facebook: 'facebook', instagram: 'instagram', linkedin_company: 'linkedin', linkedin_kern_personal: 'linkedin', tiktok: 'tiktok', other: null,
};

/** "Last 7 days" = the 7 days up to and including today. */
export function rangeFor(key: RangeKey, custom: Range, day = today()): Range {
  if (key === '7d') return { from: addDays(day, -6), to: day };
  if (key === '30d') return { from: addDays(day, -29), to: day };
  if (key === 'month') return { from: monthStart(day), to: day };
  return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
}
export const daysIn = (r: Range) => Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;
/** The same number of days just before the range, for "vs previous period". */
export const previousRange = (r: Range): Range => ({ from: addDays(r.from, -daysIn(r)), to: addDays(r.from, -1) });

export const effective = (rows: SocialDaily[]) => rows.filter((r) => !r.superseded);

export interface Totals {
  followers: number | null; followerChange: number | null; reach: number | null; views: number | null;
  engagements: number | null; profileViews: number | null; linkClicks: number | null; comments: number | null; dms: number | null;
  /** engagements ÷ reach (or ÷ followers when there's no reach), as a percentage. */
  engagementRate: number | null; rateBasis: 'reach' | 'followers' | null;
  hasData: boolean;
}
const add = (a: number | null, b: number | null) => (b == null ? a : (a ?? 0) + b);

export function totals(data: SocialData, accounts: SocialAccount[], r: Range): Totals {
  const ids = new Set(accounts.map((a) => a.id));
  const rows = effective(data.daily).filter((x) => ids.has(x.account_id) && x.date >= r.from && x.date <= r.to);
  const t: Totals = { followers: null, followerChange: null, reach: null, views: null, engagements: null, profileViews: null, linkClicks: null, comments: null, dms: null, engagementRate: null, rateBasis: null, hasData: rows.length > 0 };
  for (const x of rows) {
    t.reach = add(t.reach, x.reach); t.views = add(t.views, x.views); t.engagements = add(t.engagements, x.engagements);
    t.profileViews = add(t.profileViews, x.profile_views); t.linkClicks = add(t.linkClicks, x.link_clicks);
    t.comments = add(t.comments, x.comments); t.dms = add(t.dms, x.dms_received);
  }
  // Followers: each account's latest total on or before the end of the range; net change summed per account.
  for (const a of accounts) {
    const mine = effective(data.daily).filter((x) => x.account_id === a.id && x.date <= r.to && x.followers != null);
    const last = mine[mine.length - 1];
    if (last) t.followers = add(t.followers, last.followers);
    const inRange = rows.filter((x) => x.account_id === a.id);
    const changes = inRange.filter((x) => x.follower_change != null);
    if (changes.length) t.followerChange = add(t.followerChange, changes.reduce((s, x) => s + x.follower_change!, 0));
    else {
      const before = mine.filter((x) => x.date < r.from).pop();
      const end = inRange.filter((x) => x.followers != null).pop();
      if (before && end) t.followerChange = add(t.followerChange, end.followers! - before.followers!);
    }
  }
  if (t.engagements != null && t.reach) { t.engagementRate = (t.engagements / t.reach) * 100; t.rateBasis = 'reach'; }
  else if (t.engagements != null && t.followers) { t.engagementRate = (t.engagements / t.followers) * 100; t.rateBasis = 'followers'; }
  return t;
}

/** Change vs the previous period as a fraction (0.12 = +12%), or null when either side has no data. */
export const change = (now: number | null, before: number | null) => (now == null || before == null || before === 0 ? null : (now - before) / Math.abs(before));

// --- posts ------------------------------------------------------------------
export interface PostRow {
  post: SocialPost; platform: SocialPlatform; day: string;
  views: number | null; reach: number | null; engagements: number | null; rate: number | null; metrics?: SocialPostMetric;
}
/** Each post with its most recent numbers (API wins over manual on the same day). */
export function postRows(data: SocialData, accounts: SocialAccount[], r?: Range): PostRow[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const latest = new Map<string, SocialPostMetric>();
  for (const m of data.postMetrics) {
    const cur = latest.get(m.post_id);
    if (!cur || m.date > cur.date || (m.date === cur.date && m.source === 'api')) latest.set(m.post_id, m);
  }
  return data.posts.filter((p) => byId.has(p.account_id)).map((p) => {
    const m = latest.get(p.id);
    const parts = m ? [m.likes_reactions, m.comments, m.shares, m.saves] : [];
    const eng = parts.some((x) => x != null) ? parts.reduce<number>((s, x) => s + (x ?? 0), 0) : null;
    return { post: p, platform: byId.get(p.account_id)!.platform, day: manilaDay(p.posted_at), views: m?.views ?? null, reach: m?.reach ?? null, engagements: eng, rate: eng != null && m?.reach ? (eng / m.reach) * 100 : null, metrics: m };
  }).filter((x) => !r || (x.day >= r.from && x.day <= r.to));
}

/** Posts published in the Manila week (Mon–Sun) containing `day`. */
export function postsThisWeek(data: SocialData, accounts: SocialAccount[], day = today()) {
  const s = weekStart(day), e = addDays(s, 6);
  const ids = new Set(accounts.map((a) => a.id));
  return data.posts.filter((p) => ids.has(p.account_id) && manilaDay(p.posted_at) >= s && manilaDay(p.posted_at) <= e).length;
}

// --- responses and leads ------------------------------------------------------
export function responseStats(data: SocialData, accounts: SocialAccount[], r: Range) {
  const ids = new Set(accounts.map((a) => a.id));
  const rows = data.responses.filter((x) => ids.has(x.account_id) && manilaDay(x.received_at) >= r.from && manilaDay(x.received_at) <= r.to);
  const answered = rows.filter((x) => x.first_reply_at);
  const avgHours = answered.length ? answered.reduce((s, x) => s + (Date.parse(x.first_reply_at!) - Date.parse(x.received_at)), 0) / answered.length / 3600e3 : null;
  return { avgHours, logged: rows.length, comments: rows.filter((x) => x.channel === 'comment').length, dms: rows.filter((x) => x.channel === 'dm').length };
}
export function leadsIn(data: SocialData, platforms: SocialPlatform[] | 'all', r: Range) {
  return data.leads.filter((l) => l.date >= r.from && l.date <= r.to && (platforms === 'all' || (LEAD_PLATFORM[l.platform] && platforms.includes(LEAD_PLATFORM[l.platform]!))));
}

// --- chart series -------------------------------------------------------------
export interface Series { key: SocialPlatform; label: string; points: { x: string; y: number }[] }
export function series(data: SocialData, accounts: SocialAccount[], r: Range, field: 'followers' | 'engagements'): Series[] {
  return accounts.map((a) => ({
    key: a.platform, label: PLATFORM_LABEL[a.platform],
    points: effective(data.daily).filter((x) => x.account_id === a.id && x.date >= r.from && x.date <= r.to && x[field] != null)
      .map((x) => ({ x: x.date, y: x[field]! })),
  })).filter((s) => s.points.length > 0);
}

// --- formatting ---------------------------------------------------------------
export const fmtCount = (n: number | null | undefined) => (n == null ? '—' : n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : Math.round(n).toLocaleString('en-PH'));
export const fmtPct = (n: number | null | undefined, digits = 1) => (n == null ? '—' : `${n.toFixed(digits)}%`);
export function fmtHours(h: number | null) {
  if (h == null) return '—';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  if (h < 48) return `${h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h)}h`;
  return `${Math.round(h / 24)}d`;
}
export function fmtChange(c: number | null) {
  if (c == null) return null;
  const pct = Math.round(c * 100);
  return { text: `${pct > 0 ? '+' : ''}${pct}%`, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' } as const;
}

// --- CSV import -----------------------------------------------------------------
/** Column names in each platform's own analytics export, matched loosely. */
const CSV_FIELDS: [keyof Omit<SocialDaily, 'id' | 'account_id' | 'date' | 'source' | 'entered_by' | 'superseded' | 'created_at'>, RegExp][] = [
  ['follower_change', /(new|net|organic)\s*follow|follower[s]?\s*(gain|change|growth)|follows$/i],
  ['followers', /^(total\s*)?followers?(\s*count)?$|^followers\s*total/i],
  ['reach', /reach|unique\s*impressions|accounts\s*reached/i],
  ['views', /^views?$|impressions|video\s*views|post\s*views/i],
  ['engagements', /engagements?$|interactions|total\s*engagement/i],
  ['profile_views', /profile\s*(views|visits)|page\s*views/i],
  ['link_clicks', /link\s*clicks|website\s*clicks|link\s*taps|clicks$/i],
  ['comments', /^comments?$/i],
  ['dms_received', /messages|^dms?$|direct\s*messages/i],
];
export interface CsvParse { rows: Omit<SocialDaily, 'id' | 'account_id' | 'source' | 'entered_by' | 'superseded' | 'created_at'>[]; mapped: string[]; skipped: number }

function splitCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t' || c === ';') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((c) => c.trim()));
}
function parseDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); // LinkedIn and Meta exports use MM/DD/YYYY
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  const d = Date.parse(t);
  return Number.isNaN(d) ? null : new Date(d).toISOString().slice(0, 10);
}
/** Reads a platform's CSV export: needs a date column; other columns are matched by name. */
export function parseCsv(text: string): CsvParse {
  // Some exports start with a title line or two before the real header: find the first row with a date column.
  const all = splitCsv(text.replace(/^﻿/, ''));
  const hi = all.findIndex((r) => r.some((c) => /^\s*date\s*$/i.test(c)));
  if (hi < 0) throw new Error('No “Date” column found. Use the CSV exported from the platform’s analytics page.');
  const header = all[hi].map((h) => h.trim());
  const dateCol = header.findIndex((h) => /^date$/i.test(h));
  const cols = new Map<number, CsvParse['mapped'][number]>();
  const used = new Set<string>();
  header.forEach((h, i) => {
    if (i === dateCol) return;
    const hit = CSV_FIELDS.find(([f, re]) => !used.has(f) && re.test(h));
    if (hit) { cols.set(i, hit[0]); used.add(hit[0]); }
  });
  if (!cols.size) throw new Error('None of the columns matched (followers, reach, views, engagements…). Check it’s the platform’s analytics export.');
  const rows: CsvParse['rows'] = []; let skipped = 0;
  for (const r of all.slice(hi + 1)) {
    const date = parseDate(r[dateCol] ?? '');
    if (!date) { skipped++; continue; }
    const row: CsvParse['rows'][number] = { date, followers: null, follower_change: null, reach: null, views: null, engagements: null, profile_views: null, link_clicks: null, comments: null, dms_received: null };
    for (const [i, f] of cols) {
      const n = Number(String(r[i] ?? '').replace(/[,\s%]/g, ''));
      if (String(r[i] ?? '').trim() !== '' && Number.isFinite(n)) (row as Record<string, unknown>)[f] = Math.round(n);
    }
    rows.push(row);
  }
  return { rows, mapped: [...cols.values()], skipped };
}
