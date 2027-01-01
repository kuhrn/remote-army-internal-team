// Lead Generation → Leads: the lists, filters and CSV rules. Pages: src/components/leads. Database: 0011_leads.sql.
// The statuses, sources, niches and column names are those of the Notion "Lead Generation Tracker".

export const LEAD_STATUSES = ['New', 'Contacted - LinkedIn', 'Contacted - Email', 'Follow-up Needed', 'Replied', 'Qualified', 'Booked', 'Closed', 'Not Interested'] as const;
export type LeadStatus = typeof LEAD_STATUSES[number];
/** Finished leads (Notion's "Complete" group): their follow-up dates no longer count. */
export const LEAD_DONE: readonly LeadStatus[] = ['Booked', 'Closed', 'Not Interested'];
export const LEAD_PRIORITIES = ['High', 'Medium', 'Low'] as const;
export type LeadPriority = typeof LEAD_PRIORITIES[number];
export const LEAD_SOURCES = ['LinkedIn', 'Search', 'Website', 'Referral', 'Social Media', 'Email Campaign', 'Cold Outreach', 'Event', 'Advertisement', 'Other'];
export const LEAD_NICHES = ['Marketing Agency', 'Accounting / Bookkeeping Firms', 'Real Estate', 'Healthcare', 'Legal', 'Home Health Care Services', 'SaaS / Software', 'Coaches / Consultants', 'Restaurants / Hospitality', 'Other'];

/** What people can log on a lead, and the status it usually leads to. */
export const LEAD_ACTIVITIES = {
  email: { label: 'Email sent', status: 'Contacted - Email' }, linkedin: { label: 'LinkedIn message', status: 'Contacted - LinkedIn' },
  call: { label: 'Call', status: null }, meeting: { label: 'Meeting', status: null }, reply: { label: 'They replied', status: 'Replied' }, note: { label: 'Note', status: null },
} as const satisfies Record<string, { label: string; status: LeadStatus | null }>;
export type LeadActivity = keyof typeof LEAD_ACTIVITIES;

export interface LeadFields {
  name: string; company: string | null; email: string | null; phone: string | null; links: string | null; country: string | null;
  niche: string | null; source: string | null; priority: LeadPriority | null; status: LeadStatus; notes: string | null;
  first_contact: string | null; next_follow_up: string | null; owner: string | null;
}
/** do_not_contact: kept by the database from the do-not-contact list (0013_campaigns.sql). */
export interface Lead extends LeadFields { id: string; do_not_contact?: boolean; created_by: string | null; created_at: string; updated_at: string }
export interface LeadEvent { id: string; lead_id: string; activity: LeadActivity | 'status'; body: string | null; from_status: string | null; to_status: string | null; user_id: string | null; created_at: string }
/** `seen`: what the page showed. If the lead has changed since, nothing is saved. */
export interface LeadLog { activity: LeadActivity; body: string; status: LeadStatus; next_follow_up: string | null; seen: Pick<LeadFields, 'status' | 'next_follow_up'> }
export const LEAD_CHANGED = 'This lead has changed since you opened it. Check the new status and follow-up, then save again.';
export interface LeadCounts { statuses: Partial<Record<LeadStatus, number>>; missing: number; overdue: number; today: number; week: number; owners: string[] }
export interface LeadList { rows: Lead[]; total: number; page: number; pages: number }
/** An imported lead keeps the day it was first added. */
export type LeadImport = LeadFields & { created_at?: string };

export type LeadDue = '' | 'overdue' | 'today' | 'week';
export type LeadSort = '' | 'oldest' | 'name' | 'follow-up';
/** Empty means "any". owner 'none' = nobody assigned; missing '1' = no email, phone or link. */
export interface LeadQuery { search: string; status: string; niche: string; source: string; priority: string; owner: string; due: LeadDue; missing: string; sort: LeadSort }
export const ANY_LEAD: LeadQuery = { search: '', status: '', niche: '', source: '', priority: '', owner: '', due: '', missing: '', sort: '' };
export const LEADS_PER_PAGE = 50;

