// Supabase Edge Function: Social Analytics sync and platform connections.
// Deploy with --no-verify-jwt (LinkedIn's and TikTok's redirect back has no Supabase login); every
// other request checks the caller's Supabase session or the cron secret itself.
//
// Secrets (supabase secrets set …) — never in the code, the repository or the browser:
//   CRON_SECRET, APP_URL, SOCIAL_STATE_SECRET (any long random string)
//   Meta:     META_PAGE_ACCESS_TOKEN, META_PAGE_ID, META_IG_USER_ID
//   LinkedIn: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET, LINKEDIN_ORG_ID
//             (optional LINKEDIN_ACCESS_TOKEN / LINKEDIN_REFRESH_TOKEN instead of clicking Connect)
//   TikTok:   TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET
//             (optional TIKTOK_ACCESS_TOKEN / TIKTOK_REFRESH_TOKEN instead of clicking Connect)
// Tokens from Connect are kept in the social_secrets table, which only the server can read.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  facebook, instagram, linkedin, tiktok, runPlatform, platformError, manilaDay,
  type Http, type Platform, type PlatformData, type RunResult, type SyncStore,
} from './platforms.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const SUPABASE_URL = env('SUPABASE_URL');
const REDIRECT_URI = `${SUPABASE_URL}/functions/v1/social`;
const APP_URL = env('APP_URL') || 'http://localhost:5173';
const REFRESH_LIMIT_MIN = 15;
const PLATFORMS: Platform[] = ['facebook', 'instagram', 'linkedin', 'tiktok'];

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const adminDb = () => createClient(SUPABASE_URL, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>) { const { data, error } = await p; if (error) throw new Error(error.message); return data; }

// --- HTTP client that turns platform errors into readable ones ---------------
const http: Http = {
  async get(url, headers) {
    const res = await fetch(url, { headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || (body as any)?.error?.code === 190) throw platformError(res.status, body);
    return body;
  },
  async post(url, payload, headers) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(payload) });
    const body = await res.json().catch(() => ({}));
    const ttErr = (body as any)?.error;
    if (!res.ok || (ttErr?.code && ttErr.code !== 'ok')) throw platformError(res.status === 200 && /token/i.test(ttErr?.code ?? '') ? 401 : res.status, body);
    return body;
  },
};

// --- signed "state" for the OAuth redirect ----------------------------------
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmac(data: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env('SOCIAL_STATE_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))));
}
async function makeState(platform: string, returnTo: string) {
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ p: platform, r: returnTo, exp: Date.now() + 15 * 60_000 })));
  return `${payload}.${await hmac(payload)}`;
}
async function readState(state: string): Promise<{ p: Platform; r: string } | null> {
  const [payload, sig] = state.split('.');
  if (!payload || !sig || !env('SOCIAL_STATE_SECRET') || sig !== await hmac(payload)) return null;
  const s = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
  return s.exp > Date.now() ? s : null;
}
function safeReturn(url: string) {
  try {
    const u = new URL(url);
    if (u.origin === new URL(APP_URL).origin || u.hostname === 'localhost' || u.hostname === '127.0.0.1') return u.origin + u.pathname;
  } catch { /* fall through */ }
  return APP_URL;
}

// --- tokens -----------------------------------------------------------------
interface Secret { access_token: string; refresh_token: string | null; expires_at: string | null }
const expiresAt = (sec?: number) => (sec ? new Date(Date.now() + sec * 1000).toISOString() : null);

async function formPost(url: string, params: Record<string, string>) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw platformError(res.status === 200 ? 400 : res.status, body);
  return body as { access_token: string; expires_in?: number; refresh_token?: string; open_id?: string };
}
const exchange: Record<'linkedin' | 'tiktok', (p: Record<string, string>) => Promise<{ access_token: string; expires_in?: number; refresh_token?: string; open_id?: string }>> = {
  linkedin: (p) => formPost('https://www.linkedin.com/oauth/v2/accessToken', { client_id: env('LINKEDIN_CLIENT_ID'), client_secret: env('LINKEDIN_CLIENT_SECRET'), ...p }),
  tiktok: (p) => formPost('https://open.tiktokapis.com/v2/oauth/token/', { client_key: env('TIKTOK_CLIENT_KEY'), client_secret: env('TIKTOK_CLIENT_SECRET'), ...p }),
};

