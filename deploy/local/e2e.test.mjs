// End-to-end check of the running local stack: signs in for real (through the emailed link) and tries what each person
// may and may not do. Run after deploy/up.sh and deploy/local/sample-data.sh:  node deploy/local/e2e.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ANY_LEAD, leadFilter, leadTarget, matchesLead } from '../../src/lib/leads.ts';

const env = Object.fromEntries(readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
assert.equal(env.MODE, 'local', 'local stack only');
const URL_ = env.DASHBOARD_URL, HIRE = env.HIRING_URL, MAIL = 'http://localhost:8035';
let passed = 0; const ok = (c, m) => { assert.ok(c, m); passed++; console.log('  ✓', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await wait(300); } };

async function signIn(who) {
  const email = `${who}@remotearmy.test`, sb = createClient(URL_, env.ANON_KEY, { auth: { persistSession: false } });
  const ask = () => sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  let since = Date.now() - 1000, { error } = await ask();
  const secs = /after (\d+) second/.exec(error?.message ?? '')?.[1]; // one email a minute per person
  if (secs) { console.log(`  (waiting ${secs}s: ${who} asked for a link a moment ago)`); await wait(secs * 1000 + 1000); since = Date.now() - 1000; ({ error } = await ask()); }
  assert.ifError(error);
  const msg = await until(async () => (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()).messages?.find((m) => Date.parse(m.Created) > since));
  assert.ok(msg, `no email for ${who}`);
  const link = /href="([^"]*\/auth\/v1\/verify[^"]*)"/.exec((await (await fetch(`${MAIL}/api/v1/message/${msg.ID}`)).json()).HTML)[1].replace(/&amp;/g, '&');
  assert.ok(link.startsWith(`${URL_}/auth/v1/verify`), link);
  const loc = (await fetch(link, { redirect: 'manual' })).headers.get('location'); const h = new URLSearchParams(loc.split('#')[1]);
  const { error: e2 } = await sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') }); assert.ifError(e2);
  return sb;
}

console.log('Website and sign-in');
const page = await fetch(URL_); ok(page.ok && (await page.text()).includes('<div id="root">'), 'the dashboard website opens');
ok(page.headers.get('x-frame-options') === 'DENY' && page.headers.get('x-content-type-options') === 'nosniff', 'security headers are set');
const anon = createClient(URL_, env.ANON_KEY, { auth: { persistSession: false } });
ok((await anon.auth.signInWithOtp({ email: 'stranger@remotearmy.test', options: { shouldCreateUser: false } })).error, 'someone not invited can’t get a sign-in link');
ok((await anon.auth.signUp({ email: 'stranger@remotearmy.test', password: 'whatever-123' })).error, 'nobody can sign themselves up');
ok(!(await anon.from('tasks').select('id')).data?.length && !(await anon.from('profiles').select('id')).data?.length, 'signed out, no data is readable');
const [kern, mark] = await Promise.all([signIn('kern'), signIn('mark')]); ok(true, 'Kern and Mark sign in with the emailed link');

console.log('Access rules');
const depts = (await kern.from('departments').select('id,slug')).data; ok(depts.length === 3, 'Kern sees all 3 departments');
const mine = (await mark.from('departments').select('id,slug')).data; ok(mine.length === 1 && mine[0].slug === 'lead-generation', 'Mark sees only Lead Generation');
const mkt = depts.find((d) => d.slug === 'marketing').id;
ok((await mark.from('tasks').insert({ department_id: mkt, title: 'x' })).error, 'Mark can’t add a task to Marketing');
await mark.from('profiles').update({ role: 'admin' }).eq('email', 'mark@remotearmy.test');
ok((await kern.from('profiles').select('role').eq('email', 'mark@remotearmy.test').single()).data.role === 'head', 'Mark can’t become an admin');
for (const t of ['calendar_secrets', 'social_secrets']) ok(!(await kern.from(t).select('*')).data?.length, `${t} can’t be read, even by an admin`);
ok(!(await fetch(`${URL_}/rest/v1/applied`, { headers: { apikey: env.ANON_KEY, 'Accept-Profile': 'deploy' } })).ok, 'server bookkeeping isn’t exposed');

console.log('Tasks and live updates');
let live = 0, ready = false; const ch = kern.channel('t').on('system', {}, (m) => { ready ||= m.status === 'ok'; }).on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => live++);
await new Promise((r, j) => { ch.subscribe((s, e) => (s === 'SUBSCRIBED' ? r() : s === 'CHANNEL_ERROR' && j(e ?? new Error(s)))); setTimeout(() => j(new Error('live updates: no connection')), 20000); });
assert.ok(await until(() => ready, 30000), 'live updates never became ready'); // a few seconds after a restart
const { data: t, error: te } = await mark.from('tasks').insert({ department_id: mine[0].id, title: 'E2E check', due_date: '2030-01-01' }).select().single(); assert.ifError(te);
const { data: done } = await mark.from('tasks').update({ status: 'done', completed_by: null }).eq('id', t.id).select().single();
ok(done.completed_at && done.completed_by === (await mark.auth.getUser()).data.user.id, 'ticking a task records who and when, on the server');
ok(await until(() => live > 0), 'Kern’s screen gets the change live');
ok((await mark.from('tasks').delete().eq('id', t.id).select()).data.length === 0, 'Mark can’t delete a task');
ok((await kern.from('tasks').delete().eq('id', t.id).select()).data.length === 1, 'Kern can');
await kern.removeChannel(ch);

