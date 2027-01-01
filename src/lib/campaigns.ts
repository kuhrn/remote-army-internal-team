// Lead Generation → Campaigns: the shapes and rules. Pages: src/components/campaigns. Database: 0013_campaigns.sql and 0014_nurture_results.sql.
// The dashboard sends nothing by itself: a person sends each message and says so here.
import type { LeadQuery, LeadStatus } from './leads';

export const CHANNELS = { email: { label: 'Email', done: 'Mark as sent' }, linkedin: { label: 'LinkedIn message', done: 'Mark as sent' }, call: { label: 'Call', done: 'Mark as called' } } as const;
export type Channel = keyof typeof CHANNELS;
export const CAMPAIGN_STATES = { draft: 'Draft', running: 'Running', paused: 'Paused', ended: 'Ended' } as const;
export type CampaignState = keyof typeof CAMPAIGN_STATES;
/** The days of the team's follow-up plan in Notion. */
export const PLAN_DAYS = [1, 3, 7, 14];
/** Nurture: one email a month, for leads who didn't reply or said "not now". */
export const NURTURE_DAYS = 30;
/** Someone is talking to these leads, or they are finished: no more follow-ups. */
export const STOP_STATUSES: readonly LeadStatus[] = ['Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested'];

export interface Step { day: number; channel: Channel; subject: string; body: string }
/** nurture: emails only, a month apart, one list at a time. per_day is then the emails a day in all, not only new leads. */
export interface CampaignFields { name: string; steps: Step[]; per_day: number; nurture?: boolean }
export interface Campaign extends CampaignFields {
  id: string; state: CampaignState; created_by: string | null; created_at: string;
  /** Leads that wait for their first step, are in follow-up, finished every step, or stopped. */
  waiting: number; going: number; done: number; stopped: number; sent: number; sent_today: number;
  /** Results, in people: who got at least one message, and of those who replied, booked a call and became a client. */
  contacted: number; replied: number; booked: number; clients: number;
}
export interface TodayItem {
  campaign_id: string; campaign: string; nurture: boolean; step: number; steps: number; channel: Channel; subject: string | null; body: string; due: string | null;
  lead_id: string; name: string; company: string | null; email: string | null; phone: string | null; links: string | null;
}
export interface CampaignLead { lead_id: string; name: string; company: string | null; step: number; due: string | null; state: 'active' | 'done' | 'stopped'; reason: string | null; sent: number; last_sent_on: string | null }
/** Why a lead wasn't added, with how many. */
export type LeftOut = 'blocked' | 'here' | 'busy' | 'status' | 'no_email';
export type Added = { added: number } & Partial<Record<LeftOut, number>>;
export interface Template { id: string; name: string; subject: string; body: string }
export interface CampaignSettings { footer: string; send_from: string }
export interface Block { key: string; label: string; reason: string | null; created_by: string | null; created_at: string }

export interface CampaignsApi {
  campaigns(): Promise<Campaign[]>;
  campaignToday(): Promise<TodayItem[]>;
  /** Adds a campaign (id null) as a draft, or changes one. Returns its id. */
  saveCampaign(id: string | null, c: CampaignFields): Promise<string>;
  setCampaignState(id: string, state: CampaignState): Promise<void>;
  deleteCampaign(id: string): Promise<void>;
  campaignLeads(id: string, page: number): Promise<{ rows: CampaignLead[]; total: number; page: number; pages: number }>;
  /** Adds the leads with these ids, or every lead that matches a filter. */
  addToCampaign(id: string, which: string[] | LeadQuery): Promise<Added>;
  takeOutOfCampaign(id: string, lead: string): Promise<void>;
  /** One step is sent, or skipped. */
  campaignStep(i: Pick<TodayItem, 'campaign_id' | 'lead_id' | 'step'>, sent: boolean): Promise<void>;
  /** They said "not now": follow-ups stop, and they hear from us again in a month. True when they are on the nurture list. */
  notNow(lead: string): Promise<boolean>;
  /** Leads that finished a campaign without a reply and were never on the nurture list. */
  nurtureReady(): Promise<string[]>;
  /** The campaigns a lead is or was in. */
  leadCampaigns(lead: string): Promise<(Omit<CampaignLead, 'name' | 'company' | 'lead_id'> & { campaign_id: string; campaign: string; steps: number })[]>;
  messageTemplates(): Promise<Template[]>;
  saveMessage(id: string | null, t: Omit<Template, 'id'>): Promise<void>;
  deleteMessage(id: string): Promise<void>;
  campaignSettings(): Promise<CampaignSettings>;
  saveCampaignSettings(s: CampaignSettings): Promise<void>;
  blocks(): Promise<Block[]>;
  block(b: Pick<Block, 'key' | 'label' | 'reason'>): Promise<void>;
  unblock(key: string): Promise<void>;
}

// --- messages ----------------------------------------------------------------------------------------------------------
export const BLANKS = ['first name', 'name', 'company', 'my name'] as const;
/** "Dr. Ana Cole, MBA" → "Ana". */
export function firstNameOf(name: string): string {
  const words = name.replace(/,.*$/, '').trim().split(/\s+/);
  while (words.length > 1 && /^(mr|mrs|ms|miss|mx|dr|prof|atty|engr)\.?$/i.test(words[0])) words.shift();
  return words[0];
}
/** Fills in the {blanks}. Without a company, {company} reads "your business". */
export const fill = (text: string, l: { name: string; company: string | null }, me: string) =>
  text.replace(/\{([^{}]*)\}/g, (all, k: string) => ({ 'first name': firstNameOf(l.name), name: l.name, company: l.company || 'your business', 'my name': me } as Record<string, string>)[k.trim().toLowerCase()] ?? all);
