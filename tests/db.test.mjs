// Runs the real migrations in an in-memory Postgres (PGlite) with a stand-in for
// Supabase's auth schema, then checks access rules, accountability and daily generation.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const root = new URL('../supabase/migrations/', import.meta.url);

await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role authenticated nologin;
  create role anon nologin;
  grant usage on schema public, auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
`);
await db.exec(readFileSync(new URL('0001_schema.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0003_seed.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0004_handoffs_inbox_owner_tags.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0005_addon_seed.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0006_role_names.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0007_calendar_sync.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0008_social_analytics.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0009_lesson_plan.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0010_lesson_content.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0011_leads.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0012_leads_safer_log.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0013_campaigns.sql', root), 'utf8'));
await db.exec(readFileSync(new URL('0014_nurture_results.sql', root), 'utf8'));
await db.exec(`grant select, insert, update, delete on all tables in schema public to authenticated, anon;`);

const ids = {
  kern: '00000000-0000-0000-0000-00000000000a',
  kai: '00000000-0000-0000-0000-00000000000b',
  carol: '00000000-0000-0000-0000-00000000000c',
  mark: '00000000-0000-0000-0000-00000000000d',
  stranger: '00000000-0000-0000-0000-00000000000e',
};
for (const [name, id] of Object.entries(ids)) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `${name}@example.com`, JSON.stringify({ full_name: name })]);
}
await db.exec(`update profiles set role = 'admin' where email = 'kern@example.com';`);
await db.exec(`update profiles set full_name = 'Mark Garcia' where email = 'mark@example.com';
  update profiles set full_name = 'Carol De Jesus' where email = 'carol@example.com';`);
const dept = async (slug) => (await db.query(`select id from departments where slug = $1`, [slug])).rows[0].id;
const D = {
  mkt: await dept('marketing'), aca: await dept('academy-coaching'),
  lg: await dept('lead-generation'),
};
await db.query(`insert into department_heads (department_id, user_id) values ($1,$2),($3,$4),($5,$6)`,
  [D.mkt, ids.kai, D.aca, ids.carol, D.lg, ids.mark]);
// Heads must have a connected Google Calendar (0007); connect all three for the main tests.
await db.query(`insert into calendar_connections (user_id, google_email, calendar_confirmed) values ($1, 'kai@g', true), ($2, 'carol@g', true), ($3, 'mark@g', true)`, [ids.kai, ids.carol, ids.mark]);

// Run a query as a signed-in user, the way Supabase's API does.
async function as(user, sql, params = []) {
  await db.exec(`reset role`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ? ids[user] : '']);
  await db.exec(`set role authenticated`);
  try { return await db.query(sql, params); } finally { await db.exec(`reset role`); }
}
async function fails(user, sql, params) {
  try { const r = await as(user, sql, params); return r.affectedRows === 0 ? 'no-rows' : false; }
  catch (e) { return e.message; }
}
/** For calling a function, where a success has no affected rows either: only a real error counts. */
const refused = async (user, sql, params) => { const r = await fails(user, sql, params); return r === 'no-rows' ? '' : r || ''; };
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; console.log('  ✓', msg); };

console.log('Access');
const slugs = async (u) => (await as(u, `select slug from departments order by sort_order`)).rows.map((r) => r.slug);
ok((await slugs('kern')).length === 3, 'admin sees all 3 departments');
ok(JSON.stringify(await slugs('mark')) === '["lead-generation"]', 'Mark sees Lead Generation only');
ok((await db.query(`select count(*)::int n from metrics m join departments d on d.id = m.department_id where d.slug = 'lead-generation'`)).rows[0].n === 11, 'combined department has all lead-gen and outreach KPIs (8 + 3 suggested)');
ok(JSON.stringify(await slugs('kai')) === '["marketing"]', 'Kai sees Marketing only');
ok((await slugs('stranger')).length === 0, 'signed-in user with no department sees nothing');
ok((await slugs(null)).length === 0, 'signed-out request sees nothing');

ok(!!(await fails('kai', `insert into tasks (department_id, title) values ($1, 'sneaky')`, [D.lg])), 'Kai cannot add a task to Lead Generation');
await as('kern', `insert into tasks (department_id, title) values ($1, 'LG secret task')`, [D.lg]);
ok((await as('kai', `select * from tasks where department_id = $1`, [D.lg])).rows.length === 0, 'Kai cannot read Lead Generation tasks');
ok((await fails('kai', `update tasks set title = 'hacked' where department_id = $1`, [D.lg])) === 'no-rows', 'Kai cannot edit Lead Generation tasks');
ok((await fails('mark', `delete from tasks where department_id = $1`, [D.lg])) === 'no-rows', 'heads cannot delete tasks');
ok((await fails('mark', `update profiles set role = 'admin' where id = $1`, [ids.mark])) === 'no-rows', 'head cannot make themself admin');
ok(!!(await fails('mark', `insert into department_heads (department_id, user_id) values ($1, $2)`, [D.mkt, ids.mark])), 'head cannot grant themself another department');
ok(!!(await fails('mark', `insert into metrics (department_id, name) values ($1, 'x')`, [D.lg])), 'head cannot create metrics');
ok(!!(await fails('mark', `insert into targets (metric_id, period_start, target_value) select id, current_date, 1 from metrics where department_id = $1 limit 1`, [D.lg])), 'head cannot set targets');
const markProfiles = (await as('mark', `select email from profiles order by email`)).rows.map((r) => r.email);
ok(!markProfiles.includes('kai@example.com') && markProfiles.includes('kern@example.com'), 'Mark sees admins but not other departments\' heads');

console.log('Accountability');
const t = (await as('mark', `insert into tasks (department_id, title, assigned_to, completed_by, started_at)
  values ($1, 'Add 15 leads', $2, $3, '2020-01-01') returning *`, [D.lg, ids.mark, ids.kern])).rows[0];
ok(t.created_by === ids.mark && t.completed_by === null && t.started_at === null, 'insert ignores forged created_by / completed_by / started_at');
const started = (await as('mark', `update tasks set status = 'in_progress' where id = $1 returning *`, [t.id])).rows[0];
ok(started.started_at !== null, 'Start records started_at');
const done = (await as('mark', `update tasks set status = 'done', completed_by = $2 where id = $1 returning *`, [t.id, ids.kern])).rows[0];
ok(done.completed_by === ids.mark && done.completed_at !== null, 'completing records the real completer (not a forged one)');
ok(Number.isInteger(done.duration_seconds) && done.duration_seconds >= 0, `duration is computed (${done.duration_seconds}s)`);
const edit = (await as('mark', `update tasks set completed_at = '2020-01-01', title = 'Add 15 new leads' where id = $1 returning *`, [t.id])).rows[0];
ok(new Date(edit.completed_at).getFullYear() !== 2020, 'completed_at cannot be edited directly');
const log = (await as('kern', `select a.action, p.email from activity_log a left join profiles p on p.id = a.user_id where entity_id = $1 order by a.id`, [t.id])).rows;
ok(JSON.stringify(log.map((l) => l.action)) === '["created","started","completed","edited"]', 'activity log: created → started → completed → edited');
ok(log.every((l) => l.email === 'mark@example.com'), 'activity log records Mark as the actor');
ok((await as('kai', `select * from activity_log where entity_id = $1`, [t.id])).rows.length === 0, 'Kai cannot read Lead Generation activity');

const reopened = (await as('mark', `update tasks set status = 'in_progress' where id = $1 returning *`, [t.id])).rows[0];
ok(reopened.completed_at === null && reopened.started_at !== null, 'unticking reopens and keeps the start time');

console.log('Reports and actuals');
ok(!!(await fails('mark', `insert into reports (department_id, author_id, report_date) values ($1, $2, current_date)`, [D.lg, ids.kai])), 'cannot submit a report as someone else');
await as('mark', `insert into reports (department_id, author_id, report_date, done_today) values ($1, $2, current_date, 'x')`, [D.lg, ids.mark]);
ok(!!(await fails('mark', `insert into metric_actuals (metric_id, date, value) select id, current_date, 7 from metrics where department_id = $1 and name = 'New leads added'`, [D.lg])), 'heads cannot type in KPI values');
await as('kern', `insert into metric_actuals (metric_id, date, value) select id, current_date, 4 from metrics where name = 'New leads added'`);
ok((await fails('mark', `update metric_actuals set value = 999`)) === 'no-rows', 'heads cannot change KPI values');
ok((await as('mark', `select entered_by from metric_actuals`)).rows[0].entered_by === ids.kern, 'admin manual entries record the admin');

console.log('KPI-linked tasks');
const leadsMetric = (await db.query(`select id from metrics where name = 'New leads added'`)).rows[0].id;
const sneaky = (await as('mark', `insert into tasks (department_id, title, metric_id, metric_value) values ($1, 'fake leads', $2, 500) returning *`, [D.lg, leadsMetric])).rows[0];
ok(sneaky.metric_id === null && sneaky.metric_value === null, 'heads cannot link their own tasks to a KPI');
const kt = (await as('kern', `insert into tasks (department_id, title, assigned_to, metric_id, metric_value) values ($1, 'Add 15 new leads', $2, $3, 15) returning *`, [D.lg, ids.mark, leadsMetric])).rows[0];
ok(kt.metric_id === leadsMetric && Number(kt.metric_value) === 15, 'admin links a task to a KPI (+15 New leads added)');
ok((await as('mark', `update tasks set metric_value = 500 where id = $1 returning metric_value`, [kt.id])).rows[0].metric_value == 15, 'heads cannot change a task\'s KPI amount');
const sumLeads = async () => Number((await as('kern', `select coalesce(sum(value), 0) s from metric_actuals where metric_id = $1`, [leadsMetric])).rows[0].s);
const before = await sumLeads();
await as('mark', `update tasks set status = 'done' where id = $1`, [kt.id]);
const contrib = (await as('mark', `select * from metric_actuals where task_id = $1`, [kt.id])).rows;
ok(contrib.length === 1 && Number(contrib[0].value) === 15 && contrib[0].entered_by === ids.mark, 'ticking the task adds +15, credited to Mark');
ok(await sumLeads() === before + 15, 'KPI total goes up by 15');
await as('mark', `update tasks set status = 'in_progress' where id = $1`, [kt.id]);
ok(await sumLeads() === before, 'unticking takes the 15 back off');
await as('mark', `update tasks set status = 'done' where id = $1`, [kt.id]);
await as('mark', `update tasks set title = 'Add 15 new leads (done)' where id = $1`, [kt.id]);
ok(await sumLeads() === before + 15 && (await as('kern', `select count(*)::int n from metric_actuals where task_id = $1`, [kt.id])).rows[0].n === 1, 're-ticking and editing never double-counts');
await as('kern', `update tasks set metric_value = 12 where id = $1`, [kt.id]);
ok(await sumLeads() === before + 12, 'admin correcting the amount updates the KPI');
const kLog = (await as('kern', `select summary from activity_log where entity = 'actual' order by id desc limit 1`)).rows[0].summary;
ok(kLog.includes('from task'), `activity log says why: "${kLog}"`);
await as('kern', `delete from tasks where id = $1`, [kt.id]);
ok(await sumLeads() === before, 'deleting the task removes its contribution');

console.log('Ask-how-many KPI tasks');
const sentMetric = (await db.query(`select id from metrics where name = 'Emails sent'`)).rows[0].id;
const sumSent = async () => Number((await as('kern', `select coalesce(sum(value), 0) s from metric_actuals where metric_id = $1`, [sentMetric])).rows[0].s);
ok(!!(await fails('mark', `insert into tasks (department_id, title, metric_id, metric_ask) values ($1, 'x', $2, true)`, [D.lg, sentMetric])) || (await as('mark', `select metric_ask from tasks where title = 'x'`)).rows.every((r) => !r.metric_ask), 'heads cannot create ask-tasks');
const ask = (await as('kern', `insert into tasks (department_id, title, assigned_to, metric_id, metric_ask) values ($1, 'Send outreach batch', $2, $3, true) returning *`, [D.lg, ids.mark, sentMetric])).rows[0];
ok(ask.metric_ask === true && ask.metric_value === null, 'admin creates an ask-task with no suggested amount');
ok(!!(await fails('mark', `update tasks set status = 'done' where id = $1`, [ask.id])), 'ticking an ask-task without a number is refused');
ok((await as('mark', `update tasks set metric_reported = 99 where id = $1 returning metric_reported`, [ask.id])).rows[0].metric_reported === null, 'heads cannot set the number without ticking');
const s0 = await sumSent();
await as('mark', `update tasks set status = 'done', metric_reported = 47 where id = $1`, [ask.id]);
const c2 = (await as('kern', `select value, entered_by from metric_actuals where task_id = $1`, [ask.id])).rows[0];
ok(Number(c2.value) === 47 && c2.entered_by === ids.mark && await sumSent() === s0 + 47, 'ticking with "47" adds 47 emails, credited to Mark');
ok(Number((await as('mark', `update tasks set metric_reported = 500 where id = $1 returning metric_reported`, [ask.id])).rows[0].metric_reported) === 47, 'heads cannot change the number after ticking');
await as('mark', `update tasks set status = 'in_progress' where id = $1`, [ask.id]);
ok(await sumSent() === s0 && (await as('kern', `select metric_reported from tasks where id = $1`, [ask.id])).rows[0].metric_reported === null, 'unticking removes the 47 and clears the number');
await as('mark', `update tasks set status = 'done', metric_reported = 52 where id = $1`, [ask.id]);
ok(await sumSent() === s0 + 52, 're-ticking with a corrected number (52) counts only 52');
await as('kern', `update tasks set metric_reported = 50 where id = $1`, [ask.id]);
ok(await sumSent() === s0 + 50, 'admin can correct the number afterwards (50)');
const sug = (await as('kern', `insert into tasks (department_id, title, metric_id, metric_ask, metric_value) values ($1, 'Follow-ups', $2, true, 20) returning id`, [D.lg, sentMetric])).rows[0];
await as('mark', `update tasks set status = 'done' where id = $1`, [sug.id]);
ok(await sumSent() === s0 + 70, 'with a suggested amount (20), ticking without a number uses the suggestion');

console.log('Daily recurring tasks');
await as('kern', `insert into task_templates (department_id, title, default_assignee, recurrence, metric_id, metric_value) select $1, 'Update lead tracker', $2, 'weekdays', id, 3 from metrics where name = 'Leads moved to next stage'`, [D.lg, ids.mark]);
await as('kern', `insert into task_templates (department_id, title, recurrence, days_of_week) values ($1, 'Monday lead push', 'specific_days', '{1}')`, [D.lg]);
await as('kern', `insert into task_templates (department_id, title, recurrence) values ($1, 'Check Slack', 'daily')`, [D.aca]);
await as('kern', `insert into task_templates (department_id, title, recurrence, metric_id, metric_ask) select $1, 'Send outreach batch', 'weekdays', id, true from metrics where name = 'Emails sent'`, [D.lg]);
ok(!!(await fails('mark', `insert into task_templates (department_id, title) values ($1, 'x')`, [D.lg])), 'heads cannot create templates');
ok(!!(await fails('mark', `select generate_daily_tasks('2026-12-07')`)), 'heads cannot call the generator directly');
await db.exec(`reset role`);
const mon = (await db.query(`select generate_daily_tasks('2026-12-07') n`)).rows[0].n; // Monday
const again = (await db.query(`select generate_daily_tasks('2026-12-07') n`)).rows[0].n;
const sat = (await db.query(`select generate_daily_tasks('2026-12-05') n`)).rows[0].n; // Saturday
ok(mon === 4 && again === 0, `Monday creates 4 tasks, running again creates ${again} (no duplicates)`);
ok((await db.query(`select metric_ask from tasks where title = 'Send outreach batch' and for_date = '2026-12-07'`)).rows[0].metric_ask === true, 'generated task keeps "ask how many"');
ok(sat === 1, 'Saturday creates only the daily (not weekday / Monday) task');
const gen = (await db.query(`select * from tasks where title = 'Update lead tracker' and for_date = '2026-12-07'`)).rows[0];
ok(gen.assigned_to === ids.mark && gen.due_date && gen.created_by === null, 'generated task gets default assignee, due date and no creator');
ok(gen.metric_id !== null && Number(gen.metric_value) === 3, 'generated task keeps the template\'s KPI link (+3)');
const forged = (await as('mark', `insert into tasks (department_id, title, template_id, for_date) select $1, 'fake', id, '2026-12-08' from task_templates limit 1 returning template_id`, [D.lg])).rows[0];
ok(forged.template_id === null, 'clients cannot create fake template instances');
const n1 = (await as('carol', `select ensure_today_tasks() n`)).rows[0].n;
const n2 = (await as('carol', `select ensure_today_tasks() n`)).rows[0].n;
ok(n2 === 0, `ensure_today_tasks is idempotent (first ${n1}, then ${n2})`);
ok((await as('stranger', `select ensure_today_tasks() n`)).rows[0].n >= 0, 'ensure_today_tasks is harmless for users with no departments');

console.log('Add-on: hand-offs, owner tags, shared inbox');
const leadsId = (await db.query(`select id from metrics where name = 'New leads added'`)).rows[0].id;
const ha = (await as('kern', `insert into tasks (department_id, title, assigned_to) values ($1, 'Film raw footage', $2) returning id`, [D.mkt, ids.kai])).rows[0];
const hb = (await as('kern', `insert into tasks (department_id, title, assigned_to, linked_task_id) values ($1, 'Approve the reel', $2, $3) returning id`, [D.mkt, ids.kern, ha.id])).rows[0];
ok((await as('kern', `select linked_task_id from tasks where id = $1`, [ha.id])).rows[0].linked_task_id === hb.id, 'hand-off: linking the second task links both ways');
ok((await as('kern', `select count(*)::int n from activity_log where entity = 'task' and action = 'edited' and entity_id = $1`, [ha.id])).rows[0].n === 0, 'linking adds no "edited" noise to the activity log');
await as('kai', `update tasks set status = 'done' where id = $1`, [ha.id]);
ok((await as('kern', `select status from tasks where id = $1`, [hb.id])).rows[0].status === 'todo', 'each side of a hand-off is tracked separately');
const fake = (await as('mark', `insert into tasks (department_id, title, linked_task_id) values ($1, 'x', $2) returning linked_task_id`, [D.lg, ha.id])).rows[0];
ok(fake.linked_task_id === null, 'only Kern links hand-off tasks');
const kt2 = (await as('kern', `insert into tasks (department_id, title, assigned_to, metric_id, metric_value) values ($1, 'Add leads', $2, $3, 5) returning id`, [D.lg, ids.mark, leadsId])).rows[0];
await as('mark', `update tasks set status = 'done' where id = $1`, [kt2.id]);
ok(Number((await as('kern', `select value from metric_actuals where task_id = $1`, [kt2.id])).rows[0].value) === 5, 'KPI-linked tasks still count after the add-on');

const tagged = (await as('kern', `insert into tasks (department_id, title) values ($1, '[Mark] Call back Acme') returning assigned_to`, [D.lg])).rows[0];
ok(tagged.assigned_to === ids.mark, 'owner tag "[Mark] …" sets the owner');
const tagOther = (await as('kern', `insert into tasks (department_id, title) values ($1, '[Kai] Not her department') returning assigned_to`, [D.lg])).rows[0];
ok(tagOther.assigned_to === null, 'owner tag ignored for someone outside the department');

await as('kern', `insert into task_templates (department_id, title, default_assignee, recurrence) values ($1, 'Mark daily find', $2, 'weekdays')`, [D.lg, ids.mark]);
await as('kern', `insert into task_templates (department_id, title, default_assignee, recurrence, linked_template_id) select $1, 'Kern daily review', $2, 'weekdays', id from task_templates where title = 'Mark daily find'`, [D.lg, ids.kern]);
await db.exec(`reset role`);
await db.query(`select generate_daily_tasks('2026-12-08')`);
const pair = (await db.query(`select title, (select title from tasks x where x.id = t.linked_task_id) partner from tasks t where for_date = '2026-12-08' and title in ('Mark daily find', 'Kern daily review') order by title`)).rows;
ok(pair.length === 2 && pair[0].partner === 'Mark daily find' && pair[1].partner === 'Kern daily review', 'daily generator creates linked hand-off pairs');
ok((await db.query(`select count(*)::int n from activity_log where entity = 'task' and summary in ('Mark daily find', 'Kern daily review')`)).rows[0].n === 0, 'linking generated pairs adds no activity-log noise');
const seedT = (await db.query(`select count(*)::int n, bool_or(active) any_active from task_templates where title in ('Qualify new leads', 'Complete student check-ins', 'Review and polish today''s drafts')`)).rows[0];
ok(seedT.n === 3 && seedT.any_active === false, 'starter templates are added paused');
ok((await db.query(`select count(*)::int n from metrics where name in ('Leads qualified', 'Sessions held', 'Warm replies handled within 24h')`)).rows[0].n === 3, 'suggested KPIs added');
ok((await db.query(`select count(*)::int n from metrics where name ilike 'Calls booked'`)).rows[0].n === 1, 'existing KPIs are not duplicated (Calls booked)');
ok((await db.query(`select count(*)::int n from information_schema.columns where table_schema = 'public' and column_name in ('kind', 'owner_type', 'source_type', 'actor_type')`)).rows[0].n === 0, 'no AI / Staff-vs-AI columns exist');

await as('kern', `insert into inbox_activity (date, mailbox, label, item_count) values ('2026-12-04', 'hello', 'Staff-MG', 12), ('2026-12-04', 'support', 'Assigned/Carol', 5), ('2026-12-04', 'support', 'Staff-CDJ', 2)`);
const inbox = Object.fromEntries((await as('kern', `select label, owner_id, department_id from inbox_activity`)).rows.map((r) => [r.label, r]));
ok(inbox['Staff-MG'].owner_id === ids.mark && inbox['Staff-MG'].department_id === D.lg, 'inbox label Staff-MG → Mark, Lead Generation');
ok(inbox['Assigned/Carol'].owner_id === ids.carol && inbox['Assigned/Carol'].department_id === D.aca, 'inbox label Assigned/Carol → Carol, Academy Coaching');
ok(inbox['Staff-CDJ'].owner_id === ids.carol, 'all-initials label Staff-CDJ → Carol');
const markInbox = (await as('mark', `select label from inbox_activity order by label`)).rows.map((r) => r.label);
ok(JSON.stringify(markInbox) === '["Staff-MG"]', 'Mark sees only inbox counts for his departments');
ok(!!(await fails('mark', `insert into inbox_activity (date, mailbox, label, item_count) values ('2026-12-04', 'hello', 'Staff-MG', 99)`)), 'only Kern enters inbox counts');

console.log('Role names');
const roleOf = async (who) => (await db.query(`select p.role, r.name from profiles p left join role_names r on r.id = p.role_name_id where p.id = $1`, [ids[who]])).rows[0];
ok((await roleOf('kern')).name === 'Admin' && (await roleOf('mark')).name === 'Department head', 'everyone starts with Admin / Department head');
ok(!!(await fails('mark', `insert into role_names (name, access) values ('Boss', 'admin')`)), 'heads cannot create role names');
ok((await db.query(`select string_agg(name, ', ' order by sort_order) n from role_names`)).rows[0].n === 'Admin, Department head, Marketing Head, Academy Coach, Lead Generation Specialist', 'starting roles include Marketing Head, Academy Coach, Lead Generation Specialist');
for (const [who, rn] of [['kai', 'Marketing Head'], ['carol', 'Academy Coach'], ['mark', 'Lead Generation Specialist']]) {
  await as('kern', `update profiles set role_name_id = (select id from role_names where name = $2) where id = $1`, [ids[who], rn]);
}
ok((await roleOf('kai')).name === 'Marketing Head' && (await roleOf('carol')).name === 'Academy Coach' && (await roleOf('mark')).name === 'Lead Generation Specialist' && (await roleOf('mark')).role === 'head', 'Kai, Carol and Mark get their roles with own-department access');
await as('kern', `insert into role_names (name, access, sort_order) values ('Team Lead', 'head', 6), ('Co-founder', 'admin', 7)`);
ok(!!(await fails('kern', `insert into role_names (name, access) values ('team lead ', 'head')`)), 'role names must be unique');
await as('kern', `update profiles set role_name_id = (select id from role_names where name = 'Team Lead') where id = $1`, [ids.mark]);
let r = await roleOf('mark');
ok(r.name === 'Team Lead' && r.role === 'head', 'Mark becomes "Team Lead" with own-department access');
ok(JSON.stringify(await slugs('mark')) === '["lead-generation"]', 'Mark still sees only Lead Generation');
await as('kern', `update profiles set role_name_id = (select id from role_names where name = 'Co-founder') where id = $1`, [ids.carol]);
ok((await roleOf('carol')).role === 'admin' && (await slugs('carol')).length === 3, 'a full-access role ("Co-founder") gives Carol full access');
await as('kern', `update role_names set access = 'head' where name = 'Co-founder'`);
ok((await roleOf('carol')).role === 'head' && JSON.stringify(await slugs('carol')) === '["academy-coaching"]', 'changing the role to own-departments takes Carol back to her department only');
await as('kern', `update role_names set name = 'Team Member' where name = 'Department head'`);
await as('kern', `update role_names set name = 'Marketing Lead' where name = 'Marketing Head'`);
ok((await roleOf('kai')).name === 'Marketing Lead' && (await roleOf('kai')).role === 'head', 'renaming a role keeps everyone on it');
ok(!!(await fails('kern', `delete from role_names where name = 'Team Lead'`)), 'a role still assigned to someone cannot be deleted');
ok(!!(await fails('kern', `update profiles set role_name_id = (select id from role_names where name = 'Team Lead') where id = $1`, [ids.kern])), 'Kern cannot remove the last full-access person');
ok(!!(await fails('kern', `update role_names set access = 'head' where name = 'Admin'`)), 'the last full-access role cannot be downgraded');
await db.exec(`reset role`);
await db.query(`insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000aa', 'new@example.com')`);
ok((await db.query(`select r.name from profiles p join role_names r on r.id = p.role_name_id where p.email = 'new@example.com'`)).rows[0].name === 'Team Member', 'new sign-ins get the first own-departments role');