console.log('Leads');
const L = (sb) => sb.from('leads'), key = `e2e-${Date.now()}@leads.example`;
const { data: ld, error: le } = await L(mark).insert({ name: 'E2E Lead', email: key.toUpperCase() }).select().single(); assert.ifError(le);
try {
  ok(ld.email === key && ld.status === 'New' && (await L(kern).select('id').eq('id', ld.id)).data.length === 1, 'Mark adds a lead and Kern sees it');
  assert.ifError((await mark.rpc('lead_log', { p_lead: ld.id, p_activity: 'email', p_body: 'Hello', p_status: 'Contacted - Email', p_follow_up: '2020-01-01', p_seen_status: 'New', p_seen_follow_up: null })).error);
  ok((await kern.from('lead_events').select('activity').eq('lead_id', ld.id)).data.length === 2 && (await kern.rpc('lead_counts')).data.overdue >= 1, 'a logged email moves the lead on and shows in the history and follow-ups');
  ok(/has changed/.test((await kern.rpc('lead_log', { p_lead: ld.id, p_activity: 'note', p_body: 'Old page', p_status: 'New', p_follow_up: null, p_seen_status: 'New', p_seen_follow_up: null })).error?.message) && (await L(kern).select('status').eq('id', ld.id).single()).data.status === 'Contacted - Email', 'a page opened earlier can’t undo it');
  ok((await mark.rpc('lead_keys_taken', { keys: [key, 'nobody@x.example'] })).data.join() === key, 'an email that is already here is found');
  ok(!(await L(anon).select('id')).data?.length && (await anon.rpc('lead_counts')).error && (await L(anon).insert({ name: 'x' })).error, 'signed out, leads can’t be read or added');
} finally { await L(kern).delete().eq('id', ld.id); }
ok(!(await kern.from('lead_events').select('id').eq('lead_id', ld.id)).data.length, 'deleting a lead removes its history');

