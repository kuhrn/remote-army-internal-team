// Tests the Leads rules (src/lib/leads.ts): filters, statuses, and reading and writing CSV files. All names are made up.
// Run: node tests/leads.test.ts
import assert from 'node:assert/strict';
import { checkKey, readPage, TRACKER, type Call } from '../supabase/functions/leads/notion.ts';
import { STATUS_HELP, kpiHelp, targetText } from '../src/lib/leadGuide.ts';
import { ANY_LEAD, LEAD_STATUSES, cleanLead, compareLeads, leadKey, leadsCsv, matchesLead, nextFollowUp, nextStatus, readDay, readLeadRows, readLeadsCsv, splitRows, textParts, type Lead, type LeadQuery } from '../src/lib/leads.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const err = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };
const lead = (x: Partial<Lead> = {}): Lead => ({ id: '1', name: 'Ana Cole', company: 'Cole Realty', email: 'ana@cole.example', phone: null, links: null, country: null, niche: 'Real Estate', source: 'LinkedIn', priority: null,
  status: 'New', notes: null, first_contact: null, next_follow_up: null, owner: null, created_by: null, created_at: '2026-12-01T04:00:00.000Z', updated_at: '2026-12-01T04:00:00.000Z', ...x });

console.log('Filters');
const m = (l: Partial<Lead>, q: Partial<LeadQuery>) => matchesLead(lead(l), { ...ANY_LEAD, ...q }, '2026-12-28', '2027-01-04');
ok(m({}, {}) && m({}, { search: 'COLE' }) && m({ notes: 'Met at the expo' }, { search: 'expo' }) && !m({}, { search: 'zzz' }), 'search looks in every text field, in any letter case');
ok(m({}, { owner: 'none' }) && !m({ owner: 'u' }, { owner: 'none' }) && m({ owner: 'u' }, { owner: 'u' }), 'assigned to someone, or nobody');
ok(m({ email: null }, { missing: '1' }) && !m({ email: null, links: 'https://x.example' }, { missing: '1' }), 'no contact info means no email, phone and link');
ok(m({ next_follow_up: '2026-12-27' }, { due: 'overdue' }) && !m({ next_follow_up: '2026-12-28' }, { due: 'overdue' }) && m({ next_follow_up: '2026-12-28' }, { due: 'today' })
  && m({ next_follow_up: '2027-01-04' }, { due: 'week' }) && !m({ next_follow_up: '2027-01-05' }, { due: 'week' }) && !m({}, { due: 'overdue' }), 'follow-ups: overdue, today and the next 7 days, across the new year');
ok(!m({ next_follow_up: '2026-12-01', status: 'Not Interested' }, { due: 'overdue' }), 'a finished lead is never overdue');
ok([lead({ id: 'a' }), lead({ id: 'b', next_follow_up: '2026-12-30' }), lead({ id: 'c', next_follow_up: '2026-12-02' })].sort(compareLeads('follow-up')).map((l) => l.id).join('') === 'cba', 'by follow-up date, leads without one come last');

console.log('Statuses and fields');
ok(LEAD_STATUSES.length === 9 && nextStatus('New', 'email') === 'Contacted - Email' && nextStatus('Contacted - Email', 'reply') === 'Replied' && nextStatus('New', 'note') === 'New', 'logging an email or reply suggests the next status');
ok(nextStatus('Replied', 'email') === 'Replied' && nextStatus('Qualified', 'reply') === 'Qualified' && nextStatus('Booked', 'email') === 'Booked', 'but never moves a lead backwards');
const after = (due: string | null, a: 'email' | 'note' = 'email', status: Lead['status'] = 'Contacted - Email') => nextFollowUp(due, a, status, '2026-12-28', '2027-01-04');
ok(after('2026-12-20') === '2027-01-04' && after('2026-12-28') === '2027-01-04', 'logging an email on a late or due lead suggests a week from today, so it doesn’t stay late');
ok(after('2026-12-30') === '2026-12-30' && after(null) === null && after('2026-12-20', 'note') === '2026-12-20' && after('2026-12-20', 'email', 'Booked') === '2026-12-20', 'a later date, no date, a note and a finished lead are left as they are');
const c = cleanLead({ name: ' Ana ', email: ' ANA@Cole.example ', phone: '  ' });
ok(c.name === 'Ana' && c.email === 'ana@cole.example' && c.phone === null && !('notes' in c), 'fields are tidied, and only the ones given');
ok(/name/.test(err(() => cleanLead({ name: ' ' }))) && /status/.test(err(() => cleanLead({ status: 'Won' as never }))) && /too long/.test(err(() => cleanLead({ notes: 'x'.repeat(10001) }))), 'mistakes are explained');
ok(leadKey(lead()) === 'ana@cole.example' && leadKey(lead({ email: null })) === 'ana cole|cole realty', 'the same lead: same email, or same name and company');
ok(textParts('see https://a.example/x and javascript:alert(1)').filter((_, i) => i % 2).join() === 'https://a.example/x', 'only web links become clickable');

