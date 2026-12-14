import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { backend } from './lib/backend';
import { Ctx, type AppCtx } from './lib/context';
import { play } from './lib/sounds';
import type { Store } from './lib/types';
import { resetDemo } from './lib/demoBackend';
import { fmtLongDay, today } from './lib/time';
import Login from './components/Login';
import Overview from './components/Overview';
import DepartmentView from './components/DepartmentView';
import Settings from './components/Settings';
import AppearancePanel from './components/AppearancePanel';
import { CalendarGate, CalendarPanel, needsCalendar } from './components/Calendar';
import { Avatar, Logo } from './components/ui';

const useHash = () => {
  const [hash, setHash] = useState(() => window.location.hash.replace(/^#\/?/, ''));
  useEffect(() => {
    const on = () => setHash(window.location.hash.replace(/^#\/?/, ''));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
};

export default function App() {
  const [status, setStatus] = useState<'loading' | 'signed-out' | 'ready' | 'error'>('loading');
  const [store, setStore] = useState<Store | null>(null);
  const [fatal, setFatal] = useState('');
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);
  const hash = useHash();
  const [look, setLook] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  // Sidebar minimized to icons only; remembered in this browser.
  const [mini, setMini] = useState(() => localStorage.getItem('ra-sidebar-mini') === '1');
  const toggleMini = () => setMini((m) => { localStorage.setItem('ra-sidebar-mini', m ? '0' : '1'); return !m; });
  const synced = useRef(false);


  const reload = useCallback(async () => {
    try {
      const s = await backend.load();
      if (!s) { setStore(null); setStatus('signed-out'); return; }
      if (!s.me.active) { setFatal('Your access has been turned off. Contact Kern if this is a mistake.'); setStatus('error'); return; }
      setStore(s); setStatus('ready');
    } catch (e) { setFatal((e as Error).message); setStatus('error'); }
  }, []);

  useEffect(() => { reload(); return backend.onAuthChange(reload); }, [reload]);
  // Back from Google's permission page: show the result and tidy the address bar.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const soc = q.get('social');
    if (soc) {
      const name = ({ linkedin: 'LinkedIn', tiktok: 'TikTok' } as Record<string, string>)[q.get('platform') ?? ''] ?? 'The account';
      const why: Record<string, string> = { denied: 'permission was not given', expired: 'the link expired, please try again', exchange: 'the platform refused the sign-in, please try again' };
      setToast(soc === 'connected' ? { text: `${name} connected. Numbers sync every morning.`, kind: 'ok' } : { text: `${name} wasn’t connected (${why[q.get('reason') ?? ''] ?? 'something went wrong'}).`, kind: 'error' });
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      return;
    }
    const cal = q.get('calendar');
    if (!cal) return;
    if (cal === 'finish') {
      // Take the one-time code out of the address bar first, then save the connection.
      const code = q.get('code') ?? '', st = q.get('state') ?? '';
      window.history.replaceState(null, '', window.location.pathname + window.location.hash);
      backend.calendarFinish(code, st).then(
        () => { setToast({ text: 'Google Calendar connected', kind: 'ok' }); reload(); },
        (e) => setToast({ text: (e as Error).message || 'Connecting Google Calendar failed. Please try again.', kind: 'error' }),
      );
      return;
    }
    const reasons: Record<string, string> = {
      denied: 'Google Calendar wasn’t connected (permission was not given).',
      expired: 'That connection link expired. Please try again.',
      no_refresh: 'Google didn’t give lasting access. Please try again and allow access.',
    };
    setToast(cal === 'connected' ? { text: 'Google Calendar connected', kind: 'ok' } : { text: reasons[q.get('reason') ?? ''] ?? 'Connecting Google Calendar failed. Please try again.', kind: 'error' });
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }, []);
  // Sync my calendar when I open the dashboard (if it hasn't synced in the last 10 minutes).
  useEffect(() => {
    if (status !== 'ready' || !store || synced.current) return;
    const c = store.calendarConnections.find((x) => x.user_id === store.me.id);
    if (!c || c.status !== 'connected' || !c.calendar_confirmed) return;
    synced.current = true;
    if (c.last_synced_at && Date.now() - new Date(c.last_synced_at).getTime() < 10 * 60_000) return;
    backend.calendarSync().then(reload, () => undefined);
  }, [status, store, reload]);
  useEffect(() => (status === 'ready' ? backend.subscribe(reload) : undefined), [status, reload]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);
  // Roll "today" over at Manila midnight without a manual refresh.
  useEffect(() => {
    let day = today();
    const i = setInterval(() => { if (today() !== day) { day = today(); reload(); } }, 60_000);
    return () => clearInterval(i);
  }, [reload]);

  const ctx = useMemo<AppCtx | null>(() => {
    if (!store) return null;
    const isAdmin = store.me.role === 'admin';
    const byId = new Map(store.profiles.map((p) => [p.id, p]));
    return {
      store, backend, isAdmin,
      person: (id) => (id ? byId.get(id) : undefined),
      roleName: (p) => (p ? store.roleNames.find((r) => r.id === p.role_name_id)?.name ?? (p.role === 'admin' ? 'Admin' : 'Department head') : ''),
      headsOf: (deptId) => store.heads.filter((h) => h.department_id === deptId).map((h) => byId.get(h.user_id)).filter((p): p is NonNullable<typeof p> => !!p && p.active),
      canEditDept: (deptId) => isAdmin || store.heads.some((h) => h.department_id === deptId && h.user_id === store.me.id),
      run: async (fn, success) => {
        try { await fn(); if (success) setToast({ text: success, kind: 'ok' }); await reload(); return true; }
        catch (e) { play('error'); setToast({ text: (e as Error).message, kind: 'error' }); await reload(); return false; }
      },
    };
  }, [store, reload]);

  if (status === 'loading') return <div className="center muted">Loading…</div>;
  if (status === 'signed-out') return <><Bg /><Login backend={backend} onDemo={reload} /></>;
  if (status === 'error' || !ctx) return (
    <><Bg /><main className="login-wrap"><div className="login glass"><Logo size={56} /><p className="error">{fatal}</p>
      <button className="btn btn-ghost" onClick={() => backend.signOut().then(reload)}>Sign out</button></div></main></>
  );

  const { isAdmin, store: s } = ctx;
  if (needsCalendar(ctx.store.me, ctx.store.calendarConnections)) return (
    <>
      <Bg />
      <CalendarGate backend={backend} me={ctx.store.me} conn={ctx.store.calendarConnections.find((c) => c.user_id === ctx.store.me.id)} onDone={reload} />
      {toast && <div className={`toast glass toast-${toast.kind}`} role="status">{toast.text}</div>}
    </>
  );

  const myCal = ctx.store.calendarConnections.find((c) => c.user_id === ctx.store.me.id);
  // Sidebar, in this order: Overview, the departments (Marketing, Academy, Lead Generation),
  // then Applications and Human Resource (blank for now, admin only). People & setup sits apart at the bottom.
  const tabs: { key: string; label: string; icon: IconName }[] = [
    ...(isAdmin ? [{ key: 'overview', label: 'Overview', icon: 'overview' as IconName }] : []),
    ...[...s.departments].sort((a, b) => a.sort_order - b.sort_order).map((d) => ({ key: `d/${d.slug}`, label: d.name, icon: deptIcon(d.slug) })),
    ...(isAdmin ? [
      { key: 'applications', label: 'Applications', icon: 'applications' as IconName },
      { key: 'hr', label: 'Human Resource', icon: 'hr' as IconName },
    ] : []),
  ];
  const footTabs = isAdmin ? [{ key: 'settings', label: 'People & setup', icon: 'settings' as IconName }] : [];
  const allTabs = [...tabs, ...footTabs];
  const active = allTabs.find((t) => t.key === hash)?.key ?? allTabs[0]?.key;
  const dept = active?.startsWith('d/') ? s.departments.find((d) => `d/${d.slug}` === active) : undefined;

  return (
    <Ctx.Provider value={ctx}>
      <Bg />
      <div className={`app ${mini ? 'is-mini' : ''}`}>
        <aside className="sidebar glass" aria-label="Pages">
          <div className="side-top">
            <a href="#/" className="brand" title="Remote Army Internal Team"><Logo size={36} /><span>Remote Army <em>Internal Team</em></span></a>
            <button type="button" className="side-toggle" onClick={toggleMini} aria-expanded={!mini}
              aria-label={mini ? 'Expand sidebar' : 'Minimize sidebar'} title={mini ? 'Expand sidebar' : 'Minimize sidebar'}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" />{mini ? <path d="M13 10l2 2-2 2" /> : <path d="M15 10l-2 2 2 2" />}
              </svg>
            </button>
          </div>
          <nav className="side-nav">
            {tabs.map((t) => <SideLink key={t.key} t={t} active={t.key === active} mini={mini} />)}
          </nav>
          {footTabs.length > 0 && (
            <nav className="side-nav side-foot" aria-label="Admin">
              {footTabs.map((t) => <SideLink key={t.key} t={t} active={t.key === active} mini={mini} />)}
            </nav>
          )}
        </aside>
        <div className="main-col">
        {backend.mode === 'demo' && (
          <div className="demo-bar">
            Demo mode · sample data saved only in this browser
            <button className="link" onClick={() => { resetDemo(); window.location.reload(); }}>Reset demo</button>
          </div>
        )}
        <header className="topbar">
          <span className="muted hide-sm">{fmtLongDay(today())}</span>
          <div className="topbar-right">
            <span className="me"><Avatar p={s.me} size={28} /><span className="hide-sm hide-md">{s.me.full_name}</span></span>
            <button className="btn btn-ghost btn-sm" onClick={() => setCalOpen(true)} title={myCal?.last_error ?? 'Google Calendar'}>
              <span className={`dot ${myCal?.status === 'connected' ? (myCal.last_error ? 'dot-warn' : 'dot-ok') : 'dot-off'}`} aria-hidden="true" />Calendar
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => setLook(true)}>Appearance</button>
            <button className="btn btn-ghost btn-sm" onClick={() => backend.signOut().then(reload)}>Sign out</button>
          </div>
        </header>
        <main className="content" key={active}>
          {tabs.length === 0 ? (
            <div className="card glass"><p>You don’t head any department yet. Ask Kern to add you to one.</p></div>
          ) : active === 'overview' ? <Overview />
            : active === 'settings' ? <Settings />
            : active === 'applications' ? <BlankPage title="Applications" />
            : active === 'hr' ? <BlankPage title="Human Resource" />
            : dept ? <DepartmentView dept={dept} /> : null}
        </main>
        </div>
      </div>
      {look && <AppearancePanel onClose={() => setLook(false)} />}
      {calOpen && <CalendarPanel onClose={() => setCalOpen(false)} />}
      {toast && <div className={`toast glass toast-${toast.kind}`} role="status">{toast.text}</div>}
    </Ctx.Provider>
  );
}

function BlankPage({ title }: { title: string }) {
  return <div className="page-head"><h1>{title}</h1><p className="muted">Nothing here yet.</p></div>;
}

type IconName = 'overview' | 'marketing' | 'academy' | 'leads' | 'dept' | 'applications' | 'hr' | 'settings';
const deptIcon = (slug: string): IconName => (slug === 'marketing' ? 'marketing' : slug.startsWith('academy') ? 'academy' : slug.startsWith('lead') ? 'leads' : 'dept');
const ICONS: Record<IconName, string> = {
  overview: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  marketing: 'M4 10v4h3l6 4V6L7 10H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  academy: 'M2 9l10-5 10 5-10 5-10-5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5',
  leads: 'M3 4h18l-7 8v6l-4 2v-8L3 4z',
  dept: 'M4 20V8l8-4 8 4v12M9 20v-6h6v6',
  applications: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7',
  hr: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.5-3.5 3.2-6 6.5-6s6 2.5 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14c2 .8 3.3 3 3.5 6',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};
function SideLink({ t, active, mini }: { t: { key: string; label: string; icon: IconName }; active: boolean; mini: boolean }) {
  return (
    <a href={`#/${t.key}`} className={`side-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} title={mini ? t.label : undefined}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[t.icon]} /></svg>
      <span>{t.label}</span>
    </a>
  );
}

function Bg() {
  return <div className="bg" aria-hidden="true"><span className="blob b4" /><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /><span className="blob b5" /></div>;
}