// The filters of the page, and changing every lead that matches. Compared by hand first, so a broken filter stops here and changes nothing.
const mk = `e2e%_${Date.now()}`, day = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10), plus = (n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10), wk = plus(7);
const me = (await mark.auth.getUser()).data.user.id, tl = (n, x) => ({ name: `${mk} ${n}`, status: 'New', email: null, links: null, niche: null, source: null, priority: null, owner: null, next_follow_up: null, ...x });
try {
  assert.ifError((await L(mark).insert([tl('late', { next_follow_up: plus(-1), priority: 'High' }), tl('today', { next_follow_up: day, owner: me, niche: 'Legal', email: 'x@leads.example' }), tl('week', { next_follow_up: wk, source: 'LinkedIn' }), tl('later', { next_follow_up: plus(8), links: 'https://x.example' }), tl('done', { next_follow_up: plus(-1), status: 'Closed' })])).error);
  const pages = async (ask) => { const out = []; for (;;) { const r = await ask().order('id').range(out.length, out.length + 999); assert.ifError(r.error); out.push(...r.data); if (r.data.length < 1000) return out; } };
  const every = () => pages(() => L(mark).select('*')), all = await every();
  const same = async (q) => { const f = { ...ANY_LEAD, ...q }, got = await pages(() => leadFilter(L(mark).select('id'), f, day, wk)), want = all.filter((l) => matchesLead(l, f, day, wk)).map((l) => l.id); assert.equal(got.map((l) => l.id).join(), want.join(), JSON.stringify(q)); return want.length; };
  const found = await Promise.all([{ due: 'overdue' }, { due: 'today' }, { due: 'week' }, { owner: 'none' }, { owner: me }, { missing: '1' }, { status: 'Closed' }, { niche: 'Legal' }, { source: 'LinkedIn' }, { priority: 'High' }, { search: mk }].map(same));
  ok(found.every((n) => n > 0) && await same({ search: mk }) === 5 && await same({ search: mk.replace('_', 'x') }) === 0, 'every filter finds the same leads in the database as on the page');
  const q = { ...ANY_LEAD, search: mk, status: 'New', owner: 'none' }, hit = new Set(all.filter((l) => matchesLead(l, q, day, wk)).map((l) => l.id));
  assert.equal((await leadTarget(L(mark).select('id'), q, day, wk)).data.map((l) => l.id).sort().join(), [...hit].sort().join());
  const ch2 = await leadTarget(L(mark).update({ priority: 'Low' }, { count: 'exact' }), q, day, wk); assert.ifError(ch2.error);
  const after = await every();
  ok(hit.size === 3 && ch2.count === 3 && after.every((l) => (hit.has(l.id) ? l.priority === 'Low' : l.updated_at === all.find((x) => x.id === l.id)?.updated_at)), 'changing every lead that matches changes those, and no other');
} finally { await L(kern).delete().like('name', `${mk.replace(/[%_]/g, '\\$&')} %`); }