console.log('Mandatory calendar sync');
await db.exec(`reset role`);
await db.query(`update profiles set role_name_id = (select id from role_names where name = 'Admin') where id = $1`, [ids.kern]);
await db.query(`insert into calendar_secrets (user_id, refresh_token) values ($1, 'secret-token')`, [ids.mark]);
await db.query(`insert into calendar_events (user_id, google_event_id, calendar_id, title, start_date) values ($1, 'ev1', 'primary', 'Discovery call', current_date), ($2, 'ev2', 'primary', 'Coaching', current_date)`, [ids.mark, ids.carol]);
ok(JSON.stringify((await as('mark', `select title from calendar_events`)).rows.map((r) => r.title)) === '["Discovery call"]', 'Mark sees only his own calendar events');
ok((await as('kern', `select count(*)::int n from calendar_events`)).rows[0].n === 2, 'Kern sees everyone\'s calendar events');
ok((await as('mark', `select * from calendar_secrets`)).rows.length === 0 && (await as('kern', `select * from calendar_secrets`)).rows.length === 0, 'Google tokens are unreadable from the app, even by Kern');
ok(!!(await fails('mark', `insert into calendar_connections (user_id) values ($1)`, [ids.mark])), 'heads cannot fake a connection');
ok((await as('mark', `select status from calendar_connections`)).rows.length === 1, 'Mark can see his own connection status');
await db.exec(`reset role`);
await db.query(`update calendar_connections set status = 'revoked' where user_id = $1`, [ids.mark]);
ok((await slugs('mark')).length === 0, 'with his calendar disconnected, Mark sees no departments');
ok(!!(await fails('mark', `insert into tasks (department_id, title) values ($1, 'x')`, [D.lg])), '…and cannot add tasks');
ok((await as('mark', `select count(*)::int n from tasks`)).rows[0].n === 0, '…or read tasks');
ok((await as('mark', `select id from profiles where id = $1`, [ids.mark])).rows.length === 1, '…but can still load his own profile (to see the connect screen)');
ok((await db.query(`select action from activity_log where entity = 'calendar' order by id desc limit 1`)).rows[0].action === 'lost', 'losing the connection is logged');
await db.query(`update calendar_connections set status = 'connected' where user_id = $1`, [ids.mark]);
ok(JSON.stringify(await slugs('mark')) === '["lead-generation"]', 'reconnecting restores access');
await db.query(`delete from calendar_connections where user_id = $1`, [ids.kern]);
ok((await slugs('kern')).length === 3, 'Kern (full access) is never blocked, even without a calendar');
const evTask = (await as('kern', `insert into tasks (department_id, title, calendar_event_id) values ($1, '[Mark] Call Acme', 'gev-1') returning id`, [D.lg])).rows[0];
ok(!!(await fails('kern', `insert into tasks (department_id, title, calendar_event_id) values ($1, 'dup', 'gev-1')`, [D.lg])) && !!evTask, 'each calendar event makes at most one task');

