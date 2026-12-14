// Supabase Edge Function: Google Calendar connection and sync.
// Deploy with --no-verify-jwt (Google's redirect back has no Supabase login); every other
// request checks the caller's Supabase session itself.
//
// Connecting: connect_url → Google → back here (GET) → back to the dashboard with the code →
// the dashboard calls 'finish' with the signed-in person's session. Google access is only saved
// when that person is the one who started the link, so a link sent to someone else can't
// attach their Google Calendar to the sender's account.
//
// Secrets (supabase secrets set …): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
// CALENDAR_STATE_SECRET (any long random string), CRON_SECRET (another one), APP_URL.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { syncUser, manilaDay, type GEvent, type GoogleApi, type Mapping, type SyncStore, type TaskLite } from './sync.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const SUPABASE_URL = env('SUPABASE_URL');
const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/calendar`;
const APP_URL = env('APP_URL') || 'http://localhost:5173';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.readonly'];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = () => createClient(SUPABASE_URL, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

// --- signed "state" for the Google redirect (who is connecting, and where to send them back) ---
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmac(data: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('CALENDAR_STATE_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))));
}
async function makeState(userId: string, returnTo: string) {
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ u: userId, r: returnTo, exp: Date.now() + 15 * 60_000 })));
  return `${payload}.${await hmac(payload)}`;
}
async function readState(state: string): Promise<{ u: string; r: string } | null> {
  const [payload, sig] = state.split('.');
  if (!payload || !sig || sig !== await hmac(payload)) return null;
  const s = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
  return s.exp > Date.now() ? s : null;
}
/** Only send people back to the dashboard itself (or a local dev copy), never elsewhere. */
function safeReturn(url: string) {
  try {
    const u = new URL(url);
    if (u.origin === new URL(APP_URL).origin || u.hostname === 'localhost' || u.hostname === '127.0.0.1') return u.origin + u.pathname;
  } catch { /* fall through */ }
  return APP_URL;
}

// --- Google ---
async function tokenRequest(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), ...params }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error === 'invalid_grant' ? 'invalid_grant' : `Google token error: ${body.error_description ?? body.error ?? res.status}`);
  return body as { access_token: string; refresh_token?: string; id_token?: string };
}
function googleClient(accessToken: string): GoogleApi & { calendars(): Promise<{ id: string; name: string; primary: boolean }[]> } {
  const base = 'https://www.googleapis.com/calendar/v3';
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  const cal = (id: string) => `/calendars/${encodeURIComponent(id)}`;
  return {
    async listEvents(calendarId, timeMin, timeMax) {
      const out: GEvent[] = [];
      let pageToken = '';
      do {
        const q = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '250', ...(pageToken ? { pageToken } : {}) });
        const page = await call('GET', `${cal(calendarId)}/events?${q}`);
        out.push(...(page.items ?? []));
        pageToken = page.nextPageToken ?? '';
      } while (pageToken);
      return out;
    },
    async insertEvent(calendarId, body) { return await call('POST', `${cal(calendarId)}/events`, body); },
    async patchEvent(calendarId, id, body) { await call('PATCH', `${cal(calendarId)}/events/${encodeURIComponent(id)}`, body); },
    async deleteEvent(calendarId, id) { await call('DELETE', `${cal(calendarId)}/events/${encodeURIComponent(id)}`); },
    async calendars() {
      const list = await call('GET', '/users/me/calendarList?minAccessRole=writer');
      return (list.items ?? []).map((c: { id: string; summary: string; summaryOverride?: string; primary?: boolean }) =>
        ({ id: c.primary ? 'primary' : c.id, name: c.summaryOverride ?? c.summary, primary: !!c.primary }));
    },
  };
}

// --- database store for the sync core ---
const TASK_COLS = 'id,title,due_date,status,assigned_to,department_id,calendar_event_id,completed_at';
async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>) { const { data, error } = await p; if (error) throw new Error(error.message); return data; }
function dbStore(db: SupabaseClient): SyncStore {
  return {
    async replaceEvents(userId, rows) {
      await must(db.from('calendar_events').delete().eq('user_id', userId));
      if (rows.length) await must(db.from('calendar_events').insert(rows.map((r) => ({ ...r, user_id: userId }))));
    },
    async tasksForUser(userId, from) { return await must(db.from('tasks').select(TASK_COLS).eq('assigned_to', userId).gte('due_date', from)) as TaskLite[]; },
    async tasksByCalendarEventIds(ids) { return ids.length ? await must(db.from('tasks').select(TASK_COLS).in('calendar_event_id', ids)) as TaskLite[] : []; },
    async tasksByIds(ids) { return ids.length ? await must(db.from('tasks').select(TASK_COLS).in('id', ids)) as TaskLite[] : []; },
    async createTaskFromEvent(t) { return await must(db.from('tasks').insert(t).select(TASK_COLS).single()) as TaskLite; },
    async updateTaskFromEvent(id, patch) { await must(db.from('tasks').update(patch).eq('id', id)); },
    async mappings(userId) { return await must(db.from('calendar_task_events').select('task_id,google_event_id,calendar_id,synced_hash').eq('user_id', userId)) as Mapping[]; },
    async saveMapping(userId, m) { await must(db.from('calendar_task_events').upsert({ ...m, user_id: userId }, { onConflict: 'task_id,user_id' })); },
    async deleteMapping(userId, taskId) { await must(db.from('calendar_task_events').delete().eq('user_id', userId).eq('task_id', taskId)); },
  };
}

async function accessTokenFor(db: SupabaseClient, userId: string) {
  const secret = await must(db.from('calendar_secrets').select('refresh_token').eq('user_id', userId).maybeSingle()) as { refresh_token: string } | null;
  if (!secret) throw new Error('invalid_grant');
  return (await tokenRequest({ grant_type: 'refresh_token', refresh_token: secret.refresh_token })).access_token;
}

/** Sync one person. A revoked Google permission marks the connection 'revoked' (which blocks a head). */
async function syncOne(db: SupabaseClient, userId: string) {
  const conn = await must(db.from('calendar_connections').select('*').eq('user_id', userId).maybeSingle()) as
    { calendar_id: string; calendar_name: string | null; google_email: string | null; status: string } | null;
  if (!conn || conn.status !== 'connected') return { skipped: true };
  try {
    const google = googleClient(await accessTokenFor(db, userId));
    const [profiles, heads] = await Promise.all([
      must(db.from('profiles').select('id,full_name,role').eq('active', true)),
      must(db.from('department_heads').select('user_id,department_id')),
    ]) as [{ id: string; full_name: string; role: string }[], { user_id: string; department_id: string }[]];
    const people = profiles.map((p) => ({ ...p, departments: heads.filter((h) => h.user_id === p.id).map((h) => h.department_id) }));
    const result = await syncUser({
      userId, calendarId: conn.calendar_id, calendarName: conn.calendar_name ?? conn.google_email ?? 'Google Calendar',
      today: manilaDay(new Date().toISOString()), people, myDepartments: people.find((p) => p.id === userId)?.departments ?? [],
      isAdmin: profiles.find((p) => p.id === userId)?.role === 'admin',
      appUrl: APP_URL, google, store: dbStore(db),
    });
    await db.from('calendar_connections').update({ last_synced_at: new Date().toISOString(), last_error: null }).eq('user_id', userId);
    return result;
  } catch (e) {
    const msg = (e as Error).message;
    const revoked = msg === 'invalid_grant' || /\b401\b/.test(msg);
    await db.from('calendar_connections').update(revoked
      ? { status: 'revoked', last_error: 'Google access was removed or expired. Please reconnect.' }
      : { last_error: msg.slice(0, 300) }).eq('user_id', userId);
    return { error: revoked ? 'revoked' : msg };
  }
}

// --- request handling ---
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = admin();
  const url = new URL(req.url);

  // Google sends the person back here after they allow access. Nothing is saved yet: this
  // request has no dashboard login, so the code goes back to the dashboard, which calls 'finish'.
  if (req.method === 'GET') {
    const state = await readState(url.searchParams.get('state') ?? '');
    const back = (q: string) => Response.redirect(`${safeReturn(state?.r ?? APP_URL)}?${q}`, 302);
    if (!state) return back('calendar=error&reason=expired');
    if (url.searchParams.get('error')) return back('calendar=error&reason=denied');
    const code = url.searchParams.get('code');
    if (!code) return back('calendar=error&reason=exchange');
    return back(new URLSearchParams({ calendar: 'finish', code, state: url.searchParams.get('state')! }).toString());
  }

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty */ }

  // Scheduled sync for everyone (pg_cron → pg_net), authenticated by a shared secret.
  if (body.action === 'sync_all') {
    if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'Forbidden' }, 403);
    const conns = await must(db.from('calendar_connections').select('user_id').eq('status', 'connected')) as { user_id: string }[];
    const results: Record<string, unknown> = {};
    for (const c of conns) results[c.user_id] = await syncOne(db, c.user_id);
    return json({ ok: true, results });
  }

  // Everything else needs the caller's dashboard session.
  const caller = createClient(SUPABASE_URL, env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  });
  const { data: u } = await caller.auth.getUser();
  if (!u?.user) return json({ error: 'Please sign in again.' }, 401);
  const me = u.user.id;
  const { data: isAdmin } = await caller.rpc('is_admin');
  const target = typeof body.user_id === 'string' && body.user_id !== me ? (isAdmin ? body.user_id : null) : me;
  if (!target) return json({ error: 'Only an admin can do that for someone else.' }, 403);

  try {
    switch (body.action) {
      case 'connect_url': {
        const q = new URLSearchParams({
          client_id: env('GOOGLE_CLIENT_ID'), redirect_uri: REDIRECT_URI, response_type: 'code',
          scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true',
          state: await makeState(me, String(body.return_to ?? APP_URL)),
        });
        return json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${q}` });
      }
      case 'finish': {
        // The person signed in to the dashboard must be the one who started this link.
        const state = await readState(String(body.state ?? ''));
        if (!state) return json({ error: 'That connection link expired. Please try again.', reason: 'expired' }, 400);
        if (state.u !== me) return json({ error: 'That Google connection was started by someone else, so it wasn’t saved. Use the Calendar button in your own dashboard to connect.', reason: 'other_user' }, 403);
        const tokens = await tokenRequest({ grant_type: 'authorization_code', code: String(body.code ?? ''), redirect_uri: REDIRECT_URI });
        if (!tokens.refresh_token) return json({ error: 'Google didn’t give lasting access. Please try again and allow access.', reason: 'no_refresh' }, 400);
        const claims = tokens.id_token ? JSON.parse(new TextDecoder().decode(fromB64url(tokens.id_token.split('.')[1]))) : {};
        await must(db.from('calendar_secrets').upsert({ user_id: me, refresh_token: tokens.refresh_token, updated_at: new Date().toISOString() }));
        const existing = await must(db.from('calendar_connections').select('user_id,google_email').eq('user_id', me).maybeSingle()) as { google_email: string } | null;
        const sameAccount = existing && existing.google_email === claims.email;
        await must(db.from('calendar_connections').upsert({
          user_id: me, google_email: claims.email ?? null, status: 'connected', last_error: null, connected_at: new Date().toISOString(),
          ...(sameAccount ? {} : { calendar_id: 'primary', calendar_name: claims.email ?? 'Primary calendar', calendar_confirmed: false }),
        }));
        await syncOne(db, me);
        return json({ ok: true });
      }
      case 'calendars': {
        const google = googleClient(await accessTokenFor(db, me));
        return json({ calendars: await google.calendars() });
      }
      case 'choose': {
        const google = googleClient(await accessTokenFor(db, me));
        const chosen = (await google.calendars()).find((c) => c.id === body.calendar_id);
        if (!chosen) return json({ error: 'That calendar isn’t available (you need permission to add events to it).' }, 400);
        await must(db.from('calendar_connections').update({ calendar_id: chosen.id, calendar_name: chosen.name, calendar_confirmed: true }).eq('user_id', me));
        return json({ ok: true, result: await syncOne(db, me) });
      }
      case 'sync': {
        if (body.user_id === 'all') {
          if (!isAdmin) return json({ error: 'Only an admin can sync everyone.' }, 403);
          const conns = await must(db.from('calendar_connections').select('user_id').eq('status', 'connected')) as { user_id: string }[];
          for (const c of conns) await syncOne(db, c.user_id);
          return json({ ok: true });
        }
        return json({ ok: true, result: await syncOne(db, target) });
      }
      case 'disconnect': {
        // Remove the dashboard's task items from their calendar, then revoke access.
        try {
          const google = googleClient(await accessTokenFor(db, target));
          const maps = await must(db.from('calendar_task_events').select('google_event_id,calendar_id').eq('user_id', target)) as Mapping[];
          for (const m of maps) { try { await google.deleteEvent(m.calendar_id, m.google_event_id); } catch { /* already gone */ } }
          const secret = await must(db.from('calendar_secrets').select('refresh_token').eq('user_id', target).single()) as { refresh_token: string };
          await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(secret.refresh_token)}`, { method: 'POST' });
        } catch { /* token already invalid: nothing to clean up */ }
        await db.from('calendar_task_events').delete().eq('user_id', target);
        await db.from('calendar_events').delete().eq('user_id', target);
        await db.from('calendar_secrets').delete().eq('user_id', target);
        await must(db.from('calendar_connections').delete().eq('user_id', target));
        return json({ ok: true });
      }
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    const msg = (e as Error).message;
    return json({ error: msg === 'invalid_grant' ? 'Google access was removed or expired. Please reconnect.' : msg }, 400);
  }
});