console.log('CSV');
ok(JSON.stringify(splitRows('a,"b, ""c""\nd"\r\n\r\n1,2')) === JSON.stringify([['a', 'b, "c"\nd'], ['1', '2']]), 'quotes, commas and line breaks inside a value');
ok(['December 24, 2026', 'Dec 24, 2026 4:57 PM', '2026-12-24', '2026/12/24', '12/24/2026', 'December 24, 2026 → December 28, 2026'].every((s) => readDay(s) === '2026-12-24') && readDay('2026-02-31') === null && readDay('soon') === null, 'dates as Notion writes them; impossible ones are refused');
const file = readLeadsCsv(`\uFEFFLead Name,Company,Email,Status,Priority,Niche,Next Follow-up,Created time,Assigned To,Notes
<b>Ben Ray</b>,[Ray Law](https://ray.example),BEN@ray.example,contacted - email,High,Legal,"January 5, 2027","December 1, 2026 12:05 AM",Someone,"Line one
Line two"
,Only Company,,New,,,,,,
Cy Fox,,,Won,Urgent,,someday,,,
,,,New,,,,,,
Ben Ray,Ray Law,ben@ray.example,New,,,,,,`);
const [ben, firm, cy] = file.rows;
ok(ben.name === 'Ben Ray' && ben.company === 'Ray Law' && ben.links === 'https://ray.example' && ben.email === 'ben@ray.example' && ben.status === 'Contacted - Email' && ben.next_follow_up === '2027-01-05' && ben.notes === 'Line one\nLine two', 'a Notion export is read, without its bold marks and link code; the link itself is kept');
ok(ben.created_at === '2026-11-30T16:05:00.000Z', 'the day it was first added is kept, in Manila time');
ok(firm.name === 'Only Company' && cy.status === 'New' && cy.priority === null && cy.next_follow_up === null, 'a missing name uses the company; values that can’t be used are left out');
ok(file.rows.length === 4 && file.problems.length === 4 && file.problems.some((p) => /Row 5: no name/.test(p)) && file.repeated === 1 && file.ignored.join() === 'Assigned To', 'and every one of those is reported, with repeated rows and unused columns');
ok(/Lead Name/.test(err(() => readLeadsCsv('a,b\n1,2'))) && /Lead Name/.test(err(() => readLeadsCsv(''))), 'the wrong file is refused with a clear message');
const tricky = lead({ name: '=SUM(A1)', company: 'A, "B"', phone: '+63 900 000 0000', notes: '- first\n- second', priority: 'Low', next_follow_up: '2027-01-05' });
const csv = leadsCsv([tricky], () => 'Mark'), again = readLeadsCsv(csv);
ok(csv.includes("'=SUM(A1)") && csv.includes(',+63 900 000 0000,') && csv.includes("\"'- first"), 'exported text can’t run as a spreadsheet formula; phone numbers stay readable');
ok((['name', 'company', 'email', 'phone', 'notes', 'priority', 'status', 'niche', 'source', 'next_follow_up', 'created_at'] as const).every((k) => again.rows[0][k] === tricky[k]) && !again.problems.length, 'an exported file goes back in unchanged');

const odd = readLeadsCsv('Lead Name,Company,Email,Notes\nAna,A,N/A,Met in May\nBen,B,N/A,\nCy,C,"a@x.example, b@x.example",\nDi,D,di.o\'neil+x@mail.x.example,\n,,-,\n,,two@x.example / b,');
ok(odd.rows.map((r) => leadKey(r)).join() === "ana|a,ben|b,cy|c,di.o'neil+x@mail.x.example,two@x.example / b|" && odd.repeated === 0, 'leads with “N/A” for an email aren’t taken for the same person');
ok(odd.rows[0].notes === 'Email: N/A\nMet in May' && odd.rows[2].notes === 'Email: a@x.example, b@x.example' && odd.problems.filter((p) => /isn’t one email address/.test(p)).length === 4 && odd.problems.some((p) => /Row 6: no name/.test(p)), 'what was there is kept in the notes, and reported');