console.log('Social Analytics');
await db.exec(`reset role`);
// Start from a known state: Kai heads Marketing with a connected calendar; Mark heads Lead Generation.
await db.query(`update profiles set role = 'head', active = true where id in ($1, $2)`, [ids.kai, ids.mark]);
await db.query(`insert into department_heads (department_id, user_id) values ($1, $2) on conflict do nothing`, [D.mkt, ids.kai]);
await db.query(`insert into calendar_connections (user_id, google_email, calendar_confirmed) values ($1, 'kai@g', true)
                on conflict (user_id) do update set status = 'connected'`, [ids.kai]);
const acct = async (p) => (await db.query(`select id from social_accounts where platform = $1`, [p])).rows[0].id;
const FB = await acct('facebook'), IG = await acct('instagram');
ok((await as('kai', `select platform, status from social_accounts order by sort_order`)).rows.map((r) => `${r.platform}:${r.status}`).join(',')
  === 'facebook:not_connected,instagram:not_connected,linkedin:pending_approval,tiktok:pending_approval', 'four accounts; LinkedIn and TikTok start as waiting for approval');
ok((await as('mark', `select count(*)::int n from social_accounts`)).rows[0].n === 0, 'Mark (not Marketing) cannot see Social Analytics');
ok(!!(await fails('mark', `insert into social_leads (date, platform, lead_name_or_company) values (current_date, 'facebook', 'x')`)), 'Mark cannot add leads');
ok((await as('kern', `select count(*)::int n from social_accounts`)).rows[0].n === 4, 'Kern sees all accounts');

