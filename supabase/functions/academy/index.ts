// Supabase Edge Function: the Academy members list, read live from the Notion database
// "VA Academy Members", adding and editing members, and the enrollees sheet (read it, add an entry, set a Status;
// approving someone adds them to the members). Notion and the sheet stay the sources of truth.
//
// Access: Kern, or the Academy head (with a connected calendar), the same rule as the Academy tab.
// The check uses the caller's own login, so the database's access rules decide.
//
// Secrets (supabase secrets set …) — never in the code, the repository or the browser:
//   NOTION_TOKEN            internal integration secret; share the database with the integration
//   NOTION_ACADEMY_SOURCE   the database's data source ID (Notion → database ⋯ → Manage data sources → Copy ID)
//   Enrollees (Google Sheet; the dashboard reads it and sets the Status column):
//   GOOGLE_SERVICE_ACCOUNT_JSON   the whole key file of a Google Cloud service account
//   ENROLLEES_SHEET_ID            the ID in the sheet's link (…/spreadsheets/d/<ID>/edit)
//   ENROLLEES_RANGE               optional, default 'Form Responses 1'!B1:M
import { createClient } from 'npm:@supabase/supabase-js@2';
import { DEFAULT_RANGE, addEnrollee, alreadyMember, enrolleeToMember, readEnrollees, setEnrolleeStatus } from './sheets.ts';
import { NOTION_VERSION, fromNotion, inSource, patchToNotion, toNotion, topicsFrom, validate, validatePatch, type Member } from './notion.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const ACADEMY_SLUG = 'academy-coaching';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

