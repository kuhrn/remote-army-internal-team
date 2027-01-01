// The Campaigns pages in demo mode, with the rules of 0013_campaigns.sql and 0014_nurture_results.sql. Everything is saved in this browser only.
import { NURTURE_DAYS, PLAN_DAYS, STOP_STATUSES, cleanCampaign, cleanSettings, cleanTemplate, type Added, type Block, type Campaign, type CampaignFields, type CampaignSettings, type CampaignState, type CampaignsApi, type Step, type Template } from './campaigns';
import { LEADS_PER_PAGE, compareLeads, leadKey, type Lead, type LeadEvent, type LeadFields, type LeadQuery } from './leads';
import { addDays, today } from './time';

export const CAMPAIGNS_KEY = 'ra-dashboard-demo-campaigns-v1';
interface Place { campaign_id: string; lead_id: string; step: number; due: string | null; state: 'active' | 'done' | 'stopped'; reason: string | null; sent: number; started_on: string | null; last_sent_on: string | null }
interface Row extends CampaignFields { id: string; state: CampaignState; created_by: string | null; created_at: string }
interface Data { campaigns: Row[]; places: Place[]; templates: Template[]; settings: CampaignSettings; blocks: Block[] }
interface LeadsData { leads: Lead[]; events: LeadEvent[] }
interface Leads {
  load(): LeadsData; save(t: LeadsData, action: string, logged: Lead[], summary: string): void;
  change(events: LeadEvent[], l: Lead, p: Partial<LeadFields>): void; match(q: LeadQuery): (l: Lead) => boolean; user(): string | null;
}
const uid = () => crypto.randomUUID(), now = () => new Date().toISOString();
const RANK = { High: 1, Medium: 2, Low: 3 } as const;