await as('kai', `insert into social_daily_metrics (account_id, date, followers, reach, views, engagements, source) values ($1, '2026-12-07', 1200, 900, 2400, 130, 'manual')`, [FB]);
const m1 = (await db.query(`select entered_by, superseded from social_daily_metrics where account_id = $1 and source = 'manual'`, [FB])).rows[0];
ok(m1.entered_by === ids.kai && m1.superseded === false, 'manual weekly numbers record who entered them');
ok(!!(await fails('kai', `insert into social_daily_metrics (account_id, date, followers, source) values ($1, '2026-12-08', 5, 'api')`, [FB])), 'people cannot write rows marked as API data');
ok((await fails('kai', `update social_accounts set status = 'connected' where id = $1`, [FB])) === 'no-rows', 'Kai cannot change a connection status');
// The server (service role) writes API data for the same date: the manual row is kept but superseded.
await db.query(`insert into social_daily_metrics (account_id, date, followers, reach, source) values ($1, '2026-12-07', 1210, 950, 'api')`, [FB]);
const rows = (await db.query(`select source, superseded from social_daily_metrics where account_id = $1 and date = '2026-12-07' order by source`, [FB])).rows;
ok(rows.length === 2 && rows.find((r) => r.source === 'api').superseded === false && rows.find((r) => r.source === 'manual').superseded === true, 'API data wins: the manual row for that date is kept but marked superseded');
await as('kai', `insert into social_daily_metrics (account_id, date, followers, source) values ($1, '2026-12-07', 1, 'csv')`, [FB]);
ok((await db.query(`select superseded from social_daily_metrics where account_id = $1 and source = 'csv'`, [FB])).rows[0].superseded === true, 'a CSV row added after API data arrives superseded');
ok(!!(await fails('kern', `insert into social_daily_metrics (account_id, date, source) values ($1, '2026-12-07', 'manual')`, [FB])), 'one row per account, date and source (re-entering updates instead of duplicating)');
ok((await fails('kai', `delete from social_daily_metrics where source = 'api'`)) === 'no-rows', 'people cannot delete API data');

await db.query(`insert into social_posts (account_id, external_post_id, posted_at, caption_excerpt, source) values ($1, 'ig-1', now(), 'From the API', 'api')`, [IG]);
await as('kai', `update social_posts set owner = 'Sierra', caption_excerpt = 'edited' where external_post_id = 'ig-1'`);
const p1 = (await db.query(`select owner, caption_excerpt from social_posts where external_post_id = 'ig-1'`)).rows[0];
ok(p1.owner === 'Sierra' && p1.caption_excerpt === 'From the API', 'the owner of an API post can be set, but what the platform reported cannot be edited');
await as('kai', `insert into social_posts (account_id, posted_at, caption_excerpt, owner) values ($1, now(), 'Manual reel', 'Alec')`, [IG]);
ok((await as('kai', `select count(*)::int n from social_posts`)).rows[0].n === 2, 'Kai can add posts by hand');
await as('kai', `insert into social_responses (account_id, channel, received_at, first_reply_at, replied_by) values ($1, 'dm', now() - interval '5 hours', now(), 'Kai')`, [IG]);
ok(!!(await fails('kai', `insert into social_responses (account_id, channel, received_at, first_reply_at) values ($1, 'dm', now(), now() - interval '1 hour')`, [IG])), 'a reply cannot be logged before the message arrived');
await as('kai', `insert into social_leads (date, platform, lead_name_or_company, utm_source) values (current_date, 'linkedin_kern_personal', 'Acme Corp', 'linkedin')`);
ok((await as('kern', `select entered_by from social_leads`)).rows[0].entered_by === ids.kai, 'leads record who logged them; Kern sees them');
ok((await db.query(`select count(*)::int n from activity_log where entity in ('social', 'lead', 'post')`)).rows[0].n >= 3, 'manual entries appear in the activity log');
ok((await as('kern', `select count(*)::int n from social_secrets`)).rows[0].n === 0 && (await db.query(`select count(*)::int n from pg_policies where tablename = 'social_secrets'`)).rows[0].n === 0, 'platform tokens table has no access rules, so only the server can read it');
await db.query(`update calendar_connections set status = 'revoked' where user_id = $1`, [ids.kai]);
ok((await as('kai', `select count(*)::int n from social_leads`)).rows[0].n === 0, 'like the rest of Marketing, Kai needs her calendar connected to see it');
await db.query(`update calendar_connections set status = 'connected' where user_id = $1`, [ids.kai]);