/** A working token for LinkedIn/TikTok: from Connect (social_secrets) or the secrets store, refreshed when close to expiry. */
async function oauthToken(db: SupabaseClient, platform: 'linkedin' | 'tiktok'): Promise<string | null> {
  const upper = platform.toUpperCase();
  let s = await must(db.from('social_secrets').select('access_token,refresh_token,expires_at').eq('platform', platform).maybeSingle()) as Secret | null;
  if (!s && env(`${upper}_ACCESS_TOKEN`)) s = { access_token: env(`${upper}_ACCESS_TOKEN`), refresh_token: env(`${upper}_REFRESH_TOKEN`) || null, expires_at: null };
  if (!s) return null;
  const soon = !s.expires_at || new Date(s.expires_at).getTime() - Date.now() < 24 * 3600_000;
  if (soon && s.refresh_token) {
    const t = await exchange[platform]({ grant_type: 'refresh_token', refresh_token: s.refresh_token });
    s = { access_token: t.access_token, refresh_token: t.refresh_token ?? s.refresh_token, expires_at: expiresAt(t.expires_in) };
    await must(db.from('social_secrets').upsert({ platform, ...s, updated_at: new Date().toISOString() }));
  }
  return s.access_token;
}

// --- store ------------------------------------------------------------------
function dbStore(db: SupabaseClient, accounts: Map<Platform, string>): SyncStore {
  return {
    async saveDaily(platform, rows) {
      if (!rows.length) return 0;
      await must(db.from('social_daily_metrics').upsert(rows.map((r) => ({ ...r, account_id: accounts.get(platform), source: 'api' })), { onConflict: 'account_id,date,source' }));
      return rows.length;
    },
    async savePosts(platform, posts, today) {
      if (!posts.length) return 0;
      // Owner and task link are left alone, so what Kai set by hand survives every sync.
      const saved = await must(db.from('social_posts').upsert(posts.map(({ metrics: _m, ...p }) => ({ ...p, account_id: accounts.get(platform), source: 'api' })), { onConflict: 'account_id,external_post_id' })
        .select('id,external_post_id')) as { id: string; external_post_id: string }[];
      const idOf = new Map(saved.map((p) => [p.external_post_id, p.id]));
      const metrics = posts.filter((p) => idOf.has(p.external_post_id)).map((p) => ({ post_id: idOf.get(p.external_post_id), date: today, source: 'api', ...p.metrics }));
      if (metrics.length) await must(db.from('social_post_metrics').upsert(metrics, { onConflict: 'post_id,date,source' }));
      return posts.length + metrics.length;
    },
  };
}

/** Each platform runs on its own: one failing never stops the others. */
async function syncAll(db: SupabaseClient): Promise<RunResult[]> {
  const today = manilaDay(Date.now());
  const accounts = new Map((await must(db.from('social_accounts').select('id,platform')) as { id: string; platform: Platform }[]).map((a) => [a.platform, a.id]));
  const store = dbStore(db, accounts);
  const meta = env('META_PAGE_ACCESS_TOKEN');
  const fetchers: Record<Platform, () => Promise<(() => Promise<PlatformData>) | null>> = {
    facebook: async () => (meta && env('META_PAGE_ID') ? () => facebook(http, env('META_PAGE_ID'), meta, today) : null),
    instagram: async () => (meta && env('META_IG_USER_ID') ? () => instagram(http, env('META_IG_USER_ID'), meta, today) : null),
    linkedin: async () => { const t = env('LINKEDIN_ORG_ID') ? await oauthToken(db, 'linkedin') : null; return t ? () => linkedin(http, env('LINKEDIN_ORG_ID'), t, today) : null; },
    tiktok: async () => { const t = await oauthToken(db, 'tiktok'); return t ? () => tiktok(http, t, today) : null; },
  };
  const results: RunResult[] = [];
  for (const platform of PLATFORMS) {
    const run = await must(db.from('sync_runs').insert({ platform }).select('id').single()) as { id: string };
    let r: RunResult;
    try { r = await runPlatform(platform, await fetchers[platform](), store, today); }
    catch (e) { r = { platform, status: 'auth', rows: 0, error: `Could not refresh the access token: ${(e as Error).message}`, warnings: [] }; }
    results.push(r);
    await db.from('sync_runs').update({
      finished_at: new Date().toISOString(), status: r.status === 'auth' ? 'error' : r.status, rows_written: r.rows,
      error_message: r.error ?? (r.warnings.length ? r.warnings.slice(0, 3).join(' · ').slice(0, 500) : null),
    }).eq('id', run.id);
    if (r.status === 'ok') await db.from('social_accounts').update({ mode: 'api', status: 'connected', last_synced_at: new Date().toISOString(), last_error: null }).eq('platform', platform);
    else if (r.status === 'auth') await db.from('social_accounts').update({ status: 'needs_reconnect', last_error: r.error }).eq('platform', platform);
    else if (r.status === 'error') await db.from('social_accounts').update({ status: 'error', last_error: r.error }).eq('platform', platform);
  }
  return results;
}