/** Statuses someone already in contact shouldn't fall back from when an email is logged. */
export const nextStatus = (now: LeadStatus, a: LeadActivity): LeadStatus => {
  const to = LEAD_ACTIVITIES[a].status;
  if (!to || LEAD_DONE.includes(now)) return now;
  return LEAD_STATUSES.indexOf(to) > LEAD_STATUSES.indexOf('Follow-up Needed') ? (now === 'Qualified' ? now : to) : (now === 'Replied' || now === 'Qualified' ? now : to);
};

/** The follow-up date to suggest after logging something: one that's due or late moves a week on. A note isn't contact, and a finished lead has nothing due. */
export const nextFollowUp = (due: string | null, a: LeadActivity, status: LeadStatus, day: string, inAWeek: string) => (due && due <= day && a !== 'note' && !LEAD_DONE.includes(status) ? inAWeek : due);

export const contactMissing = (l: Pick<Lead, 'email' | 'phone' | 'links'>) => !l.email && !l.phone && !l.links;
/** The same rule as lead_keys_taken() in the database: same email, or without one the same name and company. */
export const leadKey = (l: Pick<LeadFields, 'email' | 'name' | 'company'>) => l.email || `${l.name.toLowerCase()}|${(l.company ?? '').toLowerCase()}`;
/** Splits text at its web links: every second part is a link. Only http(s) counts. */
export const textParts = (text: string) => text.split(/(https?:\/\/[^\s<>()[\]"',]+)/i);

const LIMITS = { name: 200, company: 300, email: 320, phone: 100, links: 2000, country: 100, niche: 100, source: 100, notes: 10000 } as const;
const LABEL: Record<keyof typeof LIMITS, string> = { name: 'name', company: 'company', email: 'email', phone: 'phone', links: 'links', country: 'country', niche: 'niche', source: 'source', notes: 'notes' };
/** Tidies the fields given (empty becomes null) or says in plain words what's wrong. */
export function cleanLead<T extends Partial<LeadImport>>(input: T): T {
  const out: Record<string, unknown> = { ...input };
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    if (!(k in input)) continue;
    const v = String(input[k] ?? '').trim();
    if (v.length > LIMITS[k]) throw new Error(`The ${LABEL[k]} is too long (${LIMITS[k].toLocaleString('en-US')} characters at most).`);
    out[k] = v || null;
  }
  if ('name' in input && !out.name) throw new Error('Enter a name.');
  if (out.email) out.email = String(out.email).toLowerCase();
  if ('status' in input && !LEAD_STATUSES.includes(input.status!)) throw new Error('Pick a status from the list.');
  if (input.priority && !LEAD_PRIORITIES.includes(input.priority)) throw new Error('Pick a priority from the list.');
  for (const k of ['first_contact', 'next_follow_up', 'owner'] as const) if (k in input) out[k] = input[k] || null;
  return out as T;
}

// --- the page's filters: matchesLead for demo mode, leadFilter for the database. deploy/local/e2e.test.mjs checks they agree.
export function matchesLead(l: Lead, q: LeadQuery, day: string, inAWeek: string): boolean {
  const text = [l.name, l.company, l.email, l.phone, l.links, l.country, l.notes].map((x) => x ?? '').join(' ').toLowerCase();
  const due = l.next_follow_up;
  return text.includes(q.search.toLowerCase()) && (!q.status || l.status === q.status) && (!q.niche || l.niche === q.niche) && (!q.source || l.source === q.source)
    && (!q.priority || l.priority === q.priority) && (!q.owner || (q.owner === 'none' ? !l.owner : l.owner === q.owner)) && (!q.missing || contactMissing(l))
    && (!q.due || (!!due && !LEAD_DONE.includes(l.status) && (q.due === 'overdue' ? due < day : q.due === 'today' ? due === day : due > day && due <= inAWeek)));
}
export const compareLeads = (sort: LeadSort) => (a: Lead, b: Lead) =>
  sort === 'name' ? a.name.localeCompare(b.name) : sort === 'oldest' ? a.created_at.localeCompare(b.created_at)
    : sort === 'follow-up' ? (a.next_follow_up ?? '9999').localeCompare(b.next_follow_up ?? '9999') : b.created_at.localeCompare(a.created_at);

/** The page's filters as a database query. */
export function leadFilter(r: any, q: LeadQuery, day: string, inAWeek: string) {
  if (q.search) r = r.ilike('search', `%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
  for (const k of ['status', 'niche', 'source', 'priority'] as const) if (q[k]) r = r.eq(k, q[k]);
  if (q.owner) r = q.owner === 'none' ? r.is('owner', null) : r.eq('owner', q.owner);
  if (q.missing) r = r.is('email', null).is('phone', null).is('links', null);
  if (q.due) {
    r = r.not('status', 'in', `(${LEAD_DONE.map((s) => `"${s}"`).join()})`);
    r = q.due === 'overdue' ? r.lt('next_follow_up', day) : q.due === 'today' ? r.eq('next_follow_up', day) : r.gt('next_follow_up', day).lte('next_follow_up', inAWeek);
  }
  return r;
}
/** The leads a change is for: the ones picked, or every one that matches. (The database refuses a change without a filter.) */
export const leadTarget = (r: any, which: string[] | LeadQuery, day: string, inAWeek: string) =>
  Array.isArray(which) ? r.in('id', which) : leadFilter(r.not('id', 'is', null), which, day, inAWeek);
export const leadSort = (r: any, q: LeadQuery) => (q.sort === 'name' ? r.order('name') : q.sort === 'oldest' ? r.order('created_at') : q.sort === 'follow-up' ? r.order('next_follow_up', { nullsFirst: false }) : r.order('created_at', { ascending: false })).order('id');

// --- CSV ---------------------------------------------------------------------------------------------------------------
/** Column names in Notion's own CSV export. The dashboard's export uses the same, so a file can go back in. */
const COLUMNS: [string, keyof LeadImport][] = [
  ['Lead Name', 'name'], ['Company', 'company'], ['Email', 'email'], ['Phone', 'phone'], ['Status', 'status'], ['Priority', 'priority'], ['Niche', 'niche'], ['Lead Source', 'source'],
  ['Country', 'country'], ['Links', 'links'], ['First Contact Date', 'first_contact'], ['Next Follow-up', 'next_follow_up'], ['Notes', 'notes'], ['Created time', 'created_at'],
];
const ALSO: Record<string, keyof LeadImport> = { name: 'name', 'contact email': 'email', 'phone number': 'phone', source: 'source' };

/** Comma-separated rows; quotes may hold commas, quotes ("") and line breaks. */
export function splitRows(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell); if (row.some((c) => c.trim())) out.push(row); row = []; cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; endRow(); }
    else cell += c;
  }
  endRow();
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const two = (n: number | string) => String(n).padStart(2, '0');
/** "December 24, 2026", "2026-12-24", "2026/12/24" or "12/24/2026" → 2026-12-24. Of a range, the first day. Null when it isn't a date. */
export function readDay(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t), d: [string, number, number] | null = m ? [m[1], +m[2], +m[3]] : null;
  if (!d && (m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t))) d = [m[3], +m[1], +m[2]];
  if (!d && (m = /^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/i.exec(t))) d = [m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]];
  if (!d) return null;
  const day = `${d[0]}-${two(d[1])}-${two(d[2])}`, real = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(+real) && real.toISOString().startsWith(day) ? day : null;
}
/** A day with an optional time ("… 4:57 PM"), as Manila time. */
function readMoment(s: string): string | null {
  const day = readDay(s); if (!day) return null;
  if (/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(s.trim())) return new Date(s.trim()).toISOString();
  const m = /(\d{1,2}):(\d{2})\s*([ap]m)?/i.exec(s);
  const h = m ? (m[3] ? (+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0) : +m[1]) : 12;
  const t = new Date(`${day}T${two(h)}:${m?.[2] ?? '00'}:00+08:00`);
  return Number.isNaN(+t) ? null : t.toISOString();
}
/** One email address, by the rule browsers use, so the Edit form accepts it too. */
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;
/** Notion marks some names in bold and turns company names into links; keep the words (the addresses go to Links). */
const plain = (s: string) => s.replace(/<\/?b>|\*\*/g, '').replace(/\[([^\]]*)\]\(https?:\/\/[^)]*\)/g, '$1');

export interface LeadFile { rows: LeadImport[]; problems: string[]; ignored: string[]; repeated: number }
/** Reads a Notion (or dashboard) CSV. */
export const readLeadsCsv = (text: string): LeadFile => readLeadRows(splitRows(text.replace(/^\uFEFF/, '')));
/** Reads rows of text, column names first. A value that can't be used never drops the lead silently: it's in `problems`. */
export function readLeadRows([head, ...body]: string[][]): LeadFile {
  const names = (head ?? []).map((h) => h.trim());
  const fields = names.map((h) => COLUMNS.find(([c]) => c.toLowerCase() === h.toLowerCase())?.[1] ?? ALSO[h.toLowerCase()]);
  if (!fields.includes('name')) throw new Error('No “Lead Name” column found. Use the CSV exported from the Notion lead tracker, or from this page.');
  const rows: LeadImport[] = [], problems: string[] = [], keys = new Set<string>(); let repeated = 0;
  body.forEach((cells, i) => {
    const v: Record<string, string> = {};
    fields.forEach((f, c) => { const x = (cells[c] ?? '').trim().replace(/^'(?=[=+\-@])/, ''); if (f && x) v[f] ??= x; });
    const name = plain(v.name ?? '').trim() || plain(v.company ?? '').trim() || (v.email?.includes('@') ? v.email : '');
    const inside = [...`${v.name ?? ''} ${v.company ?? ''}`.matchAll(/\]\((https?:\/\/[^)]*)\)/g)].map((m) => m[1]).filter((u) => !v.links?.includes(u));
    if (inside.length) v.links = [v.links, ...inside].filter(Boolean).join('\n');
    const at = `Row ${i + 2}${name ? ` (${name.slice(0, 40)})` : ''}`;
    if (!name) { problems.push(`${at}: no name, company or email, so it’s left out.`); return; }
    // "N/A" or two addresses would count as the same person for every lead that has it, so it goes to the notes instead.
    if (v.email && !EMAIL.test(v.email)) {
      problems.push(`${at}: “${v.email}” isn’t one email address, so it’s in the notes.`);
      v.notes = [`Email: ${v.email}`, v.notes].filter(Boolean).join('\n'); delete v.email;
    }
    const pick = <T extends string>(f: string, list: readonly T[], none: T | null) => {
      const hit = list.find((x) => x.toLowerCase() === (v[f] ?? '').toLowerCase());
      if (v[f] && !hit) problems.push(`${at}: ${f} “${v[f]}” isn’t in the list, so it’s ${none ?? 'left empty'}.`);
      return hit ?? none;
    };
    const day = (f: string, label: string) => { const d = v[f] ? readDay(v[f]) : null; if (v[f] && !d) problems.push(`${at}: the ${label} “${v[f]}” isn’t a date, so it’s left empty.`); return d; };
    try {
      const l = cleanLead<LeadImport>({
        name, company: plain(v.company ?? ''), email: v.email ?? null, phone: v.phone ?? null, links: v.links ?? null, country: v.country ?? null, niche: v.niche ?? null, source: v.source ?? null, notes: v.notes ?? null,
        status: pick('status', LEAD_STATUSES, 'New')!, priority: pick('priority', LEAD_PRIORITIES, null),
        first_contact: day('first_contact', 'first contact date'), next_follow_up: day('next_follow_up', 'follow-up date'), owner: null,
      });
      const added = v.created_at ? readMoment(v.created_at) : null; if (added) l.created_at = added;
      if (keys.has(leadKey(l))) repeated++;
      keys.add(leadKey(l)); rows.push(l);
    } catch (e) { problems.push(`${at}: ${(e as Error).message} It’s left out.`); }
  });
  return { rows, problems, repeated, ignored: names.filter((h, i) => h && !fields[i]) };
}

/** Text a spreadsheet would run as a formula gets a leading '. Phone numbers (+63 …) stay as they are. */
const cell = (v: string) => { const s = /^[=@]|^[+-](?![\d\s().-]+$)/.test(v) ? `'${v}` : v; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function leadsCsv(leads: Lead[], person: (id: string | null) => string): string {
  const rows = leads.map((l) => [...COLUMNS.map(([, f]) => l[f as keyof Lead] ?? ''), person(l.owner)]);
  return `\uFEFF${[[...COLUMNS.map(([c]) => c), 'Assigned To'], ...rows].map((r) => r.map((x) => cell(String(x))).join(',')).join('\r\n')}\r\n`;
}