// --- VA Academy Lesson Plan (0009) ---
await as('carol', `insert into academy_lessons (lesson_id, status) values ('AB-01', 'Drafting')`);
const lp1 = (await as('kern', `select status, owner, updated_by from academy_lessons where lesson_id = 'AB-01'`)).rows[0];
ok(lp1.status === 'Drafting' && lp1.owner === 'Carol' && lp1.updated_by === ids.carol, 'Carol (Academy head) saves a lesson status; Kern sees it, with who changed it');
await as('carol', `insert into academy_lessons (lesson_id, status, notes) values ('AB-01', 'In Review', 'Record on Monday') on conflict (lesson_id) do update set status = excluded.status, notes = excluded.notes`);
ok((await as('carol', `select status from academy_lessons where lesson_id = 'AB-01'`)).rows[0].status === 'In Review', 'saving again updates the same lesson');
ok((await as('kai', `select count(*)::int n from academy_lessons`)).rows[0].n === 0, 'other department heads cannot see the lesson plan');
ok(!!(await fails('kai', `insert into academy_lessons (lesson_id, status) values ('AB-02', 'Drafting')`)), 'other department heads cannot change it');
ok(!!(await fails('carol', `insert into academy_lessons (lesson_id, status) values ('AB-03', 'Done')`)), 'only the four statuses are allowed');
ok(!!(await fails('carol', `insert into academy_lessons (lesson_id, asset_url) values ('AB-04', 'javascript:alert(1)')`)), 'asset links must be web links');
await as('carol', `insert into academy_lessons (lesson_id, custom) values ('AB-12', '{"title":"Bot practice recap","objective":"Review all bots","sectionId":"ai-bots","stage":"Start Here","format":"Video","audience":"Beginner"}')`);
await as('carol', `update academy_lessons set custom = '{"title":"x","objective":"y"}', status = 'Drafting' where lesson_id = 'AB-12'`);
ok((await as('carol', `select custom->>'title' t from academy_lessons where lesson_id = 'AB-12'`)).rows[0].t === 'Bot practice recap', 'an added lesson keeps its content when its status changes');
ok((await fails('carol', `delete from academy_lessons where lesson_id = 'AB-12'`)) === 'no-rows', 'only Kern can delete lesson rows');
// --- Editing whole lessons (0010) ---
const lc = `{"title":"Meet your AI coach v2","objective":"Use a free AI chat as a practice partner","stage":"Start Here","format":"Video","audience":"Beginner","outline":[]}`;
await as('carol', `update academy_lessons set content = '${lc}' where lesson_id = 'AB-01'`);
ok((await as('kern', `select content->>'title' t, status from academy_lessons where lesson_id = 'AB-01'`)).rows[0].t === 'Meet your AI coach v2', 'Carol saves an edited lesson; Kern sees it');
ok(!!(await fails('carol', `update academy_lessons set content = '{"title":"","objective":"x","stage":"Start Here","format":"Video","audience":"Beginner"}' where lesson_id = 'AB-01'`)), 'an edited lesson needs a title');
ok(!!(await fails('carol', `update academy_lessons set content = '{"title":"x","objective":"y","stage":"Someday","format":"Video","audience":"Beginner"}' where lesson_id = 'AB-01'`)), 'edited stage, format and audience must be from the lists');
ok(!!(await fails('kai', `insert into academy_lessons (lesson_id, content) values ('AB-05', '${lc}')`)), 'other department heads cannot edit lessons');
await as('carol', `update academy_lessons set content = '${lc.replace('v2', 'v3')}' where lesson_id = 'AB-12'`);
ok((await as('carol', `select custom->>'title' c, content->>'title' t from academy_lessons where lesson_id = 'AB-12'`)).rows[0].t === 'Meet your AI coach v3', 'added lessons can be edited too');
await as('carol', `update academy_lessons set content = null where lesson_id = 'AB-01'`);
const lpLog = (await db.query(`select action, summary from activity_log where entity = 'lesson' order by id`)).rows;
ok(lpLog.some((r) => r.action === 'created' && /AB-12 · Bot practice recap/.test(r.summary)) && lpLog.some((r) => /AB-01: status in review, notes/.test(r.summary)), 'lesson changes appear in the Academy activity log');
ok(lpLog.some((r) => r.summary === 'AB-01: content edited') && lpLog.some((r) => r.summary === 'AB-01: content restored'), 'edits and restores appear in the activity log');

// Loaded here, not at the top: the KPI checks above type numbers in by hand, and from here on the database counts the Lead Generation KPIs itself.
await db.exec(readFileSync(new URL('0015_lead_kpis.sql', root), 'utf8'));

console.log('Leads (0011, 0012)');
const lead = async (who, cols) => (await as(who, `insert into leads (${Object.keys(cols).join(', ')}) values (${Object.keys(cols).map((_, i) => `$${i + 1}`).join(', ')}) returning *`, Object.values(cols))).rows[0];
const ana = await lead('mark', { name: ' Ana Cole ', company: 'Cole Realty', email: ' Ana@Cole.EXAMPLE ', phone: '', created_at: '2026-05-10T04:00:00Z', created_by: ids.kern });
ok(ana.name === 'Ana Cole' && ana.email === 'ana@cole.example' && ana.phone === null && ana.status === 'New' && ana.created_by === ids.mark, 'the Lead Generation head adds a lead; the database tidies it and records who');
ok(ana.created_at.toISOString() === '2026-05-10T04:00:00.000Z' && (await lead('kern', { name: 'Future', created_at: '2999-01-01' })).created_at < new Date(Date.now() + 60000), 'an imported lead keeps its first day, but not one in the future');
for (const who of ['carol', 'stranger']) ok((await as(who, `select count(*)::int n from leads`)).rows[0].n === 0 && !!(await fails(who, `insert into leads (name) values ('x')`)) && (await fails(who, `update leads set name = 'x'`)) === 'no-rows' && (await fails(who, `delete from leads`)) === 'no-rows', `${who} can’t see, add, change or delete leads`);
ok((await as('carol', `select lead_counts() c`)).rows[0].c.overdue === 0 && (await as('carol', `select lead_keys_taken(array['ana@cole.example']) k`)).rows[0].k.length === 0 && !!(await refused('carol', `select lead_log($1, 'note', 'x', 'New', null, 'New', null)`, [ana.id])), 'nor learn anything through the page’s functions');
ok(!!(await fails('mark', `update leads set status = 'Won' where id = $1`, [ana.id])) && !!(await fails('mark', `insert into leads (name) values ('  ')`)), 'only the nine statuses are allowed, and a lead needs a name');
await as('mark', `update leads set status = 'Contacted - Email', created_at = now(), created_by = null where id = $1`, [ana.id]);
const ana2 = (await as('mark', `select *, first_contact = today_manila() today from leads where id = $1`, [ana.id])).rows[0];
ok(ana2.today && ana2.created_by === ids.mark && +ana2.created_at === +ana.created_at, 'moving to Contacted fills in the first contact date; who added it and when can’t be changed');
await as('mark', `select lead_log($1, 'reply', ' Wants a call ', 'Replied', today_manila() - 1, 'Contacted - Email', null)`, [ana.id]);
const ev = (await as('kern', `select * from lead_events where lead_id = $1 order by created_at, activity desc`, [ana.id])).rows;
ok(ev.length === 3 && ev.filter((e) => e.activity === 'status').map((e) => `${e.from_status}>${e.to_status}`).join() === 'New>Contacted - Email,Contacted - Email>Replied' && ev.find((e) => e.activity === 'reply').body === 'Wants a call' && ev.every((e) => e.user_id === ids.mark), 'every status change and logged reply is in the history, with who');
ok(!!(await refused('mark', `select lead_log($1, 'note', 'x', 'Won', null, 'Replied', today_manila() - 1)`, [ana.id])) && (await as('mark', `select count(*)::int n from lead_events where lead_id = $1`, [ana.id])).rows[0].n === 3, 'if moving the lead fails, the activity isn’t saved either');
ok(!!(await fails('mark', `insert into lead_events (lead_id, activity) values ($1, 'status')`, [ana.id])) && (await fails('mark', `delete from lead_events where activity = 'status'`)) === 'no-rows' && (await fails('mark', `update lead_events set body = 'x'`)) === 'no-rows', 'status history can’t be made up, changed or removed');
for (const [seen, due] of [['Contacted - Email', 'today_manila() - 1'], ['Replied', 'null']]) ok(/has changed/.test(await refused('kern', `select lead_log($1, 'note', 'old page', 'New', null, '${seen}', ${due})`, [ana.id])), `a page opened before the ${due === 'null' ? 'follow-up' : 'status'} changed can’t undo it`);
ok((await as('mark', `select status, next_follow_up = today_manila() - 1 as due, (select count(*)::int from lead_events where lead_id = $1) n from leads where id = $1`, [ana.id])).rows.every((r) => r.status === 'Replied' && r.due && r.n === 3), 'and nothing of it is saved');
await as('kern', `select lead_log($1, 'note', 'From Kern', 'Replied', null, 'Replied', today_manila() - 1)`, [ana.id]);
ok((await fails('mark', `delete from lead_events where body = 'From Kern'`)) === 'no-rows' && (await as('kern', `delete from lead_events where body = 'From Kern'`)).affectedRows === 1, 'a head can’t remove someone else’s entry');
const cnts = async (who) => (await as(who, `select lead_counts() c`)).rows[0].c;
await as('mark', `update leads set next_follow_up = today_manila() - 1 where id = $1`, [ana.id]);
const c1 = await cnts('mark'); await as('mark', `update leads set status = 'Closed' where id = $1`, [ana.id]);
ok(c1.overdue === 1 && c1.statuses.Replied === 1 && c1.missing === 1 && (await cnts('mark')).overdue === 0, 'counts: a late follow-up counts only while the lead is open');
ok((await as('mark', `select lead_keys_taken(array['ana@cole.example', 'future|', 'nobody@x.example']) k`)).rows[0].k.sort().join() === 'ana@cole.example,future|', 'leads that are already here are found by email, or by name and company');
await as('mark', `insert into leads (name) select 'Bulk ' || i from generate_series(1, 300) i`);
await as('mark', `update leads set status = 'Not Interested', owner = $1 where name like 'Bulk %'`, [ids.mark]);
await as('mark', `update leads set notes = 'x' where name like 'Bulk %'`);
await as('mark', `delete from leads where name = 'Bulk 1'`);
ok((await cnts('mark')).owners.join() === ids.mark && (await cnts('carol')).owners.length === 0, 'the page learns who has leads, and only the people of Lead Generation do');
const ll = (await db.query(`select action, entity, summary from activity_log where entity in ('a lead', 'leads') order by id`)).rows.map((r) => `${r.action} ${r.entity}: ${r.summary}`);
ok(ll[0] === 'insert a lead: Ana Cole · Cole Realty' && ll.includes('update a lead: Ana Cole · Cole Realty, status Contacted - Email') && ll.slice(-3).join(' | ') === 'insert leads: 300 leads | update leads: 300 leads, status Not Interested, assigned | delete a lead: Bulk 1', 'the activity log gets one entry per action, even for 300 leads');

