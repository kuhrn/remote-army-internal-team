// Supabase Edge Function: the Applications tab. Passes an admin's request on to the hiring app (apps/hiring), which
// keeps the applicants, its own rules, emails and activity log.
// Access: admins only, the same rule as the tab. The check uses the caller's own login; the hiring app is told who
// is acting, and applies that person's hiring role.
//
// Secrets, never in the code or the browser:
//   HIRING_API_URL     the hiring app's address inside the server, e.g. http://hiring:8080
//   HIRING_API_TOKEN   the same value as DASHBOARD_API_TOKEN in the hiring app
import { createClient } from 'npm:@supabase/supabase-js@2';
import { target, type HiringRequest } from './request.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);

  const caller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  });
  const { data: u } = await caller.auth.getUser();
  if (!u?.user?.email) return json({ error: 'Please sign in again.' }, 401);
  const { data: isAdmin, error } = await caller.rpc('is_admin');
  if (error || !isAdmin) return json({ error: 'Only an admin can see the Applications pages.' }, 403);
  if (!env('HIRING_API_URL') || !env('HIRING_API_TOKEN')) return json({ error: 'The hiring app isn’t connected yet (see deploy/README.md).' }, 400);

  let to: { method: string; path: string }, body: BodyInit | undefined;
  const headers: Record<string, string> = {};
  try {
    if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) { // editing an applicant, with files
      const form = await req.formData();
      to = target({ path: String(form.get('_path') ?? ''), method: 'POST' });
      form.delete('_path');
      body = form;
    } else {
      const r = await req.json() as HiringRequest;
      to = target(r);
      if (to.method !== 'GET') { body = JSON.stringify(r.data ?? {}); headers['Content-Type'] = 'application/json'; }
    }
  } catch (e) { return json({ error: (e as Error).message }, 400); }

  const { data: me } = await caller.from('profiles').select('full_name').eq('id', u.user.id).maybeSingle();
  try {
    const res = await fetch(env('HIRING_API_URL').replace(/\/$/, '') + to.path, {
      method: to.method, body, signal: AbortSignal.timeout(60_000),
      headers: { ...headers, Authorization: `Bearer ${env('HIRING_API_TOKEN')}`, 'X-Actor-Email': u.user.email, 'X-Actor-Name': encodeURIComponent(me?.full_name ?? '') },
    });
    const type = res.headers.get('content-type') ?? '';
    if (res.ok && !type.includes('json')) { // a file or the CSV export
      return new Response(res.body, { headers: { ...cors, 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) return json(data);
    if (res.status === 401) return json({ error: 'The hiring app refused the connection. Its token doesn’t match (see deploy/README.md).' }, 502);
    if (res.status === 404) return json({ error: 'That isn’t in the hiring app any more. Press Refresh.' }, 404);
    if (res.status === 429) return json({ error: 'That’s a lot of requests. Wait a minute and try again.' }, 429);
    if (res.status === 403) return json({ error: data.message && data.message !== 'This action is unauthorized.' ? data.message : 'Your hiring role doesn’t allow that.' }, 403);
    if (res.status < 500 && data.message) return json({ error: data.message, fields: data.errors }, res.status);
    throw new Error(`status ${res.status}`);
  } catch (e) {
    console.error('hiring', to.method, to.path.split('?')[0], (e as Error).message);
    return json({ error: 'The hiring app isn’t answering right now. Try again in a minute.' }, 502);
  }
});
