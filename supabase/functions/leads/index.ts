// Supabase Edge Function: reads the Notion lead tracker for Lead Generation → Leads → Import → "Notion key".
// The person types their key for one import. It is sent on to Notion and nowhere else: never saved, logged or returned.
// Access: the people of the Leads page (Kern and the Lead Generation head); the database decides, with the caller's own login.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkKey, readPage } from './notion.ts';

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
  const body = await req.json().catch(() => ({}));
  const caller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  });
  const { data: u } = await caller.auth.getUser();
  if (!u?.user) return json({ error: 'Please sign in again.' }, 401);
  const { data: allowed } = await caller.rpc('can_access_leads');
  if (allowed !== true) return json({ error: 'You don’t have access to the leads.' }, 403);
  try {
    const key = checkKey(body.key);
    return json(await readPage(async (path, ask) => {
      const res = await fetch(`https://api.notion.com/v1${path}`, {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' }, body: JSON.stringify(ask), signal: AbortSignal.timeout(30_000),
      }).catch(() => { throw Object.assign(new Error('Notion can’t be reached. Check the internet connection and try again.'), { status: 502 }); });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    }, body));
  } catch (e) { const err = e as Error & { status?: number }; return json({ error: err.message }, err.status ?? 502); }
});