console.log('Campaigns');
const cn = `E2E ${Date.now()}`, plan = [1, 3].map((d) => ({ day: d, channel: 'email', subject: `Day ${d}`, body: 'Hi {first name}' })), cl = (n, x = {}) => ({ name: `${cn} ${n}`, email: `${n}-${cn.slice(4)}@leads.example`, ...x });
const rpc = async (sb, fn, args) => { const { data, error } = await sb.rpc(fn, args); assert.ifError(error); return data; };
try {
  const { data: made, error: me1 } = await mark.from('campaigns').insert({ name: cn, steps: plan, per_day: 1 }).select().single(); assert.ifError(me1);
  const { data: who, error: me2 } = await L(mark).insert([cl('one', { priority: 'High' }), cl('two'), cl('three', { email: null })]).select(); assert.ifError(me2);
  const by = Object.fromEntries(who.map((l) => [l.name.split(' ').pop(), l.id])), mine = async () => (await rpc(mark, 'campaign_today')).filter((r) => r.campaign_id === made.id);
  const added = await rpc(mark, 'campaign_add', { p_campaign: made.id, p_leads: who.map((l) => l.id) });
  ok(added.added === 2 && added.no_email === 1 && !(await mine()).length, 'Mark fills a campaign; the lead without an email is left out, and a draft waits');
  assert.ifError((await mark.from('campaigns').update({ state: 'running' }).eq('id', made.id)).error);
  const now1 = await mine(); ok(now1.length === 1 && now1[0].lead_id === by.one && now1[0].body === 'Hi {first name}', 'once started, today’s list has the day’s new leads and their message');
  const twice = await Promise.all([mark, kern].map((sb) => sb.rpc('campaign_step', { p_campaign: made.id, p_lead: by.one, p_step: 1, p_sent: true })));
  ok(twice.filter((r) => r.error).length === 1 && (await L(kern).select('status').eq('id', by.one).single()).data.status === 'Contacted - Email' && (await kern.from('lead_events').select('activity').eq('lead_id', by.one).eq('activity', 'email')).data.length === 1, 'two people pressing it at the same moment count as one email');
  assert.ifError((await mark.from('lead_blocks').insert({ key: cl('two').email, label: cn })).error);
  const spots = await mark.from('campaign_leads').select('lead_id,step,state,reason,leads(name)').eq('campaign_id', made.id); assert.ifError(spots.error);
  const at = Object.fromEntries(spots.data.map((r) => [r.leads.name.split(' ').pop(), r])); ok(at.one.step === 2 && at.one.state === 'active' && at.two.state === 'stopped' && at.two.reason === 'Do not contact' && !(await mine()).length, 'do not contact stops the other one, and the next email waits for its day');
  const list = (await rpc(kern, 'campaign_list')).find((c) => c.id === made.id); ok(list.going === 1 && list.stopped === 1 && list.sent === 1, 'the campaign’s numbers add up');
  ok((await anon.rpc('campaign_list')).error && (await anon.rpc('campaign_today')).error && !(await anon.from('lead_blocks').select('key')).data?.length && (await mark.from('campaign_leads').insert({ campaign_id: made.id, lead_id: by.three })).error, 'signed out, nothing of it can be read, and the rules can’t be gone around');
  // Nurture and results. There is one nurture list at a time, so this uses the one that is there, or makes one.
  if (!(await rpc(mark, 'campaign_list')).some((c) => c.nurture && c.state !== 'ended')) assert.ifError((await mark.from('campaigns').insert({ name: `${cn} care`, nurture: true, steps: plan })).error);
  const care = (await rpc(mark, 'campaign_list')).find((c) => c.nurture && c.state !== 'ended');
  const { data: solo, error: me3 } = await mark.from('campaigns').insert({ name: `${cn} short`, steps: [plan[0]] }).select().single(); assert.ifError(me3);
  const { data: ppl, error: me4 } = await L(mark).insert([cl('four'), cl('five'), cl('six')]).select(); assert.ifError(me4);
  const [four, five, six] = ['four', 'five', 'six'].map((n) => ppl.find((l) => l.name.endsWith(n)).id);
  await rpc(mark, 'campaign_add', { p_campaign: solo.id, p_leads: [four, five, six] }); assert.ifError((await mark.from('campaigns').update({ state: 'running' }).eq('id', solo.id)).error);
  for (const l of [four, six]) await rpc(mark, 'campaign_step', { p_campaign: solo.id, p_lead: l, p_step: 1, p_sent: true });
  const inCare = async (l) => (await mark.from('campaign_leads').select('due,state').eq('campaign_id', care.id).eq('lead_id', l)).data[0];
  const month = new Date(Date.now() + 30 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  ok((await inCare(four))?.due === month && (await rpc(kern, 'campaign_not_now', { p_lead: five })) === true && (await inCare(five))?.due === month, 'finishing without a reply, or “not now”, puts a lead on the nurture list for next month');
  assert.ifError((await L(mark).update({ status: 'Booked' }).eq('id', six)).error);
  const out = (await rpc(kern, 'campaign_list')).find((c) => c.id === solo.id);
  ok(out.contacted === 2 && out.sent === 2 && out.replied === 1 && out.booked === 1 && out.clients === 0 && (await inCare(six)).state === 'stopped', 'a booked call shows up in the results of its campaign and stops nurture');
  ok((await anon.rpc('campaign_not_now', { p_lead: four })).error && (await anon.rpc('nurture_ready')).error && (await mark.rpc('campaign_put', { c: solo, p_leads: [four] })).error, 'nurture is closed to anyone signed out, and its inner function to everyone');
} finally { await mark.from('campaigns').delete().like('name', `${cn}%`); await mark.from('lead_blocks').delete().eq('label', cn); await L(kern).delete().like('name', `${cn} %`); }

console.log('Server programs');
const call = async (sb, fn, body = {}) => { const { data, error } = await sb.functions.invoke(fn, { body }); return { data, status: error?.context?.status ?? 200, msg: error?.context ? (await error.context.json().catch(() => ({}))).error : '' }; };
ok((await call(mark, 'hiring', { path: 'applicants' })).status === 403, 'a head can’t use Applications');
ok((await call(anon, 'hiring', { path: 'applicants' })).status === 401, 'nor can someone signed out');
for (const [fn, body] of [['hr', { action: 'clients' }], ['admin-users', { action: 'x' }]]) ok((await call(mark, fn, body)).status === 403, `a head can’t use ${fn}`);
for (const [fn, body] of [['hr', { action: 'clients' }], ['academy', { action: 'enrollees' }], ['calendar', { action: 'calendars' }]]) { const r = await call(kern, fn, body); ok([400, 502].includes(r.status) && r.msg, `${fn} runs and says it isn’t connected yet`); }
ok((await call(anon, 'leads', { key: 'x' })).status === 401 && (await call(mark, 'leads', { key: 'x' })).status === 400, 'reading leads from Notion needs a sign-in and a real key');
const cron = (s) => fetch(`${URL_}/functions/v1/social`, { method: 'POST', headers: { 'x-cron-secret': s }, body: '{"action":"sync_all"}' });
ok((await cron('wrong')).status === 403 && (await cron(env.CRON_SECRET)).ok, 'timed jobs need the right secret');
const guest = `invite-${Date.now()}@remotearmy.test`; // someone new each time: an invite is only emailed once per person
const inv = await call(kern, 'admin-users', { action: 'invite', email: guest, full_name: 'New Person', department_ids: [mkt] });
try { ok(inv.data?.ok && await until(async () => (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${guest}`)}`)).json()).messages_count > 0), 'Kern’s invite reaches the new person’s inbox'); }
finally { if (inv.data?.user_id) assert.ifError((await createClient(URL_, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } }).auth.admin.deleteUser(inv.data.user_id)).error); }

