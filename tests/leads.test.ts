// Tests the Leads rules (src/lib/leads.ts): filters, statuses, and reading and writing CSV files. All names are made up.
// Run: node tests/leads.test.ts
import assert from 'node:assert/strict';
import { ANY_LEAD, LEAD_STATUSES, cleanLead, compareLeads, leadKey, leadsCsv, matchesLead, nextStatus, readDay, readLeadsCsv, splitRows, textParts, type Lead, type LeadQuery } from '../src/lib/leads.ts';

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

console.log(`\nAll ${passed} checks passed.`);