console.log('Notion key');
const rich = (s: string, href: string | null = null) => ({ type: 'rich_text', rich_text: [{ plain_text: s, href }] });
const row = (name: string, more: object = {}) => ({ object: 'page', id: name, created_time: '2026-11-30T16:05:00.000Z', properties: { 'Lead Name': { type: 'title', title: [{ plain_text: name }] }, ...more } });
const list = (n: string, title: string) => ({ object: 'data_source', id: n.repeat(32), title: [{ plain_text: title }], properties: { 'Lead Name': {} } });
const asked: [string, any][] = [];
const notion = (lists: object[], status = 200): Call => async (path, body: any) => {
  asked.push([path, body]);
  if (status !== 200) return { status, data: { message: 'from Notion' } };
  if (path === '/search') return { status, data: { results: [...lists, { object: 'data_source', id: 'x', title: [{ plain_text: TRACKER }], properties: { Name: {} } }] } };
  if (body.start_cursor) return { status, data: { results: [row('Cy Fox')], has_more: false, next_cursor: null } };
  return { status, data: { has_more: true, next_cursor: 'c'.repeat(32), results: [{ ...row('Old'), in_trash: true }, row('Ben Ray', {
    Company: rich('Ray Law', 'https://ray.example/'), Email: { type: 'email', email: 'BEN@ray.example' }, Phone: { type: 'phone_number', phone_number: '+1 555 0100' }, Status: { type: 'status', status: { name: 'Contacted - Email' } }, Niche: { type: 'select', select: { name: 'Legal' } },
    'Next Follow-up': { type: 'date', date: { start: '2027-01-05' } }, Links: rich('LinkedIn', 'https://in.example/ben'), Notes: rich('Met https://x.example', 'https://x.example'), 'Assigned To': { type: 'people', people: [{ name: 'Someone' }] }, Priority: { type: 'select', select: null } })] } };
};
const why = async (f: () => Promise<unknown> | unknown) => { try { await f(); return ''; } catch (e) { return (e as Error).message; } };
const p1 = await readPage(notion([list('b', 'Old list'), list('a', TRACKER)]), {}), p2 = await readPage(notion([]), { source: p1.source, cursor: p1.next });
ok(p1.source === 'a'.repeat(32) && p1.rows.length === 1 && p2.rows.length === 1 && p2.next === null && asked.map((a) => a[0].split('/')[1]).join() === 'search,data_sources,data_sources', 'the tracker is found by name, then read page by page, without deleted leads');
const got = readLeadRows([p1.columns, ...p1.rows, ...p2.rows]), n = got.rows[0];
ok(n.name === 'Ben Ray' && n.company === 'Ray Law' && n.email === 'ben@ray.example' && n.phone === '+1 555 0100' && n.status === 'Contacted - Email' && n.niche === 'Legal' && n.next_follow_up === '2027-01-05' && n.created_at === '2026-11-30T16:05:00.000Z', 'every kind of Notion field is read');
ok(n.links === 'LinkedIn https://in.example/ben\nhttps://ray.example/' && n.notes === 'Met https://x.example' && !got.problems.length && got.ignored.join() === 'Assigned To', 'linked words keep their address, and what isn’t imported is said');
ok(/Connections/.test(await why(() => readPage(notion([]), {}))) && /2 lead lists/.test(await why(() => readPage(notion([list('b', 'One'), list('c', 'Two')]), {}))), 'a tracker that isn’t shared, or more than one, is explained');
ok(/didn’t accept/.test(await why(() => readPage(notion([], 401), {}))) && /busy/.test(await why(() => readPage(notion([], 429), {}))) && /Connections/.test(await why(() => readPage(notion([], 404), { source: p1.source }))), 'so are a wrong key and a busy Notion');
ok(checkKey(` ntn_${'a1'.repeat(20)} `).startsWith('ntn_') && !(await why(() => checkKey('hunter2'))).includes('hunter2') && !!(await why(() => checkKey('ntn_abc\r\nX: y'))), 'something that can’t be a key never leaves the server, and isn’t repeated');

console.log('Guide');
const KPI_NAMES = ['New leads added', 'Leads moved to next stage', 'Lead tracker complete', 'Emails sent', 'Reply rate', 'Positive replies', 'Calls booked', 'Follow-ups sent on schedule', 'Leads qualified', 'Conversions', 'Warm replies handled within 24h'];
ok(new Set(KPI_NAMES.map((n) => kpiHelp(n)?.counts)).size === KPI_NAMES.length && KPI_NAMES.every((n) => kpiHelp(n)), 'each Lead Generation KPI has its own explanation');
ok(kpiHelp('New people contacted') === kpiHelp('Leads moved to next stage') && !kpiHelp('Content published'), 'a renamed KPI keeps its explanation, and another department’s KPI has none');
ok(LEAD_STATUSES.every((s) => STATUS_HELP[s].every(Boolean)), 'every status says what it means and what’s next');
ok(targetText(20, 'leads', 'weekly') === '20 leads a week' && targetText(80, '%', 'weekly') === '80% a week' && targetText(1, 'calls', 'monthly') === '1 call a month' && targetText(2.5, '', 'daily') === '2.5 a day', 'a target reads as a sentence');

console.log(`\nAll ${passed} checks passed.`);