console.log('Applications tab');
const hire = async (body) => { const r = await call(kern, 'hiring', body); assert.equal(r.status, 200, `${body.path ?? 'form'}: ${r.msg}`); return r.data; };
const dash = await hire({ path: 'dashboard' }); ok(dash.metrics[0].value >= 14 && dash.next, 'the hiring dashboard shows the totals and who is next');
const found = await hire({ path: 'applicants', query: { search: 'Sample Applicant B' } }); ok(found.total === 1 && found.rows[0].name === 'Sample Applicant B', 'searching finds one applicant');
const ref = found.rows[0].reference, at = `applicants/${ref}`;
const { has_password, ...own } = await hire({ path: 'email' }); // these checks use the local test mailbox; your own settings are put back at the end, even after a failure
try {
await hire({ path: 'email', method: 'PUT', data: { host: 'mail', port: 1025, encryption: 'none', username: '', from_address: 'support@remotearmyph.com', from_name: 'Remote Army PH Hiring Team', reply_to: '', enabled: true } });
ok((await hire({ path: 'email' })).enabled, 'email settings save');
const before = (await hire({ path: at })).status.key, next = before === 'hired' ? 'offer_sent' : 'hired', mark_ = `Checked ${Date.now()}`;
const pre = await hire({ path: `${at}/status`, query: { status: next } });
ok(pre.to === found.rows[0].email && pre.mail_ready && (await hire({ path: at })).status.key === before, 'the email is shown first and nothing changes yet');
ok((await call(kern, 'hiring', { path: `${at}/status`, method: 'POST', data: { confirmation: pre.confirmation } })).status === 422, 'without confirming, nothing is sent');
const sent = await hire({ path: `${at}/status`, method: 'POST', data: { confirmation: pre.confirmation, confirm_send: true, message: `${pre.message}\n${mark_}` } }); ok(sent.ok && !sent.attention, 'confirming saves the status and sends the email');
const got = await until(async () => { const m = (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${pre.to}`)}`)).json()).messages?.[0]; return m && (await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()); });
ok(got?.HTML.includes(mark_) && got.From.Address === 'support@remotearmyph.com', 'the applicant’s inbox gets that exact message');
await hire({ path: `${at}/notes`, method: 'POST', data: { note: mark_ } });
const full = await hire({ path: at }); ok(full.status.key === next && full.notes[0].note === mark_ && full.notes[0].author === 'Kern (sample)' && full.changes[0].delivery === 'sent', 'the note, status and email are on record under Kern’s name');
const form = new FormData(); form.set('_path', at); form.set('_method', 'PUT');
for (const x of full.answers) if (x.type !== 'file' && x.value) form.set(x.field, x.value);
form.set('area_of_expertise', mark_); form.set('resume', new Blob([`%PDF-1.4\n${mark_}\n%%EOF`], { type: 'application/pdf' }), 'cv.pdf');
await hire(form); const edited = await hire({ path: at }); ok(edited.answers.find((x) => x.field === 'area_of_expertise').value === mark_, 'editing an applicant saves');
const cv = (await kern.functions.invoke('hiring', { body: { path: `${at}/files/resume` } })).data; ok((await cv.text()).includes(mark_), 'an uploaded résumé opens again');
const csv = (await kern.functions.invoke('hiring', { body: { path: 'export', method: 'POST', query: { search: 'Sample Applicant B' }, data: { confirm_export: true } } })).data; ok((await csv.text()).trim().split('\n').length === 2, 'the CSV export follows the filters');
const st = await hire({ path: 'stages' }); ok(st.stages.length >= 6 && st.can.manage, 'stages load');
const s1 = st.stages.find((x) => x.key === next); ok((await hire({ path: `stages/${s1.id}/test`, method: 'POST', data: { recipient: 'kern@remotearmy.test', version: s1.version } })).ok, 'a stage’s test email sends');
ok((await hire({ path: 'users' })).rows.some((x) => x.me) && (await hire({ path: 'activity' })).total > 3, 'team and activity load');
ok((await call(kern, 'hiring', { path: '../../admin/users' })).status === 400, 'nothing outside the workspace can be reached');

