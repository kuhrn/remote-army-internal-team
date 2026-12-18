// Supabase Edge Function: Human Resource pages.
//   Birthdays         live from the Notion database "Birthdays" (Name, Date, Notes); add and edit entries.
//   Client Directory  live from the client list Google Sheet; edit any cell and add clients.
//   Employee Directory  live from the employee Google Sheet; edit any cell, add employees and add new fields (columns).
//   Money and government-ID columns (rates, payment, tax, SSS, PhilHealth, Pag-IBIG, bank) are left out of both
//   here and never sent to the browser.
// Notion and the sheet stay the sources of truth.
//
// Access: admins only (Kern), the same rule as the Human Resource page. The check uses the caller's own login.
//
// Secrets (supabase secrets set …) — never in the code, the repository or the browser:
//   NOTION_TOKEN              internal integration secret (the same one as the Academy members); share the
//                             Birthdays database with the integration
//   NOTION_BIRTHDAYS_SOURCE   the database's data source ID (Notion → database ⋯ → Manage data sources → Copy ID)
//   GOOGLE_SERVICE_ACCOUNT_JSON  the same Google service account as the Academy enrollees; share the client
//                             sheet with its email as Editor
//   CLIENTS_SHEET_ID          the ID in the client sheet's link (…/spreadsheets/d/<ID>/edit)
//   CLIENTS_RANGE             optional, e.g. 'Clients'!A1:Z (default: columns A–Z of the first tab)
//   EMPLOYEES_SHEET_ID        the ID in the employee sheet's link (share it with the service account as Editor too)
//   EMPLOYEES_RANGE           optional, like CLIENTS_RANGE
import { createClient } from 'npm:@supabase/supabase-js@2';
import { fromNotion, inSource, toNotion, validate, type Birthday, type BirthdayInput } from './birthdays.ts';
import { addSheetColumn, addSheetRow, CLIENTS, EMPLOYEES, readSheet, setSheetCell } from './clients.ts';

const NOTION_VERSION = '2025-09-03';
const env = (k: string) => Deno.env.get(k) ?? '';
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
      : res.status === 404 ? 'Notion can’t find the Birthdays database. Share it with the integration and check NOTION_BIRTHDAYS_SOURCE.'
      : res.status === 429 ? 'Notion is busy. Try again in a minute.'
      : `Notion error: ${(data as { message?: string }).message ?? res.status}`;
    throw Object.assign(new Error(msg), { status: res.status === 429 ? 429 : 502 });
  }
  // deno-lint-ignore no-explicit-any
  return data as any;
}

async function listBirthdays(): Promise<Birthday[]> {
  const out: Birthday[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page++) { // up to 2,000 people
    const r = await notion(`/data_sources/${env('NOTION_BIRTHDAYS_SOURCE')}/query`, 'POST', { page_size: 100, start_cursor: cursor, sorts: [{ property: 'Name', direction: 'ascending' }] });
    // deno-lint-ignore no-explicit-any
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
  const { data: isAdmin, error: adminErr } = await caller.rpc('is_admin');
  if (adminErr || !isAdmin) return json({ error: 'Only an admin can see the Human Resource pages.' }, 403);

  const adminDb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const logAs = (entity: string) => (action: string, summary: string) => adminDb.from('activity_log').insert({ user_id: u.user.id, department_id: null, action, entity, entity_id: null, summary });

  // Client Directory (clients, client_update, client_add) and Employee Directory (employees, employee_update, employee_add).
  const m = /^(client|employee)s?(?:_(update|add|add_field))?$/.exec(String(body.action ?? ''));
  if (m && (body.action === `${m[1]}s` || m[2])) {
    const isEmp = m[1] === 'employee';
    const dir = isEmp ? EMPLOYEES : CLIENTS;
    const [idVar, rangeVar] = isEmp ? ['EMPLOYEES_SHEET_ID', 'EMPLOYEES_RANGE'] : ['CLIENTS_SHEET_ID', 'CLIENTS_RANGE'];
    if (!env('GOOGLE_SERVICE_ACCOUNT_JSON') || !env(idVar)) return json({ error: `The ${dir.label} isn’t connected yet (see README, “Human Resource: ${isEmp ? 'Employee' : 'Client'} Directory”).` }, 400);
    const args = [dir, env('GOOGLE_SERVICE_ACCOUNT_JSON'), env(idVar), env(rangeVar)] as const;
    const log = logAs(dir.what);
    try {
      if (!m[2]) return json(await readSheet(...args));
      if (m[2] === 'update') {
        const res = await setSheetCell(...args, body);
        await log('update', `${res.label || `row ${res.row_number}`}: ${String(body.header ?? 'details')}`.slice(0, 300));
        return json(res);
      }
      if (m[2] === 'add_field') {
        const res = await addSheetColumn(...args, body.name);
        await log('update', `New field “${res.header}” (column ${res.column})`);
        return json(res);
      }
      const res = await addSheetRow(...args, body.values);
      await log('created', res.label || `row ${res.row_number}`);
      return json(res);
    } catch (e) {
      const err = e as Error & { status?: number };
      return json({ error: err.message }, err.status ?? (/^(Enter|Fill|Unknown|There’s already|A field name|Pay, rate)|look like|at most|no free column|has data but/.test(err.message) ? 400 : 502));
    }
  }

  if (!env('NOTION_TOKEN') || !env('NOTION_BIRTHDAYS_SOURCE')) return json({ error: 'The Birthdays database isn’t connected yet (see README, “Human Resource: Birthdays”).' }, 400);
  const log = logAs('birthday');

  try {
    if (body.action === 'birthdays') return json({ birthdays: await listBirthdays() });
    if (body.action === 'birthday_create') {
      const b = validate(body.birthday ?? {}) as BirthdayInput;
      const page = await notion('/pages', 'POST', { parent: { type: 'data_source_id', data_source_id: env('NOTION_BIRTHDAYS_SOURCE') }, properties: toNotion(b) });
      await log('created', b.name);
      return json({ birthday: fromNotion(page) });
    }
    if (body.action === 'birthday_update') {
      const id = String(body.id ?? '');
      if (!/^[0-9a-f-]{32,36}$/i.test(id)) return json({ error: 'Unknown entry.' }, 400);
      const current = await notion(`/pages/${id}`, 'GET');
      if (!inSource(current, env('NOTION_BIRTHDAYS_SOURCE')) || current.in_trash || current.archived) return json({ error: 'That entry isn’t in the Birthdays list any more. Press Refresh.' }, 404);
      const patch = validate(body.patch ?? {}, true);
      const saved = fromNotion(await notion(`/pages/${id}`, 'PATCH', { properties: toNotion(patch) }));
      await log('update', `${saved.name}: ${Object.keys(patch).join(', ')}`);
      return json({ birthday: saved });
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    const err = e as Error & { status?: number };
    return json({ error: err.message }, err.status ?? (err.message.startsWith('Notion') ? 502 : 400));
  }
});