console.log('Campaigns (0013)');
const q1 = async (who, sql, args = []) => (await as(who, sql, args)).rows[0];
const step = (day, channel = 'email') => ({ day, channel, subject: channel === 'email' ? `S${day}` : '', body: `B${day}` });
const camp = async (name, steps, per_day = 12) => (await q1('mark', `insert into campaigns (name, steps, per_day, state) values ($1, $2, $3, 'running') returning *`, [name, JSON.stringify(steps), per_day]));
const cadd = async (c, ls, who = 'mark') => (await q1(who, `select campaign_add($1, $2) r`, [c.id, ls.map((l) => l.id)])).r;
const go = (c, state = 'running') => as('mark', `update campaigns set state = $2 where id = $1`, [c.id, state]);
const todo = async (c) => (await as('mark', `select * from campaign_today() where campaign_id = $1`, [c.id])).rows;
const place = async (c, l) => q1('mark', `select *, due - today_manila() as days from campaign_leads where campaign_id = $1 and lead_id = $2`, [c.id, l.id]);
const did = (c, l, n, sent = true) => refused('mark', `select campaign_step($1, $2, $3, $4)`, [c.id, l.id, n, sent]);
ok((await q1('mark', `select count(*)::int n from lead_templates where name not like 'Nurture%'`)).n === 5 && (await q1('mark', `select footer from campaign_settings`)).footer === '', 'the five approved emails are there, and the footer waits to be filled in');
const c0 = await camp('Plan', [step(1), step(3), step(7), step(14)], 2);
ok(c0.state === 'draft' && c0.created_by === ids.mark, 'a new campaign is always a draft, with who made it');
for (const [bad, why] of [[[], 'no steps'], [[step(2)], 'not starting on day 1'], [[step(1), step(1)], 'two steps on a day'], [[{ ...step(1), subject: ' ' }], 'an email without a subject'], [[{ ...step(1), body: '' }], 'an empty message'], [[step(1, 'fax')], 'an unknown way to contact']])
  ok(!!(await fails('mark', `insert into campaigns (name, steps) values ('x', $1)`, [JSON.stringify(bad)])), `a campaign with ${why} is refused`);
const P = []; for (const [n, x] of [['a'], ['b', { priority: 'High' }], ['c'], ['d'], ['nomail', { email: '' }], ['replied', { status: 'Replied' }], ['twin', { email: 'a@p.example' }]]) P.push(await lead('mark', { name: `P ${n}`, email: `${n}@p.example`, ...x }));
const [pa, pb, pc, pd] = P;
await as('mark', `insert into lead_blocks (key, label) values (' C@p.example ', 'P c')`);
ok((await q1('mark', `select do_not_contact d from leads where id = $1`, [pc.id])).d, 'do not contact marks the lead');
ok(JSON.stringify(Object.entries(await cadd(c0, P)).sort()) === JSON.stringify([['added', 3], ['blocked', 1], ['here', 1], ['no_email', 1], ['status', 1]]), 'adding leaves out: do not contact, no email, already replied, and a second lead with the same email');
ok((await cadd(c0, [pa])).here === 1 && (await todo(c0)).length === 0, 'nobody is added twice, and a draft has nothing to do');
const other = await camp('Other', [step(1)]);
ok((await cadd(other, [pa, P[6]])).busy === 2, 'nobody is in two campaigns at once, also not as a second lead with the same email');
await go(c0);
ok((await todo(c0)).map((r) => r.name).join() === 'P b,P a', 'today: only the new leads for one day, high priority first');
ok(!(await did(c0, pb, 1)) && /already done/.test(await did(c0, pb, 1)), 'a step counts once, even when two people press it');
const pb1 = await place(c0, pb), pbl = await q1('mark', `select status, first_contact = today_manila() fc, next_follow_up - today_manila() nf, (select string_agg(coalesce(body, to_status), '|' order by activity) from lead_events where lead_id = $1) ev from leads where id = $1`, [pb.id]);
ok(pb1.step === 2 && pb1.days === 2 && pb1.sent === 1 && pbl.status === 'Contacted - Email' && pbl.fc && pbl.nf === 2 && pbl.ev === 'Plan, step 1 of 4: S1|Contacted - Email', 'sending moves the lead on: status, history, and the next one two days later');
ok((await todo(c0)).map((r) => r.name).join() === 'P a', 'and the day’s limit still counts it');
await db.query(`update campaign_leads set due = public.today_manila() - 5 where lead_id = $1`, [pb.id]);
ok((await todo(c0)).map((r) => `${r.name} ${r.step} ${r.subject}`).join() === 'P b 2 S3,P a 1 S1', 'a late follow-up comes first');
await did(c0, pb, 2); ok((await place(c0, pb)).days === 4, 'after a late one, the next keeps its distance instead of coming at once');
await as('mark', `update leads set next_follow_up = today_manila() + 30 where id = $1`, [pb.id]);
await did(c0, pb, 3, false); const pb3 = await place(c0, pb);
ok(pb3.step === 4 && pb3.days === 7 && pb3.sent === 2 && (await q1('mark', `select next_follow_up - today_manila() n from leads where id = $1`, [pb.id])).n === 30, 'skipping moves on without counting it as sent, and a later date someone picked stays');
await did(c0, pb, 4); ok((await place(c0, pb)).state === 'done' && /already done/.test(await did(c0, pb, 4)), 'after the last step the lead is finished');
await did(c0, pa, 1); await as('mark', `update leads set status = 'Replied' where id = $1`, [pa.id]);
const pas = await place(c0, pa); ok(pas.state === 'stopped' && pas.reason === 'Replied' && pas.due === null && /have stopped/.test(await did(c0, pa, 2)), 'a reply stops the follow-ups by itself');
ok((await todo(c0)).map((r) => r.name).join() === '', 'two were started today, so the third waits for tomorrow');
await as('mark', `insert into lead_blocks (key, label) values ('d@p.example', 'P d')`);
const pds = await place(c0, pd); ok(pds.state === 'stopped' && pds.reason === 'Do not contact', 'do not contact stops them too');
await as('mark', `update leads set email = 'new-d@p.example' where id = $1`, [pd.id]);
ok((await q1('mark', `select do_not_contact d from leads where id = $1`, [pd.id])).d && (await q1('mark', `select count(*)::int n from lead_blocks where key like '%d@p.example'`)).n === 2, 'changing the email doesn’t lift it');
await as('mark', `delete from leads where id = $1`, [pd.id]);
ok((await lead('mark', { name: 'Again', email: 'D@p.example' })).do_not_contact === true, 'nor does deleting the lead and adding it again');
ok(!(await q1('mark', `update leads set do_not_contact = true where id = $1 returning do_not_contact d`, [pa.id])).d, 'only the list decides who is on it');
await as('mark', `delete from lead_blocks where key = 'c@p.example'`);
ok(!(await q1('mark', `select do_not_contact d from leads where id = $1`, [pc.id])).d && (await cadd(c0, [pc])).added === 1, 'taking someone off the list lets them in again');
await as('mark', `select campaign_take_out($1, $2)`, [c0.id, pc.id]);
ok((await cadd(c0, [pc])).added === 1 && !!(await refused('mark', `select campaign_take_out($1, $2)`, [c0.id, pb.id])), 'someone taken out before anything was sent can come back');
ok(/reworded/.test(await fails('mark', `update campaigns set steps = $2 where id = $1`, [c0.id, JSON.stringify([step(1)])])) && !(await fails('mark', `update campaigns set steps = $2 where id = $1`, [c0.id, JSON.stringify([step(1), step(4), step(8), step(20)])])), 'a started campaign can be reworded, not cut short');
await go(c0, 'paused'); ok((await todo(c0)).length === 0 && /isn’t running/.test(await did(c0, pc, 1)) && !!(await fails('mark', `update campaigns set state = 'draft' where id = $1`, [c0.id])), 'a paused campaign has nothing to do');
const cl = (await q1('mark', `select campaign_list() l`)).l.find((c) => c.id === c0.id);
ok(cl.waiting === 1 && cl.done === 1 && cl.stopped === 1 && cl.sent === 4 && cl.sent_today === 2, 'the numbers of a campaign add up');
await go(c0, 'ended'); ok((await place(c0, pc)).reason === 'Campaign ended' && !!(await fails('mark', `update campaigns set state = 'running' where id = $1`, [c0.id])) && (await cadd(other, [pc])).added === 1, 'ending stops everyone, for good, and frees them for another campaign');
for (const who of ['carol', 'stranger']) {
  const none = await Promise.all(['campaigns', 'campaign_leads', 'lead_blocks', 'lead_templates', 'campaign_settings'].map(async (t) => (await q1(who, `select count(*)::int n from ${t}`)).n));
  ok(none.every((n) => n === 0) && (await q1(who, `select campaign_list() l`)).l.length === 0 && (await as(who, `select * from campaign_today()`)).rows.length === 0 && !!(await refused(who, `select campaign_add($1, $2)`, [other.id, [pa.id]])) && !!(await refused(who, `select campaign_step($1, $2, 1, true)`, [other.id, pc.id]))
    && !!(await refused(who, `select campaign_take_out($1, $2)`, [other.id, pc.id])) && !!(await fails(who, `insert into lead_blocks (key, label) values ('x@x.example', 'x')`)) && !!(await fails(who, `insert into campaigns (name, steps) values ('x', $1)`, [JSON.stringify([step(1)])])), `${who} can’t see or change any of it`);
}
ok(!!(await fails('mark', `insert into campaign_leads (campaign_id, lead_id) values ($1, $2)`, [other.id, pa.id])) && (await fails('mark', `update campaign_leads set due = null`)) === 'no-rows', 'nor can the head go around the rules');
await as('mark', `delete from campaigns where id = $1`, [other.id]);
ok((await q1('mark', `select count(*)::int n from leads where id = $1`, [pc.id])).n === 1, 'deleting a campaign keeps its leads');
const cg = (await db.query(`select action || ' ' || entity || ': ' || summary s from activity_log where entity in ('a campaign', 'a do-not-contact entry') order by id`)).rows.map((r) => r.s);
ok(['insert a campaign: Plan', 'update a campaign: Plan, 3 leads added', 'update a campaign: Plan, started', 'update a campaign: Plan, ended', 'insert a do-not-contact entry: P d'].every((x) => cg.includes(x)), 'the activity log says what happened');

