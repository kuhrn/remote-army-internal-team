import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Backend, Store } from './types';
import { addDays, today } from './time';

const HISTORY_DAYS = 180; // how far back the dashboard loads completed tasks, actuals and reports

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
        must(sb.from('tasks').select('*').or(`status.neq.done,completed_at.gte.${sinceIso}`).order('created_at').limit(5000)),
        must(sb.from('task_templates').select('*').order('sort_order')),
        must(sb.from('metrics').select('*').order('sort_order')),
        must(sb.from('targets').select('*').order('period_start')),
        must(sb.from('metric_actuals').select('*').gte('date', since).limit(10000)),
        must(sb.from('reports').select('*').gte('report_date', since).order('report_date', { ascending: false })),
        must(sb.from('activity_log').select('*').order('created_at', { ascending: false }).limit(300)),
        must(sb.from('inbox_activity').select('*').gte('date', since).order('date', { ascending: false })),
        must(sb.from('role_names').select('*').order('sort_order')),
        must(sb.from('calendar_connections').select('*')),
        must(sb.from('calendar_events').select('*').gte('start_date', addDays(day, -1)).order('start_date').order('starts_at')),
      ]);
      const me = (profiles as Store['profiles']).find((p) => p.id === uid);
      if (!me) throw new Error('Your profile was not found. Ask Kern to invite you again.');
      return { me, profiles, departments, heads, tasks, templates, metrics, targets, actuals, reports, activity, inbox, roleNames, calendarConnections, calendarEvents } as Store;
    },
    subscribe(cb) {
      let timer: number | undefined;
      const fire = () => { clearTimeout(timer); timer = window.setTimeout(cb, 400); };
      const ch = sb.channel('tasks-live').on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, fire).subscribe();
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
    async updateProfile(userId, patch) { await must(sb.from('profiles').update(patch).eq('id', userId)); },
  };
}

// deno-lint-ignore no-explicit-any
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
