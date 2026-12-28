import { validatePatch } from './lessonPlan';

const LEAD_COLS = 'id,name,company,email,phone,links,country,niche,source,priority,status,notes,first_contact,next_follow_up,owner,created_by,created_at,updated_at';
/** The page's filters as a database query. Demo mode does the same in leads.ts (matchesLead). */
function leadFilter(r: any, q: LeadQuery) {
  if (q.search) r = r.ilike('search', `%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
  for (const k of ['status', 'niche', 'source', 'priority'] as const) if (q[k]) r = r.eq(k, q[k]);
  if (q.owner) r = q.owner === 'none' ? r.is('owner', null) : r.eq('owner', q.owner);
  if (q.missing) r = r.is('email', null).is('phone', null).is('links', null);
  if (q.due) {
    r = r.not('status', 'in', `(${LEAD_DONE.map((s) => `"${s}"`).join()})`);
    r = q.due === 'overdue' ? r.lt('next_follow_up', today()) : q.due === 'today' ? r.eq('next_follow_up', today()) : r.gt('next_follow_up', today()).lte('next_follow_up', addDays(today(), 7));
  }
  return r;
}
const leadSort = (r: any, q: LeadQuery) => (q.sort === 'name' ? r.order('name') : q.sort === 'oldest' ? r.order('created_at') : q.sort === 'follow-up' ? r.order('next_follow_up', { nullsFirst: false }) : r.order('created_at', { ascending: false })).order('id');

const LESSON_COLS = 'lesson_id,status,owner,notes,asset_url,custom,content,updated_at';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Backend, SocialData, Store } from './types';
import { addDays, today } from './time';
import { chunks, fetchAll } from './fetchAll';
import { LEADS_PER_PAGE, LEAD_DONE, cleanLead, type Lead, type LeadList, type LeadQuery } from './leads';

const HISTORY_DAYS = 180; // how far back the dashboard loads completed tasks, actuals and reports
const SOCIAL_DAYS = 400;  // Social Analytics history (a year plus the previous period for comparisons)

/** On the first page, also ask for the total so fetchAll knows when it has every row. */
const cnt = (first: boolean) => (first ? { count: 'exact' as const } : undefined);

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return data;
}

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  const redirect = () => window.location.origin + window.location.pathname;
  let ensured = '';

  return {
    mode: 'live',
    async currentUserId() {
      const { data } = await sb.auth.getSession();
      return data.session?.user.id ?? null;
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') cb();
      });
      return () => data.subscription.unsubscribe();
    },
    async signInWithEmail(email) {
      const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirect() } });
      if (error) throw new Error(error.message.includes('Signups not allowed') ? 'This email has not been invited yet. Ask Kern for an invite.' : error.message);
    },
    async signInWithGoogle() {
      const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } });
      if (error) throw new Error(error.message);
    },
    async signOut() { await sb.auth.signOut(); },

    async load() {
      const { data: sess } = await sb.auth.getSession();
      const uid = sess.session?.user.id;
      if (!uid) return null;
      const day = today();
      if (ensured !== day) { await sb.rpc('ensure_today_tasks'); ensured = day; } // safety net for the daily cron
      const since = addDays(day, -HISTORY_DAYS);
      const sinceIso = new Date(Date.now() - HISTORY_DAYS * 864e5).toISOString();
      const [profiles, departments, heads, tasks, templates, metrics, targets, actuals, reports, activity, inbox, roleNames, calendarConnections, calendarEvents] = await Promise.all([
        must(sb.from('profiles').select('*').order('full_name')),
        must(sb.from('departments').select('*').order('sort_order')),
        must(sb.from('department_heads').select('department_id,user_id')),
        fetchAll((f, t, first) => sb.from('tasks').select('*', cnt(first)).or(`status.neq.done,completed_at.gte.${sinceIso}`).order('created_at').order('id').range(f, t)),
        must(sb.from('task_templates').select('*').order('sort_order')),
        must(sb.from('metrics').select('*').order('sort_order')),
        must(sb.from('targets').select('*').order('period_start')),
        fetchAll((f, t, first) => sb.from('metric_actuals').select('*', cnt(first)).gte('date', since).order('date').order('id').range(f, t)),
        fetchAll((f, t, first) => sb.from('reports').select('*', cnt(first)).gte('report_date', since).order('report_date', { ascending: false }).order('id').range(f, t)),
        must(sb.from('activity_log').select('*').order('created_at', { ascending: false }).limit(300)),
        fetchAll((f, t, first) => sb.from('inbox_activity').select('*', cnt(first)).gte('date', since).order('date', { ascending: false }).order('id').range(f, t)),
        must(sb.from('role_names').select('*').order('sort_order')),
        must(sb.from('calendar_connections').select('*')),
        fetchAll((f, t, first) => sb.from('calendar_events').select('*', cnt(first)).gte('start_date', addDays(day, -1)).order('start_date').order('starts_at').order('id').range(f, t)),
      ]);
      const me = (profiles as Store['profiles']).find((p) => p.id === uid);
      if (!me) throw new Error('Your profile was not found. Ask Kern to invite you again.');
      return { me, profiles, departments, heads, tasks, templates, metrics, targets, actuals, reports, activity, inbox, roleNames, calendarConnections, calendarEvents, social: await loadSocial(sb, day) } as Store;
    },
    subscribe(cb) {
      let timer: number | undefined;
      const fire = () => { clearTimeout(timer); timer = window.setTimeout(cb, 400); };
      const ch = sb.channel('tasks-live').on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, fire)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'social_accounts' }, fire).subscribe();
      const onFocus = () => document.visibilityState === 'visible' && fire();
      document.addEventListener('visibilitychange', onFocus);
      return () => { sb.removeChannel(ch); document.removeEventListener('visibilitychange', onFocus); clearTimeout(timer); };
    },

    async createTask(t) {
      const row = await must(sb.from('tasks').insert(t).select('id').single());
      return (row as { id: string }).id;
    },
    async updateTask(id, patch) { await must(sb.from('tasks').update(patch).eq('id', id)); },
    async setTaskStatus(id, status, reported) {
      await must(sb.from('tasks').update(reported != null && status === 'done' ? { status, metric_reported: reported } : { status }).eq('id', id));
    },
    async deleteTask(id) { await must(sb.from('tasks').delete().eq('id', id)); },

    async saveActual(metric_id, date, value) {
      const existing = await must(sb.from('metric_actuals').select('id').eq('metric_id', metric_id).eq('date', date).is('task_id', null).maybeSingle());
      const row = existing as { id: string } | null;
      await must(row ? sb.from('metric_actuals').update({ value }).eq('id', row.id) : sb.from('metric_actuals').insert({ metric_id, date, value }));
    },
    async deleteActual(id) { await must(sb.from('metric_actuals').delete().eq('id', id)); },
    async saveReport(r) {
      const { data } = await sb.auth.getSession();
      await must(sb.from('reports').upsert({ ...r, author_id: data.session!.user.id }, { onConflict: 'department_id,author_id,type,report_date' }));
    },

    async saveMetric({ id, ...m }) {
      await must(id ? sb.from('metrics').update(m).eq('id', id) : sb.from('metrics').insert(m));
    },
    async saveTarget(metric_id, period_start, period_end, target_value) {
      await must(sb.from('targets').insert({ metric_id, period_start, period_end, target_value }));
    },
    async deleteTarget(id) { await must(sb.from('targets').delete().eq('id', id)); },
    async saveTemplate({ id, ...t }) {
      await must(id ? sb.from('task_templates').update(t).eq('id', id) : sb.from('task_templates').insert(t));
    },
    async deleteTemplate(id) { await must(sb.from('task_templates').delete().eq('id', id)); },
    async saveDepartment({ id, ...d }) {
      await must(id ? sb.from('departments').update(d).eq('id', id) : sb.from('departments').insert(d));
    },

    async inviteUser(email, full_name, department_ids, role_name_id) {
      const { data, error } = await sb.functions.invoke('admin-users', {
        body: { action: 'invite', email, full_name, department_ids, role_name_id, redirect_to: redirect() },
      });
      if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
    },
    async setUserActive(user_id, active) {
      const { data, error } = await sb.functions.invoke('admin-users', { body: { action: 'set_active', user_id, active } });
      if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
    },
    async setUserDepartments(userId, departmentIds) {
      const current = await must(sb.from('department_heads').select('department_id').eq('user_id', userId));
      const have = new Set((current as { department_id: string }[]).map((r) => r.department_id));
      const want = new Set(departmentIds);
      const add = departmentIds.filter((d) => !have.has(d));
      const remove = [...have].filter((d) => !want.has(d));
      if (add.length) await must(sb.from('department_heads').insert(add.map((department_id) => ({ department_id, user_id: userId }))));
      if (remove.length) await must(sb.from('department_heads').delete().eq('user_id', userId).in('department_id', remove));
    },
    async calendarConnect(returnTo) { return (await calendarFn(sb, { action: 'connect_url', return_to: returnTo })).url as string; },
    async calendarFinish(code, state) { await calendarFn(sb, { action: 'finish', code, state }); },
    async calendarList() { return (await calendarFn(sb, { action: 'calendars' })).calendars; },
    async calendarChoose(calendar_id) { await calendarFn(sb, { action: 'choose', calendar_id }); },
    async calendarSync(user_id) { await calendarFn(sb, { action: 'sync', user_id }); },
    async calendarDisconnect(user_id) { await calendarFn(sb, { action: 'disconnect', user_id }); },
    async saveRoleName({ id, ...r }) {
      await must(id ? sb.from('role_names').update(r).eq('id', id) : sb.from('role_names').insert(r));
    },
    async deleteRoleName(id) {
      const { error } = await sb.from('role_names').delete().eq('id', id);
      if (error) throw new Error(error.message.includes('foreign key') ? 'Someone still has this role. Give them another role first.' : error.message);
    },
    async saveInbox(rows) {
      await must(sb.from('inbox_activity').upsert(rows, { onConflict: 'date,mailbox,label' }));
    },
    async deleteInbox(id) { await must(sb.from('inbox_activity').delete().eq('id', id)); },
    async saveSocialDaily(rows) {
      await must(sb.from('social_daily_metrics').upsert(rows, { onConflict: 'account_id,date,source' }));
    },
    async deleteSocialDaily(id) { await must(sb.from('social_daily_metrics').delete().eq('id', id)); },
    async saveSocialPost({ id, metrics, ...p }) {
      const row = await must((id ? sb.from('social_posts').update(p).eq('id', id) : sb.from('social_posts').insert({ ...p, source: 'manual' })).select('id').single()) as { id: string };
      if (metrics) await must(sb.from('social_post_metrics').upsert({ post_id: row.id, date: today(), source: 'manual', ...metrics }, { onConflict: 'post_id,date,source' }));
    },
    async setPostOwner(id, owner) { await must(sb.from('social_posts').update({ owner }).eq('id', id)); },
    async deleteSocialPost(id) { await must(sb.from('social_posts').delete().eq('id', id)); },
    async saveSocialResponse(r) { await must(sb.from('social_responses').insert({ ...r, source: 'manual' })); },
    async deleteSocialResponse(id) { await must(sb.from('social_responses').delete().eq('id', id)); },
    async saveSocialLead(l) { await must(sb.from('social_leads').insert(l)); },
    async deleteSocialLead(id) { await must(sb.from('social_leads').delete().eq('id', id)); },
    async socialRefresh() { await socialFn(sb, { action: 'sync' }); },
    async socialConnect(platform, returnTo) { return (await socialFn(sb, { action: 'connect_url', platform, return_to: returnTo })).url as string; },
    async socialDisconnect(platform) { await socialFn(sb, { action: 'disconnect', platform }); },
    async academyMembers() { const d = await academyFn(sb, { action: 'list' }); return { members: d.members, topics: d.topics }; },
    async addAcademyMember(member) { return (await academyFn(sb, { action: 'create', member })).member; },
    async academyEnrollees() { return await academyFn(sb, { action: 'enrollees' }); },
    async lessonPlan() { return (await must(sb.from('academy_lessons').select(LESSON_COLS))) ?? []; },
    async saveLesson(lesson_id, patch) {
      const p = validatePatch(patch);
      return (await must(sb.from('academy_lessons').upsert({ lesson_id, ...p }, { onConflict: 'lesson_id' }).select(LESSON_COLS).single()))!;
    },
    async addLesson(lesson_id, custom) {
      const { data, error } = await sb.from('academy_lessons').insert({ lesson_id, custom }).select(LESSON_COLS).single();
      if (error) throw new Error(error.code === '23505' ? `${lesson_id} was just taken. Try again.` : error.message);
      return data;
    },
    async leads(q, page, size = LEADS_PER_PAGE): Promise<LeadList> {
      const { data, error, count } = await leadSort(leadFilter(sb.from('leads').select(LEAD_COLS, { count: 'exact' }), q), q).range((page - 1) * size, page * size - 1);
      if (error?.code === 'PGRST103' && page > 1) return this.leads(q, 1, size); // past the end: the list got shorter
      if (error) throw new Error(error.message);
      return { rows: data as Lead[], total: count ?? 0, page, pages: Math.max(1, Math.ceil((count ?? 0) / size)) };
    },
    async leadCounts() { return await must(sb.rpc('lead_counts')); },
    async lead(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null; // a mistyped link
      const [lead, events] = await Promise.all([
        must(sb.from('leads').select(LEAD_COLS).eq('id', id).maybeSingle()),
        must(sb.from('lead_events').select('*').eq('lead_id', id).order('created_at', { ascending: false }).limit(500)),
      ]);
      return lead ? { lead: lead as unknown as Lead, events: events ?? [] } : null;
    },
    async leadWithEmail(email) { return (await must(sb.from('leads').select(LEAD_COLS).eq('email', email.trim().toLowerCase()).limit(1).maybeSingle())) as unknown as Lead | null; },
    async addLead(l) { return (await must(sb.from('leads').insert(cleanLead(l)).select(LEAD_COLS).single())) as unknown as Lead; },
    async updateLeads(which, patch) {
      const change = sb.from('leads').update(cleanLead(patch), { count: 'exact' });
      const { error, count } = await (Array.isArray(which) ? change.in('id', which) : leadFilter(change.not('id', 'is', null), which)); // the database refuses a change without a filter
      if (error) throw new Error(error.message);
      if (!count) throw new Error('Nothing was changed. The lead may have been deleted.');
      return count;
    },
    async deleteLead(id) { await must(sb.from('leads').delete().eq('id', id)); },
    async logLead(id, e) { await must(sb.rpc('lead_log', { p_lead: id, p_activity: e.activity, p_body: e.body, p_status: e.status, p_follow_up: e.next_follow_up || null })); },
    async deleteLeadEvent(id) { await must(sb.from('lead_events').delete().eq('id', id)); },
    async exportLeads(q) { return await fetchAll<Lead>((f, t, first) => leadSort(leadFilter(sb.from('leads').select(LEAD_COLS, cnt(first)), q), q).range(f, t)); },
    async leadKeysTaken(keys) { return (await must(sb.rpc('lead_keys_taken', { keys }))) ?? []; },
    async notionLeads(key, progress) {
      const rows: string[][] = []; let at: { source?: string; cursor?: string } = {};
      for (;;) {
        const { data, error } = await sb.functions.invoke('leads', { body: { key, ...at } });
        if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
        if (!rows.length) rows.push(data.columns);
        rows.push(...data.rows); progress(rows.length - 1);
        if (!data.next) return rows;
        at = { source: data.source, cursor: data.next };
      }
    },
    async importLeads(rows, progress) {
      let done = 0; // a file that stops halfway can be imported again: the leads already here are skipped
      for (const part of chunks(rows, 500)) { const day = new Date().toISOString(); await must(sb.from('leads').insert(part.map((r) => ({ ...r, created_at: r.created_at ?? day })))); progress(done += part.length); }
    },
    async hiring(body) {
      const { data, error } = await sb.functions.invoke('hiring', { body: body as FormData });
      if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
      return data;
    },
    async hiringFile(body) {
      const { data, error } = await sb.functions.invoke('hiring', { body: { ...body } });
      if (error) throw new Error(await readFnError(error));
      return data as Blob;
    },
    async birthdays() { return (await hrFn(sb, { action: 'birthdays' })).birthdays; },
    async addBirthday(birthday) { return (await hrFn(sb, { action: 'birthday_create', birthday })).birthday; },
    async updateBirthday(id, patch) { return (await hrFn(sb, { action: 'birthday_update', id, patch })).birthday; },
    async directory(which) { return await hrFn(sb, { action: which }); },
    async updateDirectoryCell(which, row, col, value, expect, header) { return await hrFn(sb, { action: `${which.slice(0, -1)}_update`, row, col, value, expect, header }); },
    async addDirectoryRow(which, values) { return await hrFn(sb, { action: `${which.slice(0, -1)}_add`, values }); },
    async addDirectoryField(which, name) { return await hrFn(sb, { action: `${which.slice(0, -1)}_add_field`, name }); },
    async addEnrollee(values) { return await academyFn(sb, { action: 'enrollee_add', values }); },
    async setEnrolleeStatus(row, status, expect) { return await academyFn(sb, { action: 'enrollee_status', row, status, email: expect.email, name: expect.name }); },
    async updateAcademyMember(id, patch) { return (await academyFn(sb, { action: 'update', id, patch })).member; },
    async updateSocialAccount(id, patch) { await must(sb.from('social_accounts').update(patch).eq('id', id)); },
    async updateProfile(userId, patch) { await must(sb.from('profiles').update(patch).eq('id', userId)); },
  };
}

// deno-lint-ignore no-explicit-any
/** Social Analytics data, or null for people who can't see it (the database decides). */
async function loadSocial(sb: SupabaseClient, day: string): Promise<SocialData | null> {
  const { data: allowed } = await sb.rpc('can_see_social');
  if (!allowed) return null;
  const since = addDays(day, -SOCIAL_DAYS);
  const sinceIso = new Date(Date.now() - SOCIAL_DAYS * 864e5).toISOString();
  const [accounts, daily, posts, responses, leads, runs] = await Promise.all([
    must(sb.from('social_accounts').select('*').order('sort_order')),
    fetchAll((f, t, first) => sb.from('social_daily_metrics').select('*', cnt(first)).gte('date', since).order('date').order('id').range(f, t)),
    fetchAll((f, t, first) => sb.from('social_posts').select('*', cnt(first)).gte('posted_at', sinceIso).order('posted_at', { ascending: false }).order('id').range(f, t), 3000),
    fetchAll((f, t, first) => sb.from('social_responses').select('*', cnt(first)).gte('received_at', sinceIso).order('received_at', { ascending: false }).order('id').range(f, t), 5000),
    fetchAll((f, t, first) => sb.from('social_leads').select('*', cnt(first)).order('date', { ascending: false }).order('id').range(f, t), 2000),
    must(sb.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(20)),
  ]);
  const ids = (posts as { id: string }[]).map((p) => p.id);
  // Metrics for the 1,000 newest posts. Ids go in the URL, so ask in groups of 100.
  const postMetrics = (await Promise.all(chunks(ids.slice(0, 1000), 100).map((group) =>
    fetchAll((f, t, first) => sb.from('social_post_metrics').select('*', cnt(first)).in('post_id', group).order('date').order('id').range(f, t)))))
    .flat().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { accounts, daily, posts, postMetrics, responses, leads, runs } as SocialData;
}

async function academyFn(sb: SupabaseClient, body: Record<string, unknown>): Promise<any> {
  const { data, error } = await sb.functions.invoke('academy', { body });
  if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
  return data;
}

async function hrFn(sb: SupabaseClient, body: Record<string, unknown>): Promise<any> {
  const { data, error } = await sb.functions.invoke('hr', { body });
  if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
  return data;
}

async function socialFn(sb: SupabaseClient, body: Record<string, unknown>): Promise<any> {
  const { data, error } = await sb.functions.invoke('social', { body });
  if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
  return data;
}

async function calendarFn(sb: SupabaseClient, body: Record<string, unknown>): Promise<any> {
  const { data, error } = await sb.functions.invoke('calendar', { body });
  if (error || data?.error) throw new Error(data?.error ?? (await readFnError(error)));
  return data;
}

async function readFnError(error: unknown): Promise<string> {
  const ctx = (error as { context?: Response })?.context;
  if (ctx && typeof ctx.json === 'function') {
    try { const j = await ctx.json(); if (j?.error) return j.error; } catch { /* ignore */ }
  }
  return (error as Error)?.message ?? 'Request failed';
}
