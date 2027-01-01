// Tests the Campaigns rules (src/lib/campaigns.ts): filling in messages, the Gmail link and what may be saved. All names are made up.
// Run: node tests/campaigns.test.ts
import assert from 'node:assert/strict';
import { addedText, badBlank, cleanCampaign, cleanSettings, cleanTemplate, fill, firstNameOf, gmailLink, isEmail, message, profileLink, type Step } from '../src/lib/campaigns.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const err = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };
const ana = { name: 'Dr. Ana Cole, MBA', company: 'Cole & Sons' };

console.log('Messages');
ok(firstNameOf(ana.name) === 'Ana' && firstNameOf('Ana') === 'Ana' && firstNameOf('Dr.') === 'Dr.' && firstNameOf('  Mary Jane  Watson') === 'Mary', 'the first name is found, without titles or letters after the name');
ok(fill('Hi {first name} of {Company}, {name}. {my name}', ana, 'Mark') === 'Hi Ana of Cole & Sons, Dr. Ana Cole, MBA. Mark', 'every blank is filled in, in any letter case');
ok(fill('at {company}', { name: 'Ana', company: null }, '') === 'at your business', 'without a company it reads “your business”');
ok(fill('{name}', { name: '{company}', company: 'X' }, '') === '{company}', 'a name can’t bring in blanks of its own');
ok(badBlank('Hi {first name} {my name}') === '' && badBlank('Hi {frist name}') === '{frist name}' && badBlank('Hi {name') === '{name', 'a mistyped or unfinished blank is caught');
const s = { footer: '{my name}\n1 Sample Street', send_from: '' }, i = { channel: 'email' as const, subject: 'For {company}', body: 'Hi {first name}\n', ...ana };
ok(message(i, s, 'Mark').subject === 'For Cole & Sons' && message(i, s, 'Mark').body === 'Hi Ana\n\nMark\n1 Sample Street' && message({ ...i, channel: 'linkedin' }, s, 'Mark').body === 'Hi Ana', 'the footer goes under emails only');
const g = new URL(gmailLink('ana+x@cole.example', 'A & B?', 'Line 1\n\n50% off #1 — “hi”', 'me@team.example'));
ok(g.origin === 'https://mail.google.com' && g.searchParams.get('to') === 'ana+x@cole.example' && g.searchParams.get('su') === 'A & B?' && g.searchParams.get('body') === 'Line 1\n\n50% off #1 — “hi”' && g.searchParams.get('authuser') === 'me@team.example', 'the Gmail link carries the address, subject and message exactly');
ok(profileLink('https://cole.example, https://www.linkedin.com/in/ana') === 'https://www.linkedin.com/in/ana' && profileLink('https://cole.example') === 'https://cole.example' && profileLink('javascript:alert(1)') === null && profileLink(null) === null, 'their LinkedIn page is picked from their links, and only web links count');

console.log('Saving');
const step = (day: number, x: Partial<Step> = {}): Step => ({ day, channel: 'email', subject: 'S', body: 'B', ...x }), c = (steps: Step[], x = {}) => ({ name: 'N', per_day: 12, steps, ...x });
ok(cleanCampaign(c([step(1, { body: ' B ' }), step(3, { channel: 'call', subject: 'old' })])).steps[1].subject === '' && cleanCampaign(c([step(1, { body: ' B ' })])).steps[0].body === 'B', 'a campaign is tidied; only emails keep a subject');
for (const [bad, word] of [[c([]), 'at least one'], [c([step(2)]), 'always day 1'], [c([step(1), step(1)]), 'after day 1'], [c([step(1), step(NaN)]), 'after day 1'], [c([step(1, { subject: '' })]), 'subject'], [c([step(1, { body: ' ' })]), 'message'], [c([step(1, { body: '{nme}' })]), '{nme}'], [c([step(1)], { name: ' ' }), 'name'], [c([step(1)], { per_day: 0 }), 'between 1 and 100']] as const) ok(err(() => cleanCampaign(bad)).includes(word), `refused in plain words: ${word}`);
const mail = (x: Partial<Step> = {}) => step(9, x), care = cleanCampaign(c([mail(), mail(), mail()], { nurture: true }));
ok(care.nurture && care.steps.map((s) => s.day).join() === '1,31,61' && cleanCampaign(c([mail({ channel: 'call' })], { nurture: true })).steps[0].channel === 'email', 'nurture is always emails, a month apart');
ok(err(() => cleanCampaign(c([mail(), mail({ subject: '' })], { nurture: true }))).startsWith('Email 2: write a subject') && err(() => cleanCampaign(c(Array.from({ length: 25 }, () => mail()), { nurture: true }))).includes('24') && err(() => cleanCampaign(c(Array.from({ length: 11 }, (_, i) => step(i + 1))))).includes('10') && cleanCampaign(c([step(1)])).nurture === false, 'nurture can hold more emails than a campaign has steps');
ok(cleanTemplate({ name: ' T ', subject: '', body: ' B ' }).name === 'T' && err(() => cleanTemplate({ name: 'T', subject: '', body: '{x}' })).includes('{x}'), 'templates are checked the same way');
ok(cleanSettings({ footer: ' F ', send_from: ' Me@Team.Example ' }).send_from === 'me@team.example' && err(() => cleanSettings({ footer: '', send_from: 'a@b.example, c@d.example' })) !== '' && isEmail('a@b.co') && !isEmail('a@b') && !isEmail('N/A'), 'the account to send from is one full address');
ok(addedText({ added: 1 }) === '1 lead added' && addedText({ added: 0, no_email: 2, blocked: 1 }) === '0 leads added. Left out: 1 marked do not contact, 2 without an email', 'adding leads says who was left out and why');
console.log(`\nAll ${passed} checks passed.`);