console.log('Nurture and results (0014)');
const mails = (n) => Array.from({ length: n }, (_, i) => ({ ...step(1), subject: `N${i + 1}` }));
const N = {}; for (const n of ['fin', 'skip', 'later', 'reply', 'book', 'win', 'oops', 'extra']) N[n] = await lead('mark', { name: `N ${n}`, email: `${n}@n.example` });
N.nomail = await lead('mark', { name: 'N nomail', links: 'https://linkedin.com/in/n' });
const stat = (l, status) => as('mark', `update leads set status = $2 where id = $1`, [l.id, status]);
const res = async (c, who = 'mark') => { const x = (await q1(who, `select campaign_list() l`)).l.find((y) => y.id === c.id); return [x.contacted, x.sent, x.replied, x.booked, x.clients].join(); };
const late = (l, days) => db.query(`update campaign_leads set due = public.today_manila(), last_sent_on = last_sent_on - $2::int, started_on = started_on - $2::int where lead_id = $1`, [l.id, days]);
const old = async (l, days) => { await db.query(`update lead_events set created_at = created_at - make_interval(days => $2) where lead_id = $1`, [l.id, days]); await late(l, days); };
const f1 = await camp('First', [step(1)], 50); await cadd(f1, [N.fin]); await go(f1); await did(f1, N.fin, 1);
ok((await place(f1, N.fin)).state === 'done' && (await q1('mark', `select nurture_ready() r`)).r.includes(N.fin.id), 'without a nurture list, a finished lead waits to be picked up');
const nu = await q1('mark', `insert into campaigns (name, nurture, steps, per_day) values ('Care', true, $1, 2) returning *`, [JSON.stringify(mails(2))]);
ok(nu.state === 'draft' && nu.steps.map((s) => s.day).join() === '1,31' && /already a nurture/.test(await fails('mark', `insert into campaigns (name, nurture, steps) values ('B', true, $1)`, [JSON.stringify(mails(1))])), 'nurture is one email a month, and there is one list');
ok(!!(await fails('mark', `insert into campaigns (name, steps) values ('Long', $1)`, [JSON.stringify(Array.from({ length: 11 }, (_, i) => step(i + 1)))])) && !!(await fails('mark', `update campaigns set steps = $2 where id = $1`, [nu.id, JSON.stringify([step(1, 'call')])])), 'nurture holds emails only, and other campaigns still have 10 steps at most');
const ready = (await q1('mark', `select nurture_ready() r`)).r;
ok((await cadd(nu, [{ id: N.fin.id }])).added === 1 && (await place(nu, N.fin)).days === 30 && ready.includes(N.fin.id) && !(await q1('mark', `select nurture_ready() r`)).r.includes(N.fin.id), 'they join with the first email a month after the last one');
await go(nu); await cadd(f1, [N.skip, N.later, N.reply, N.book, N.win, N.oops]);
await did(f1, N.skip, 1, false); ok(!(await place(nu, N.skip)), 'someone who was never contacted doesn’t move to nurture');
await did(f1, N.book, 1); const nb = await place(nu, N.book);
ok(nb.state === 'active' && nb.days === 30 && nb.step === 1 && (await q1('mark', `select next_follow_up - today_manila() n from leads where id = $1`, [N.book.id])).n === 30, 'finishing a campaign without a reply moves the lead to nurture by itself');
const li = await camp('Li', [step(1, 'linkedin')]); await cadd(li, [N.nomail]); await go(li); await did(li, N.nomail, 1);
ok((await place(li, N.nomail)).state === 'done' && !(await place(nu, N.nomail)), 'without an email address they just finish');
const f2 = await camp('Second', [step(1), step(3)], 50); await cadd(f2, [N.extra]); await go(f2); await did(f2, N.extra, 1);
ok((await q1('mark', `select campaign_not_now($1) r`, [N.extra.id])).r && (await place(f2, N.extra)).reason === 'Not now' && (await place(nu, N.extra)).days === 30 && (await q1('mark', `select status from leads where id = $1`, [N.extra.id])).status === 'Follow-up Needed', '“not now” stops the follow-ups and moves them to nurture');
ok((await res(f2)) === '1,1,1,0,0', 'and counts as a reply of that campaign');
await as('mark', `insert into lead_blocks (key, label) values ('later@n.example', 'x')`); ok(/do not contact/.test(await refused('mark', `select campaign_not_now($1)`, [N.later.id])), 'someone marked do not contact stays out of nurture');
for (const n of ['fin', 'book', 'extra']) await old(N[n], 30);
ok((await todo(nu)).length === 2, 'nurture shows no more emails a day than its number, also when more are due');
await did(nu, (await todo(nu))[0] && { id: (await todo(nu))[0].lead_id }, 1); ok((await todo(nu)).length === 1, 'and what was sent today counts');
for (const l of [N.fin, N.book, N.extra]) if ((await place(nu, l)).step === 1) await did(nu, l, 1);
ok((await place(nu, N.fin)).days === 30 && (await q1('mark', `select status from leads where id = $1`, [N.extra.id])).status === 'Follow-up Needed', 'the next one comes in a month, and the lead keeps its status');
await stat(N.book, 'Replied'); await stat(N.book, 'Booked');
ok((await place(nu, N.book)).reason === 'Replied' && (await res(nu)) === '3,3,1,1,0', 'a reply and a booked call count for the last campaign that contacted them, once per person');
for (const n of ['fin', 'extra']) { await old(N[n], 30); await did(nu, N[n], 2); }
ok((await place(nu, N.fin)).state === 'done', 'after the last email they are finished');
await db.query(`update campaign_leads set last_sent_on = last_sent_on - 40 where lead_id = $1`, [N.extra.id]); await db.query(`update lead_events set created_at = created_at - interval '40 days' where lead_id = $1`, [N.extra.id]);
await as('mark', `update campaigns set steps = $2 where id = $1`, [nu.id, JSON.stringify(mails(3))]);
const [pf, pe] = [await place(nu, N.fin), await place(nu, N.extra)];
ok(pf.state === 'active' && pf.step === 3 && pf.days === 30 && pe.step === 3 && pe.due === null && (await place(nu, N.book)).state === 'stopped', 'adding an email picks up everyone who got the others, a month after their last one');
ok(/not removed/.test(await fails('mark', `update campaigns set steps = $2 where id = $1`, [nu.id, JSON.stringify(mails(2))])), 'an email can’t be removed once nurture runs');
for (const n of ['reply', 'win', 'oops']) await did(f1, N[n], 1);
await as('mark', `insert into lead_events (lead_id, activity, campaign_id) values ($1, 'reply', $2)`, [N.reply.id, nu.id]);
await stat(N.win, 'Closed'); await stat(N.oops, 'Booked'); await stat(N.oops, 'Contacted - Email');
ok((await res(f1)) === '5,5,2,0,1', 'a client counts, and a status put back the same day doesn’t; nobody can pick the campaign that gets the credit');
await as('mark', `delete from lead_events where lead_id = $1 and activity = 'reply'`, [N.reply.id]); ok((await res(f1)) === '5,5,1,0,1', 'removing a reply from the history takes it out of the results');
await stat(N.fin, 'Closed'); ok((await res(nu)) === '3,5,2,1,1' && (await res(f1)) === '5,5,1,0,1', 'a client won by nurture counts for nurture');
await go(nu, 'ended'); ok(!(await fails('mark', `insert into campaigns (name, nurture, steps) values ('Care 2', true, $1)`, [JSON.stringify(mails(1))])), 'after one ends, a new nurture list can be made');
for (const who of ['carol', 'stranger']) ok(!!(await refused(who, `select campaign_not_now($1)`, [N.fin.id])) && !(await q1(who, `select nurture_ready() r`)).r.length, `${who} can’t use nurture`);
ok(!!(await refused('mark', `select campaign_put(c, array[$1]::uuid[]) from campaigns c limit 1`, [N.fin.id])), 'the inner function isn’t open to anyone');