export function demoCampaigns(src: Leads): CampaignsApi {
  const place = (campaign_id: string, lead_id: string, x: Partial<Place> = {}): Place => ({ campaign_id, lead_id, step: 1, due: null, state: 'active', reason: null, sent: 0, started_on: null, last_sent_on: null, ...x });
  const first = (leads: Lead[]): Data => {
    const T = (name: string, subject: string, body: string): Template => ({ id: uid(), name, subject, body });
    const templates = [
      T('Intro', 'Can I run something by you?', 'Hey {first name}, just dropping by your inbox real quick.\n\nHow do you usually handle the busy admin side of things at {company}?\n\nLemme know.'),
      T('Follow-up 1', 'Quick question for you', 'Hey {first name}, just dropping by your inbox.\n\nCurious if trying a VA for a few hours is something you’d be open to exploring, even briefly.\n\nLet me know.'),
      T('Trial offer', 'Sharing a small idea', 'Hey {first name}, just dropping by your inbox.\n\nWe’ve been letting some businesses try a few hours of VA support for free. If it helps, you can continue. If not, no hard feelings at all.'),
      T('Final follow-up', 'Thought this might be useful', 'Hi {first name}, just leaving a quick note here.\n\nIf you’d like a quick look at how it works, I’m happy to share.\n\nAppreciate your time.'),
    ];
    const care: Row = { id: uid(), name: 'Monthly nurture (DEMO)', nurture: true, state: 'running', per_day: 5, created_by: src.user(), created_at: now(), steps: [
      { day: 1, channel: 'email', subject: 'A small tip for a busy week', body: 'Hi {first name}, a small tip you can try this week.\n\nWrite down every task that takes you more than 10 minutes, then mark the ones someone else could do.' },
      { day: 31, channel: 'email', subject: 'One task is enough to start', body: 'Hi {first name}, another small tip.\n\nIf you hand off work, start with one task instead of everything at once.' }] };
    templates.push(T('Nurture 1: tip, what to hand off', care.steps[0].subject, care.steps[0].body), T('Nurture 2: tip, start with one task', care.steps[1].subject, care.steps[1].body));
    const c: Row = { id: uid(), name: 'Free VA trial (DEMO)', state: 'running', per_day: 5, created_by: src.user(), created_at: now(), steps: templates.slice(0, 4).map((t, i): Step => ({ day: PLAN_DAYS[i], channel: 'email', subject: t.subject, body: t.body })) };
    const day = today(), mail = leads.filter((l) => l.email), of = (s: Lead['status'], n: number) => mail.filter((l) => l.status === s).slice(0, n);
    return {
      campaigns: [care, c], templates, settings: { footer: '', send_from: '' }, blocks: [],
      places: [...of('Contacted - Email', 6).map((l, i) => place(c.id, l.id, { step: 2 + (i % 2), due: addDays(day, (i % 3) - 1), sent: 1 + (i % 2), started_on: addDays(day, -4), last_sent_on: addDays(day, -2) })), ...of('New', 12).map((l) => place(c.id, l.id)),
        ...of('Follow-up Needed', 4).map((l, i) => place(care.id, l.id, { step: 1 + (i % 2), due: addDays(day, i * 4 - 3), sent: i % 2, started_on: i % 2 ? addDays(day, -30) : null, last_sent_on: i % 2 ? addDays(day, -30) : null })),
        ...of('Replied', 2).map((l) => place(c.id, l.id, { step: 2, state: 'stopped', reason: 'Replied', sent: 1, started_on: addDays(day, -4), last_sent_on: addDays(day, -4) }))],
    };
  };
  const save = (d: Data) => localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(d));
  /** Reads both, and stops the follow-ups the database would have stopped when the lead changed. */
  const open = () => {
    const t = src.load(), raw = localStorage.getItem(CAMPAIGNS_KEY), d: Data = raw ? JSON.parse(raw) : first(t.leads), byId = new Map(t.leads.map((l) => [l.id, l]));
    d.places = d.places.filter((p) => byId.has(p.lead_id));
    for (const p of d.places) { const l = byId.get(p.lead_id)!; if (p.state === 'active' && (l.do_not_contact || STOP_STATUSES.includes(l.status))) Object.assign(p, { state: 'stopped', due: null, reason: l.do_not_contact ? 'Do not contact' : l.status }); }
    save(d);
    return { ...t, d, byId };
  };
  const find = (d: Data, id: string) => { const c = d.campaigns.find((x) => x.id === id); if (!c) throw new Error('This campaign is no longer there.'); return c; };
  const nurtureOf = (d: Data) => d.campaigns.find((c) => c.nurture && c.state !== 'ended');
  const day_ = (at: string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const later = (days: (string | null)[]) => { const last = days.filter((x) => !!x).sort().pop(), due = last && addDays(last, NURTURE_DAYS); return due && due > today() ? due : null; };
  /** The rules of campaign_put(): who may join, and on nurture where they pick up again. */
  const put = ({ d, byId, events }: Pick<ReturnType<typeof open>, 'd' | 'byId' | 'events'>, c: Row, list: Lead[]): Added => {
    const out: Added = { added: 0 }, mail = c.steps.some((s) => s.channel === 'email'), key = (p: Place) => leadKey(byId.get(p.lead_id)!);
    const here = new Set(d.places.filter((p) => p.campaign_id === c.id && (!c.nurture || p.state === 'active' || (p.state === 'done' && p.step >= c.steps.length))).map(key)), busy = new Set(d.places.filter((p) => p.state === 'active').map(key));
    for (const l of list) {
      const k = leadKey(l), why = l.do_not_contact ? 'blocked' : here.has(k) ? 'here' : busy.has(k) ? 'busy' : STOP_STATUSES.includes(l.status) ? 'status' : mail && !l.email ? 'no_email' : 'added';
      out[why] = (out[why] ?? 0) + 1;
      if (why !== 'added') continue;
      const due = c.nurture ? later([...events.filter((e) => e.lead_id === l.id && !['note', 'status'].includes(e.activity)).map((e) => day_(e.created_at)), ...d.places.filter((p) => p.lead_id === l.id).map((p) => p.last_sent_on)]) : null;
      const was = d.places.find((p) => p.campaign_id === c.id && p.lead_id === l.id);
      if (was) Object.assign(was, { step: was.step + Number(was.state === 'done'), state: 'active', reason: null, due }); else d.places.push(place(c.id, l.id, { due }));
      here.add(k);
    }
    return out;
  };
  const STAGES: (string | null)[] = ['New', 'Contacted - LinkedIn', 'Contacted - Email', 'Replied', 'Qualified', 'Booked', 'Closed'];
  /** Who replied, booked and became a client, for the campaign that had contacted them last. */
  const results = (d: Data, events: LeadEvent[]) => {
    const out = new Map<string, Record<'replied' | 'booked' | 'clients', Set<string>>>();
    for (const e of events) {
      const won = STAGES.indexOf(e.to_status), at = day_(e.created_at);
      if (!['reply', 'meeting'].includes(e.activity) && won < 3) continue;
      const next = e.activity === 'status' ? events.filter((n) => n.lead_id === e.lead_id && n.activity === 'status' && n.created_at > e.created_at).sort((a, b) => a.created_at.localeCompare(b.created_at))[0] : undefined;
      if (next && day_(next.created_at) === at && STAGES.includes(next.to_status) && STAGES.indexOf(next.to_status) < won) continue; // a mistake, put back the same day
      const p = d.places.filter((x) => x.lead_id === e.lead_id && x.sent && x.last_sent_on! <= at).sort((a, b) => b.last_sent_on!.localeCompare(a.last_sent_on!))[0];
      if (!p) continue;
      const r = out.get(p.campaign_id) ?? { replied: new Set(), booked: new Set(), clients: new Set() }; out.set(p.campaign_id, r);
      r.replied.add(p.lead_id); if (e.activity === 'meeting' || e.to_status === 'Booked') r.booked.add(p.lead_id); if (e.to_status === 'Closed') r.clients.add(p.lead_id);
    }
    return out;
  };
  const mark = (key: string, on: boolean) => { const t = src.load(); for (const l of t.leads) if (leadKey(l) === key) l.do_not_contact = on; src.save(t, 'update', [], ''); };

  return {
    async campaigns() {
      const { d, events } = open(), won = results(d, events), order: CampaignState[] = ['running', 'paused', 'draft', 'ended'];
      return d.campaigns.map((c): Campaign => {
        const p = d.places.filter((x) => x.campaign_id === c.id), n = (f: (x: Place) => boolean) => p.filter(f).length;
        return { ...c, waiting: n((x) => x.state === 'active' && !x.due), going: n((x) => x.state === 'active' && !!x.due), done: n((x) => x.state === 'done'), stopped: n((x) => x.state === 'stopped'), sent: p.reduce((a, x) => a + x.sent, 0), sent_today: n((x) => x.last_sent_on === today()),
          contacted: n((x) => x.sent > 0), replied: won.get(c.id)?.replied.size ?? 0, booked: won.get(c.id)?.booked.size ?? 0, clients: won.get(c.id)?.clients.size ?? 0 };
      }).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.created_at.localeCompare(a.created_at));
    },
    async campaignToday() {
      const { d, byId } = open(), day = today();
      return d.campaigns.filter((c) => c.state === 'running').flatMap((c) => {
        const mine = d.places.filter((p) => p.campaign_id === c.id && p.state === 'active'), rank = (p: Place) => RANK[byId.get(p.lead_id)!.priority ?? 'Low'] + (byId.get(p.lead_id)!.priority ? 0 : 1);
        const room = Math.max(0, c.per_day - d.places.filter((p) => p.campaign_id === c.id && (c.nurture ? p.last_sent_on : p.started_on) === day).length);
        const due = mine.filter((p) => p.due && p.due <= day).sort((a, b) => a.due!.localeCompare(b.due!)), fresh = mine.filter((p) => !p.due).sort((a, b) => rank(a) - rank(b));
        return (c.nurture ? [...due, ...fresh].slice(0, room) : [...due, ...fresh.slice(0, room)]).map((p) => {
          const l = byId.get(p.lead_id)!, s = c.steps[p.step - 1];
          return { campaign_id: c.id, campaign: c.name, nurture: !!c.nurture, step: p.step, steps: c.steps.length, channel: s.channel, subject: s.subject, body: s.body, due: p.due, lead_id: l.id, name: l.name, company: l.company, email: l.email, phone: l.phone, links: l.links };
        });
      }).sort((a, b) => Number(a.nurture) - Number(b.nurture) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
    },
    async saveCampaign(id, input) {
      const t = open(), { d } = t, c = cleanCampaign({ ...input, nurture: id ? find(d, id).nurture : input.nurture });
      if (!id && c.nurture && nurtureOf(d)) throw new Error('There is already a nurture list. Add your emails to that one.');
      if (!id) { const row: Row = { ...c, id: uid(), state: 'draft', created_by: src.user(), created_at: now() }; d.campaigns.push(row); save(d); return row.id; }
      const was = find(d, id);
      if (was.state === 'ended') throw new Error('This campaign has ended, so it can’t be changed.');
      if (was.state !== 'draft' && was.nurture && c.steps.length < was.steps.length) throw new Error('Once nurture has started, its emails can be reworded or added, but not removed.');
      if (was.state !== 'draft' && !was.nurture && was.steps.map((s) => s.channel).join() !== c.steps.map((s) => s.channel).join()) throw new Error('Once a campaign has started, its steps can be reworded but not added, removed or swapped.');
      const more = was.nurture && c.steps.length > was.steps.length;
      Object.assign(was, c);
      if (more) put(t, was, d.places.filter((p) => p.campaign_id === id && p.state === 'done').map((p) => t.byId.get(p.lead_id)!));
      save(d); return id;
    },
    async setCampaignState(id, state) {
      const { d } = open(), c = find(d, id);
      if (c.state === 'ended') throw new Error('This campaign has ended, so it can’t be changed.');
      c.state = state;
      if (state === 'ended') for (const p of d.places) if (p.campaign_id === id && p.state === 'active') Object.assign(p, { state: 'stopped', due: null, reason: 'Campaign ended' });
      save(d);
    },
    async deleteCampaign(id) { const { d } = open(); d.campaigns = d.campaigns.filter((c) => c.id !== id); d.places = d.places.filter((p) => p.campaign_id !== id); save(d); },
    async campaignLeads(id, page) {
      const { d, byId } = open(), order = ['active', 'done', 'stopped'], all = d.places.filter((p) => p.campaign_id === id).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.due ?? '9999').localeCompare(b.due ?? '9999'));
      const pages = Math.max(1, Math.ceil(all.length / LEADS_PER_PAGE)), at = Math.min(page, pages);
      return { rows: all.slice((at - 1) * LEADS_PER_PAGE, at * LEADS_PER_PAGE).map((p) => ({ ...p, name: byId.get(p.lead_id)!.name, company: byId.get(p.lead_id)!.company })), total: all.length, page: at, pages };
    },
    async addToCampaign(id, which) {
      const t = open(), { d, leads, byId } = t, c = find(d, id);
      if (c.state === 'ended') throw new Error('This campaign has ended. Pick another one.');
      const out = put(t, c, Array.isArray(which) ? which.map((x) => byId.get(x)).filter((l) => !!l) : leads.filter(src.match(which)).sort(compareLeads(which.sort)));
      save(d); return out;
    },
    async takeOutOfCampaign(id, lead) {
      const { d } = open(), p = d.places.find((x) => x.campaign_id === id && x.lead_id === lead && x.state === 'active');
      if (!p) throw new Error('The follow-ups for this lead have already stopped.');
      if (p.sent) Object.assign(p, { state: 'stopped', due: null, reason: 'Taken out' }); else d.places = d.places.filter((x) => x !== p);
      save(d);
    },
    async campaignStep(i, sent) {
      const { d, byId, leads, events } = open(), c = d.campaigns.find((x) => x.id === i.campaign_id), p = d.places.find((x) => x.campaign_id === i.campaign_id && x.lead_id === i.lead_id), day = today();
      if (c?.state !== 'running') throw new Error('This campaign isn’t running any more.');
      if (p?.state !== 'active' || p.step !== i.step) throw new Error('This one was already done, or its follow-ups have stopped. Nothing was changed.');
      const l = byId.get(i.lead_id)!, s = c.steps[i.step - 1], after = c.steps[i.step], was = p.due, care = nurtureOf(d);
      let next = after ? addDays(day, after.day - s.day) : null;
      Object.assign(p, { step: Math.min(i.step + 1, c.steps.length), due: next, state: next ? 'active' : 'done', sent: p.sent + Number(sent) }, sent && { started_on: p.started_on ?? day, last_sent_on: day });
      if (sent) events.push({ id: uid(), lead_id: l.id, activity: s.channel, body: `${c.name}, ${c.nurture ? 'email' : 'step'} ${i.step} of ${c.steps.length}${s.subject ? `: ${s.subject}` : ''}`, from_status: null, to_status: null, user_id: src.user(), created_at: now() });
      if (!next && care && care !== c && p.sent) { put({ d, byId, events }, care, [l]); next = d.places.find((x) => x.campaign_id === care.id && x.lead_id === l.id && x.state === 'active')?.due ?? null; }
      save(d);
      src.change(events, l, {
        ...(sent && !(c.nurture && l.status !== 'New') && s.channel !== 'call' && { status: s.channel === 'email' ? 'Contacted - Email' : 'Contacted - LinkedIn' }), ...(sent && { first_contact: l.first_contact ?? day }),
        next_follow_up: l.next_follow_up && l.next_follow_up > day && l.next_follow_up !== was ? l.next_follow_up : next,
      });
      src.save({ leads, events }, 'update', [], '');
    },
    async notNow(lead) {
      const t = open(), { d, byId, leads, events } = t, l = byId.get(lead), care = nurtureOf(d), due = addDays(today(), NURTURE_DAYS);
      if (!l) throw new Error('This lead is no longer there.');
      if (l.do_not_contact) throw new Error('This person is marked do not contact.');
      events.push({ id: uid(), lead_id: lead, activity: 'reply', body: 'Said “not now”', from_status: null, to_status: null, user_id: src.user(), created_at: now() });
      for (const p of d.places) if (p.lead_id === lead && p.state === 'active') Object.assign(p, p.campaign_id === care?.id ? { due } : { state: 'stopped', due: null, reason: 'Not now' });
      src.change(events, l, { status: 'Follow-up Needed', next_follow_up: due });
      if (care) put(t, care, [l]);
      save(d); src.save({ leads, events }, 'update', [], '');
      return d.places.some((p) => p.lead_id === lead && p.campaign_id === care?.id && p.state === 'active');
    },
    async nurtureReady() {
      const { d, leads } = open(), kind = (p: Place) => find(d, p.campaign_id);
      return leads.filter((l) => { const p = d.places.filter((x) => x.lead_id === l.id); return l.email && !l.do_not_contact && !STOP_STATUSES.includes(l.status) && p.some((x) => x.state === 'done' && x.sent && !kind(x).nurture) && !p.some((x) => x.state === 'active' || (kind(x).nurture && kind(x).state !== 'ended')); }).map((l) => l.id);
    },
    async leadCampaigns(lead) { const { d } = open(); return d.places.filter((p) => p.lead_id === lead).map((p) => { const c = find(d, p.campaign_id); return { ...p, campaign: c.name, steps: c.steps.length }; }); },
    async messageTemplates() { return open().d.templates; },
    async saveMessage(id, input) { const t = cleanTemplate(input), { d } = open(), was = d.templates.find((x) => x.id === id); if (was) Object.assign(was, t); else d.templates.push({ ...t, id: uid() }); save(d); },
    async deleteMessage(id) { const { d } = open(); d.templates = d.templates.filter((t) => t.id !== id); save(d); },
    async campaignSettings() { return open().d.settings; },
    async saveCampaignSettings(s) { const { d } = open(); d.settings = cleanSettings(s); save(d); },
    async blocks() { return open().d.blocks; },
    async block(b) { const { d } = open(), key = b.key.trim().toLowerCase(); if (!d.blocks.some((x) => x.key === key)) d.blocks.unshift({ ...b, key, created_by: src.user(), created_at: now() }); save(d); mark(key, true); },
    async unblock(key) { const { d } = open(); d.blocks = d.blocks.filter((b) => b.key !== key); save(d); mark(key, false); },
  };
}