// --- request handling -------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const db = adminDb();
  const url = new URL(req.url);

  // LinkedIn / TikTok send Kern back here after they allow access.
  if (req.method === 'GET') {
    const state = await readState(url.searchParams.get('state') ?? '');
    const back = (q: string) => Response.redirect(`${safeReturn(state?.r ?? APP_URL)}?${q}#/settings`, 302);
    if (!state || (state.p !== 'linkedin' && state.p !== 'tiktok')) return back('social=error&reason=expired');
    if (url.searchParams.get('error')) return back(`social=error&platform=${state.p}&reason=denied`);
    try {
      const t = await exchange[state.p]({ grant_type: 'authorization_code', code: url.searchParams.get('code') ?? '', redirect_uri: REDIRECT_URI });
      await must(db.from('social_secrets').upsert({ platform: state.p, access_token: t.access_token, refresh_token: t.refresh_token ?? null, expires_at: expiresAt(t.expires_in), updated_at: new Date().toISOString() }));
      await must(db.from('social_accounts').update({ status: 'connected', mode: 'api', last_error: null, ...(t.open_id ? { external_id: t.open_id } : {}) }).eq('platform', state.p));
      await syncAll(db);
      return back(`social=connected&platform=${state.p}`);
    } catch (e) {
      console.error(e);
      return back(`social=error&platform=${state.p}&reason=exchange`);
    }
  }

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty */ }

  // Daily 06:00 Manila run (pg_cron → pg_net), authenticated by a shared secret.
  if (body.action === 'sync_all') {
    if (!env('CRON_SECRET') || req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'Forbidden' }, 403);
    return json({ ok: true, results: await syncAll(db) });
  }

  const caller = createClient(SUPABASE_URL, env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false },
  });
  const { data: u } = await caller.auth.getUser();
  if (!u?.user) return json({ error: 'Please sign in again.' }, 401);
  const { data: isAdmin } = await caller.rpc('is_admin');
  if (!isAdmin) return json({ error: 'Only Kern can refresh or connect social accounts.' }, 403);

  try {
    switch (body.action) {
      case 'sync': {
        const last = await must(db.from('sync_runs').select('started_at').order('started_at', { ascending: false }).limit(1).maybeSingle()) as { started_at: string } | null;
        const mins = last ? (Date.now() - new Date(last.started_at).getTime()) / 60_000 : Infinity;
        if (mins < REFRESH_LIMIT_MIN) return json({ error: `Refreshed ${Math.floor(mins)} min ago. You can refresh again in ${Math.ceil(REFRESH_LIMIT_MIN - mins)} min.` }, 429);
        return json({ ok: true, results: await syncAll(db) });
      }
      case 'connect_url': {
        const p = body.platform;
        if (!env('SOCIAL_STATE_SECRET')) return json({ error: 'SOCIAL_STATE_SECRET is not set (see README).' }, 400);
        const state = await makeState(String(p), String(body.return_to ?? APP_URL));
        if (p === 'linkedin') {
          if (!env('LINKEDIN_CLIENT_ID')) return json({ error: 'LinkedIn isn’t set up yet: add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET once LinkedIn approves the app (see README).' }, 400);
          const q = new URLSearchParams({ response_type: 'code', client_id: env('LINKEDIN_CLIENT_ID'), redirect_uri: REDIRECT_URI, state, scope: 'r_organization_social rw_organization_admin' });
          return json({ url: `https://www.linkedin.com/oauth/v2/authorization?${q}` });
        }
        if (p === 'tiktok') {
          if (!env('TIKTOK_CLIENT_KEY')) return json({ error: 'TikTok isn’t set up yet: add TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET once TikTok approves the app (see README).' }, 400);
          const q = new URLSearchParams({ client_key: env('TIKTOK_CLIENT_KEY'), response_type: 'code', redirect_uri: REDIRECT_URI, state, scope: 'user.info.basic,user.info.stats,video.list' });
          return json({ url: `https://www.tiktok.com/v2/auth/authorize/?${q}` });
        }
        return json({ error: 'Facebook and Instagram connect with a Page access token saved as a secret (see README).' }, 400);
      }
      case 'disconnect': {
        const p = body.platform as Platform;
        if (!PLATFORMS.includes(p)) return json({ error: 'Unknown platform' }, 400);
        await db.from('social_secrets').delete().eq('platform', p);
        await must(db.from('social_accounts').update({ mode: 'manual', status: p === 'linkedin' || p === 'tiktok' ? 'pending_approval' : 'not_connected', last_error: null }).eq('platform', p));
        return json({ ok: true });
      }
    }
    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