console.log('Lead KPIs count themselves (0015)');
const autos = (await db.query(`select name, auto from metrics where department_id = $1 order by name`, [D.lg])).rows;
ok(autos.filter((m) => m.auto).length === autos.length - 1 && autos.find((m) => m.name === 'Leads moved to next stage').auto === null && autos.find((m) => m.name === 'New leads added').auto === 'leads_added',
  'every Lead Generation KPI is matched by its name; “moved to next stage” waits for its new name');
for (const who of ['mark', 'kern', 'carol']) ok(!!(await refused(who, `select lead_kpi_refresh()`)) && !!(await refused(who, `select lead_kpi_value('emails', current_date, current_date)`)), `${who} can’t run the counting by hand`);
const logged = async () => (await db.query(`select count(*)::int n from activity_log where entity = 'actual'`)).rows[0].n, loggedBefore = await logged();
await db.exec(`delete from leads`); // a clean start: everything below is counted exactly
/** One KPI's number for the days around today, straight from the counting function. */
const kv = async (kind) => { const v = (await db.query(`select lead_kpi_value($1, today_manila() - 3, today_manila() + 3) v`, [kind])).rows[0].v; return v == null ? null : Number(v); };
/** The number on a KPI card: its automatic row for this week or month. */
const card = async (name) => { const r = await q1('mark', `select a.value from metric_actuals a join metrics m on m.id = a.metric_id where m.name = $1 and a.auto order by a.date desc limit 1`, [name]); return r ? Number(r.value) : null; };
const day = (n) => (db.query(`select (today_manila() + $1::int)::text d`, [n])).then((r) => r.rows[0].d);
const [yesterday, today_, soon] = [await day(-1), await day(0), await day(2)];
ok((await card('New leads added')) === 0 && (await card('Emails sent')) === 0 && (await card('Reply rate')) === null && (await kv('follow_ups')) === null, 'with no leads, counts are 0 and a percentage with nothing to measure stays empty');
const K = {
  onTime: await lead('mark', { name: 'K on time', email: 'a@k.example', company: 'K Co', niche: 'Real Estate', source: 'LinkedIn', next_follow_up: today_ }),
  late: await lead('mark', { name: 'K late', email: 'b@k.example', next_follow_up: yesterday }),
  unsent: await lead('mark', { name: 'K unsent', next_follow_up: yesterday }),
  lost: await lead('mark', { name: 'K lost', next_follow_up: yesterday, status: 'Not Interested' }),
  ahead: await lead('mark', { name: 'K ahead', next_follow_up: soon }),
  old: await lead('mark', { name: 'K imported', created_at: '2026-05-10T04:00:00Z' }),
};
ok((await card('New leads added')) === 5 && (await kv('leads_added')) === 5 && (await kv('complete')) === 17, 'new leads are counted as they are added, an imported one on its first day; 1 of 6 is complete');
const klog = (l, activity, status, seen, seenDue, next = null) => refused('mark', `select lead_log($1, $2, 'x', $3, $4, $5, $6)`, [l.id, activity, status, next, seen, seenDue]);
await klog(K.onTime, 'email', 'Contacted - Email', 'New', today_, soon); await klog(K.late, 'email', 'Contacted - Email', 'New', yesterday, soon);
ok((await card('Emails sent')) === 2 && (await kv('contacted')) === 2 && (await q1('mark', `select due::text d from lead_events where lead_id = $1 and activity = 'email'`, [K.late.id])).d === yesterday, 'a logged email counts at once, and keeps the follow-up date it was sent for');
ok((await kv('follow_ups')) === 33, 'on schedule: 1 sent on its day, 1 sent late, 1 still not sent; a finished lead and a date still ahead don’t count');
await klog(K.onTime, 'reply', 'Replied', 'Contacted - Email', soon);
ok((await kv('reply_rate')) === 50 && (await kv('positive')) === 1 && (await kv('warm_replies')) === null, 'one of two people replied; a fresh reply isn’t judged as late yet');
await klog(K.onTime, 'email', 'Replied', 'Replied', null);
ok((await kv('warm_replies')) === 100 && (await card('Emails sent')) === 3 && (await kv('contacted')) === 2, 'answering it within a day counts; a second email isn’t a new person contacted');
await klog(K.late, 'reply', 'Replied', 'Contacted - Email', soon); await db.query(`update lead_events set created_at = now() - interval '30 hours' where lead_id = $1 and activity = 'reply'`, [K.late.id]);
ok((await kv('warm_replies')) === 50, 'a reply left unanswered for over a day counts against it');
await as('mark', `select campaign_not_now($1)`, [K.late.id]);
ok((await kv('positive')) === 1 && (await kv('reply_rate')) === 100, '“not now” is a reply, but not a positive one');
await stat(K.onTime, 'Qualified'); await stat(K.onTime, 'Booked');
ok((await kv('qualified')) === 1 && (await kv('booked')) === 1 && (await kv('clients')) === 0, 'moving a lead to Qualified and Booked counts once each');
await stat(K.onTime, 'Replied'); ok((await kv('qualified')) === 0 && (await kv('booked')) === 0, 'a lead put back to an earlier status doesn’t count');
await stat(K.onTime, 'Closed'); ok((await kv('clients')) === 1 && (await card('Conversions')) === 1, 'a client shows on the Conversions card');
await as('kern', `update metrics set period = 'monthly' where name = 'Emails sent'`);
ok(Number((await q1('kern', `select coalesce(sum(a.value), 0) s from metric_actuals a join metrics m on m.id = a.metric_id where m.name = 'Emails sent' and a.auto and a.date >= date_trunc('month', today_manila())::date`)).s) === 3, 'changing a KPI from weekly to monthly doesn’t count anything twice');
ok((await db.query(`select 1 from metric_actuals where auto group by metric_id, date having count(*) > 1`)).rows.length === 0 && (await logged()) === loggedBefore, 'each card has one automatic number per period, and none of it fills the activity log');
await as('kern', `update metrics set auto = null where name = 'Emails sent'`); await klog(K.ahead, 'email', 'Contacted - Email', 'New', soon, soon);
ok((await card('Emails sent')) === 3, 'a KPI switched back to “by hand” is left alone');

console.log(`\nAll ${passed} checks passed.`);