async function notion(path: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown) {
  const res = await fetch(`https://api.notion.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${env('NOTION_TOKEN')}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = res.status === 401 ? 'The Notion key is wrong or was removed. Update NOTION_TOKEN (see README).'
      : res.status === 404 ? 'Notion can’t find the Academy members database. Share it with the integration and check NOTION_ACADEMY_SOURCE.'
      : res.status === 429 ? 'Notion is busy. Try again in a minute.'
      : `Notion error: ${(data as { message?: string }).message ?? res.status}`;
    throw Object.assign(new Error(msg), { status: res.status === 429 ? 429 : 502 });
  }
  return data as any;
}

async function listMembers(): Promise<Member[]> {
  const src = env('NOTION_ACADEMY_SOURCE');
  const out: Member[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 50; page++) { // up to 5,000 members
    const r = await notion(`/data_sources/${src}/query`, 'POST', { page_size: 100, start_cursor: cursor, sorts: [{ property: 'Name', direction: 'ascending' }] });
    out.push(...(r.results ?? []).filter((p: any) => p.object === 'page' && !p.in_trash && !p.archived).map(fromNotion));
    if (!r.has_more) break;
    cursor = r.next_cursor;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  const body = await req.json().catch(() => ({}));

  const caller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  });
  const { data: u } = await caller.auth.getUser();
  if (!u?.user) return json({ error: 'Please sign in again.' }, 401);
  // Row-level security only returns the Academy department to people allowed to see it.
  const { data: dept } = await caller.from('departments').select('id').eq('slug', ACADEMY_SLUG).maybeSingle();
  if (!dept) return json({ error: 'You don’t have access to the Academy pages.' }, 403);

  if (body.action === 'enrollees') {
    if (!env('GOOGLE_SERVICE_ACCOUNT_JSON') || !env('ENROLLEES_SHEET_ID')) return json({ error: 'The enrollees sheet isn’t connected yet (see README, “Academy enrollees”).' }, 400);
    try { return json(await readEnrollees(env('GOOGLE_SERVICE_ACCOUNT_JSON'), env('ENROLLEES_SHEET_ID'), env('ENROLLEES_RANGE') || DEFAULT_RANGE)); }
    catch (e) { return json({ error: (e as Error).message }, 502); }
  }

  if (body.action === 'enrollee_status' || body.action === 'enrollee_add') {
    if (!env('GOOGLE_SERVICE_ACCOUNT_JSON') || !env('ENROLLEES_SHEET_ID')) return json({ error: 'The enrollees sheet isn’t connected yet (see README, “Academy enrollees”).' }, 400);
    const adminDb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
    const adding = body.action === 'enrollee_add';
    let result: { row: string[]; row_number: number };
    try {
      const args = [env('GOOGLE_SERVICE_ACCOUNT_JSON'), env('ENROLLEES_SHEET_ID'), env('ENROLLEES_RANGE') || DEFAULT_RANGE] as const;
      result = adding ? await addEnrollee(...args, body.values) : await setEnrolleeStatus(...args, body);
    } catch (e) { const err = e as Error & { status?: number }; return json({ error: err.message }, err.status ?? (/Pick|Unknown|Enter|valid|contact number|too long|Fill in/.test(err.message) ? 400 : 502)); }
    const { row } = result;
    const who = row[4] || row[3] || `row ${result.row_number}`;
    await adminDb.from('activity_log').insert({ user_id: u.user.id, department_id: dept.id, action: adding ? 'created' : 'update', entity: 'enrollee', entity_id: null,
      summary: adding ? `${who}${row[0] ? ` (${row[0].toLowerCase()})` : ''}` : `${who}: status ${row[0].toLowerCase()}` });
    // Approved → add to the Academy members in Notion, unless they're already there.
    let member: { added: Member | null; existing: boolean; error?: string } = { added: null, existing: false };
    if (row[0] === 'APPROVED') {
      const saved = adding ? 'The entry was added' : 'The status was saved';
      if (!env('NOTION_TOKEN') || !env('NOTION_ACADEMY_SOURCE')) member.error = `${saved}, but the Notion connection isn’t set up, so they weren’t added to Members.`;
      else {
        try {
          const m = enrolleeToMember(row);
          if (alreadyMember(m, await listMembers())) member.existing = true;
          else {
            const page = await notion('/pages', 'POST', { parent: { type: 'data_source_id', data_source_id: env('NOTION_ACADEMY_SOURCE') }, properties: toNotion(m) });
            member.added = fromNotion(page);
            await adminDb.from('activity_log').insert({ user_id: u.user.id, department_id: dept.id, action: 'created', entity: 'academy member', entity_id: null, summary: `${m.name} (approved enrollee)` });
          }
        } catch (e) { member.error = `${saved}, but adding them to Members failed: ${(e as Error).message}`; }
      }
    }
    return json({ row, row_number: result.row_number, member });
  }

  if (!env('NOTION_TOKEN') || !env('NOTION_ACADEMY_SOURCE')) return json({ error: 'The Notion connection isn’t set up yet (see README, “Academy members”).' }, 400);

  try {
    const schema = await notion(`/data_sources/${env('NOTION_ACADEMY_SOURCE')}`, 'GET');
    const topics = topicsFrom(schema);
    if (body.action === 'list') return json({ members: await listMembers(), topics });
    if (body.action === 'create') {
      const m = validate(body.member ?? {}, topics);
      const page = await notion('/pages', 'POST', { parent: { type: 'data_source_id', data_source_id: env('NOTION_ACADEMY_SOURCE') }, properties: toNotion(m) });
      const adminDb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
      await adminDb.from('activity_log').insert({ user_id: u.user.id, department_id: dept.id, action: 'created', entity: 'academy member', entity_id: null, summary: m.name });
      return json({ member: fromNotion(page) });
    }
    if (body.action === 'update') {
      const id = String(body.id ?? '');
      if (!/^[0-9a-f-]{32,36}$/i.test(id)) return json({ error: 'Unknown member.' }, 400);
      const current = await notion(`/pages/${id}`, 'GET');
      if (!inSource(current, env('NOTION_ACADEMY_SOURCE')) || current.in_trash || current.archived) return json({ error: 'That member isn’t in the Academy list any more. Press Refresh.' }, 404);
      const patch = validatePatch(body.patch ?? {}, topics);
      const page = await notion(`/pages/${id}`, 'PATCH', { properties: patchToNotion(patch) });
      const member = fromNotion(page);
      const adminDb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
      const what = Object.keys(patch).map((k) => k.replace('_', ' ')).join(', ');
      await adminDb.from('activity_log').insert({ user_id: u.user.id, department_id: dept.id, action: 'update', entity: 'academy member', entity_id: null, summary: `${member.name}: ${what}` });
      return json({ member });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    const err = e as Error & { status?: number };
    return json({ error: err.message }, err.status ?? (err.message.startsWith('Notion') ? 502 : 400));
  }
});