console.log('Hiring app');
for (const p of ['/', '/apply', '/thank-you', '/privacy']) { const r = await fetch(HIRE + p), h = await r.text(); assert.ok(r.ok && h.includes('Careers · Remote Army PH') && !h.includes('Internal Team'), p); }
ok(true, 'the careers page, form, thank-you page and privacy notice open, without the dashboard');
const info = await (await fetch(`${HIRE}/form-api/form`)).json(); ok(info.fields.length >= 16 && /v3$/.test(info.privacy.version), 'the form gets its questions and the current privacy notice');
const mailbox = `e2e-${Date.now()}@remotearmy.test`, answers = () => {
  const f = new FormData();
  for (const x of info.fields) f.set(x.field, x.type === 'file' ? (x.accept === '.pdf' || !x.accept ? new Blob(['%PDF-1.4\n%%EOF'], { type: 'application/pdf' }) : new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==', 'base64')], { type: 'image/png' }))
    : x.options ? x.options[0].key : x.type === 'email' ? mailbox : x.type === 'url' ? 'https://drive.google.com/file/d/1/view' : 'E2E answer', ...(x.type === 'file' ? [x.accept === '.pdf' || !x.accept ? 'a.pdf' : 'a.png'] : []));
  f.set('full_name', 'E2E Applicant'); f.set('privacy_consent', '1'); return f;
};
const send = (body) => fetch(`${HIRE}/form-api/apply`, { method: 'POST', body });
const blank = await send(new FormData()); ok(blank.status === 422 && (await blank.json()).errors.resume, 'an empty application is refused, question by question');
const sentIn = await send(answers()), { reference } = await sentIn.json(); ok(sentIn.status === 201 && /^RA-\d{4}-\d{5}$/.test(reference), 'a complete application is accepted with a reference number');
const receipt = await until(async () => { const m = (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${mailbox}`)}`)).json()).messages?.[0]; return m && (await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()); });
ok(receipt?.Subject === 'Remote Army PH Application Received' && receipt.HTML.includes(reference) && receipt.From.Address === 'support@remotearmyph.com', 'the applicant gets the “application received” email with their reference number');
const again = await send(answers()); ok(again.status === 422 && (await again.json()).errors.email, 'the same email can’t apply twice');
const inBox = await hire({ path: `applicants/${reference}` }); ok(inBox.name === 'E2E Applicant' && inBox.consent.version === info.privacy.version && inBox.answers.filter((x) => x.file).length === 3, 'it shows up in Applications with its files and consent');
await hire({ path: `applicants/${reference}`, method: 'DELETE' }); ok((await call(kern, 'hiring', { path: `applicants/${reference}` })).status === 404, 'and an admin can delete it');
const adm = await fetch(`${HIRE}/admin/dashboard`, { redirect: 'manual' }); ok(adm.status === 302 && adm.headers.get('location') === `${HIRE}/admin/login`, 'the hiring workspace asks for a login');
const teamLogin = await fetch(`${HIRE}/admin/login`, { redirect: 'manual' }); ok(teamLogin.status === 302 && teamLogin.headers.get('location') === `${env.DASHBOARD_URL}/#applications`, 'and that login is the dashboard’s');
ok((await fetch(`${HIRE}/internal/workspace/dashboard`, { headers: { Authorization: `Bearer ${env.HIRING_API_TOKEN}` } })).status === 404, 'the private connection can’t be reached from outside');
} finally { await hire({ path: 'email', method: 'PUT', data: own }); }
const back = await hire({ path: 'email' }); ok(back.host === own.host && back.username === own.username && back.has_password === has_password, 'your own email settings are back as they were');
console.log(`\nAll ${passed} end-to-end checks passed.`); process.exit(0);
