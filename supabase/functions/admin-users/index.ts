// Supabase Edge Function: admin-only user management (invite, deactivate, reactivate).
// Runs on Supabase's servers so the service-role key never reaches the browser.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Check the caller is an active admin, using their own session.
  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false },
  });
  const { data: userData } = await caller.auth.getUser();
  const { data: isAdmin, error: adminErr } = await caller.rpc('is_admin');
  if (!userData?.user || adminErr || !isAdmin) return json({ error: 'Only an admin can do this.' }, 403);
  const callerId = userData.user.id;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const log = (action: string, userId: string | null, summary: string) =>
    admin.from('activity_log').insert({ user_id: callerId, action, entity: 'user', entity_id: userId, summary });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }

  if (body.action === 'invite') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const fullName = String(body.full_name ?? '').trim();
    const departmentIds = Array.isArray(body.department_ids) ? body.department_ids.map(String) : [];
    const redirectTo = typeof body.redirect_to === 'string' ? body.redirect_to : undefined;
    const roleNameId = typeof body.role_name_id === 'string' && body.role_name_id ? body.role_name_id : undefined;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter a valid email.' }, 400);

    const { data: existing } = await admin.from('profiles').select('id').eq('email', email).maybeSingle();
    let userId = existing?.id as string | undefined;
    if (!userId) {
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: fullName },
        redirectTo,
      });
      if (error || !data.user) return json({ error: error?.message ?? 'Invite failed' }, 400);
      userId = data.user.id;
    }
    const { error: pErr } = await admin.from('profiles')
      .upsert({ id: userId, email, full_name: fullName || email.split('@')[0], active: true, ...(roleNameId ? { role_name_id: roleNameId } : {}) }, { onConflict: 'id' });
    if (pErr) return json({ error: pErr.message }, 400);
    await admin.from('department_heads').delete().eq('user_id', userId);
    if (departmentIds.length) {
      const { error: hErr } = await admin.from('department_heads')
        .insert(departmentIds.map((department_id: string) => ({ department_id, user_id: userId })));
      if (hErr) return json({ error: hErr.message }, 400);
    }
    await log('invited', userId, fullName || email);
    return json({ ok: true, user_id: userId, already_existed: !!existing });
  }

  if (body.action === 'set_active') {
    const userId = String(body.user_id ?? '');
    const active = !!body.active;
    if (userId === callerId && !active) return json({ error: 'You cannot deactivate yourself.' }, 400);
    // Update the profile first: the database refuses if this would leave nobody with full access.
    const { data: p, error } = await admin.from('profiles').update({ active }).eq('id', userId).select('full_name, email').single();
    if (error) return json({ error: error.message }, 400);
    const { error: bErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' });
    if (bErr) return json({ error: bErr.message }, 400);
    await log(active ? 'reactivated' : 'deactivated', userId, p.full_name || p.email);
    return json({ ok: true });
  }

  return json({ error: 'Unknown action' }, 400);
});