/** A {blank} that would be sent as it stands, or ''. */
export const badBlank = (text: string) => (text.match(/\{[^{}]*\}?/g) ?? []).find((b) => !BLANKS.includes(b.replace(/[{}]/g, '').trim().toLowerCase() as typeof BLANKS[number]) || !b.endsWith('}')) ?? '';
/** What goes out for this step: an email also gets the footer. */
export const message = (i: Pick<TodayItem, 'channel' | 'subject' | 'body' | 'name' | 'company'>, s: CampaignSettings, me: string) => ({
  subject: fill(i.subject ?? '', i, me), body: fill(i.channel === 'email' && s.footer.trim() ? `${i.body.trim()}\n\n${s.footer.trim()}` : i.body.trim(), i, me),
});
/** A new Gmail message with everything filled in; `from` picks the account when someone is signed in to several. */
export const gmailLink = (to: string, subject: string, body: string, from: string) =>
  `https://mail.google.com/mail/?${from ? `authuser=${encodeURIComponent(from)}&` : ''}view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
/** Their LinkedIn page, or else their first link. */
export const profileLink = (links: string | null) => { const all = links?.match(/https?:\/\/[^\s<>()[\]"',]+/gi) ?? []; return all.find((l) => /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(l)) ?? all[0] ?? null; };

// --- saving ------------------------------------------------------------------------------------------------------------
/** Tidies a campaign or says in plain words what's wrong. The database checks the same (campaign_steps_ok). */
export function cleanCampaign(c: CampaignFields): CampaignFields {
  const name = c.name.trim();
  if (!name) throw new Error('Give the campaign a name.');
  if (!Number.isInteger(c.per_day) || c.per_day < 1 || c.per_day > 100) throw new Error(`${c.nurture ? 'Emails' : 'New leads'} a day must be between 1 and 100.`);
  if (!c.steps.length) throw new Error('Add at least one step.');
  if (c.nurture ? c.steps.length > 24 : c.steps.length > 10) throw new Error(c.nurture ? 'Nurture can have 24 emails at most.' : 'A campaign can have 10 steps at most.');
  const plan = c.nurture ? c.steps.map((s, i): Step => ({ ...s, day: 1 + NURTURE_DAYS * i, channel: 'email' })) : c.steps;
  const steps = plan.map((s, i) => {
    const at = `${c.nurture ? 'Email' : 'Step'} ${i + 1}`, body = s.body.trim(), subject = s.channel === 'email' ? s.subject.trim() : '', bad = badBlank(subject) || badBlank(body);
    if (!Number.isInteger(s.day) || s.day > 999 || (i === 0 ? s.day !== 1 : s.day <= plan[i - 1].day)) throw new Error(i === 0 ? 'The first step is always day 1.' : `${at}: the day must be after day ${plan[i - 1].day}.`);
    if (s.channel === 'email' && !subject) throw new Error(`${at}: write a subject.`);
    if (!body) throw new Error(`${at}: write the message.`);
    if (bad) throw new Error(`${at}: ${bad} isn’t a blank the dashboard can fill in.`);
    return { day: s.day, channel: s.channel, subject, body };
  });
  return { name, per_day: c.per_day, steps, nurture: !!c.nurture };
}
export function cleanTemplate(t: Omit<Template, 'id'>): Omit<Template, 'id'> {
  const out = { name: t.name.trim(), subject: t.subject.trim(), body: t.body.trim() }, bad = badBlank(out.subject) || badBlank(out.body);
  if (!out.name) throw new Error('Give the template a name.');
  if (!out.body) throw new Error('Write the message.');
  if (bad) throw new Error(`${bad} isn’t a blank the dashboard can fill in.`);
  return out;
}
export function cleanSettings(s: CampaignSettings): CampaignSettings {
  const out = { footer: s.footer.trim(), send_from: s.send_from.trim().toLowerCase() }, bad = badBlank(out.footer);
  if (out.send_from && !isEmail(out.send_from)) throw new Error('Enter one full email address to send from, or leave it empty.');
  if (bad) throw new Error(`${bad} isn’t a blank the dashboard can fill in.`);
  return out;
}
export const isEmail = (s: string) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);

const WHY: Record<LeftOut, (n: number) => string> = {
  blocked: () => 'marked do not contact', here: () => 'already in it', busy: () => 'in another campaign', status: () => 'already replied or finished', no_email: () => 'without an email',
};
/** "52 leads added. Left out: 2 without an email, 1 marked do not contact." */
export function addedText(a: Added): string {
  const out = (Object.keys(WHY) as LeftOut[]).filter((k) => a[k]).map((k) => `${a[k]!.toLocaleString('en-US')} ${WHY[k](a[k]!)}`);
  return `${a.added.toLocaleString('en-US')} ${a.added === 1 ? 'lead' : 'leads'} added${out.length ? `. Left out: ${out.join(', ')}` : ''}`;
}
