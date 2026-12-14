import { useEffect, useState } from 'react';
import type { Backend, CalendarChoice, CalendarConnection, Department, Profile } from '../lib/types';
import { useApp } from '../lib/context';
import { addDays, fmtLongDay, fmtTime, fmtWhen, today } from '../lib/time';
import { Avatar, Badge, Empty, Logo, Modal, Section, firstName } from './ui';

export const needsCalendar = (me: Profile, conns: CalendarConnection[]) => {
  if (me.role === 'admin') return false;
  const c = conns.find((x) => x.user_id === me.id);
  return !c || c.status !== 'connected' || !c.calendar_confirmed;
};

const GoogleG = () => (
  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2 5.1-4.4 6.7v5.6h7.1c4.2-3.8 6.5-9.5 6.5-16.3z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.6c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.8C8.1 41.1 15.5 46 24 46z"/><path fill="#FBBC05" d="M11.8 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2V14H4.5C3 17 2.2 20.4 2.2 24s.8 7 2.3 10l7.3-5.8z"/><path fill="#EA4335" d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.8c1.7-5.2 6.5-9 12.2-9z"/></svg>
);

async function startConnect(backend: Backend, onDone: () => void) {
  const url = await backend.calendarConnect(window.location.origin + window.location.pathname);
  if (url) window.location.assign(url); // Google sign-in, then back here
  else onDone();                         // demo mode connects instantly
}

/** Calendar picker: which of their Google calendars to sync (e.g. "Academy – Carol" in support@). */
function ChooseCalendar({ backend, current, onChosen }: { backend: Backend; current?: string; onChosen: () => void }) {
  const [list, setList] = useState<CalendarChoice[] | null>(null);
  const [pick, setPick] = useState(current ?? 'primary');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { backend.calendarList().then(setList, (e) => setErr((e as Error).message)); }, [backend]);
  if (err) return <p className="error">{err}</p>;
  if (!list) return <p className="muted small">Loading your calendars…</p>;
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr('');
      try { await backend.calendarChoose(pick); onChosen(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
    }}>
      <fieldset className="calendar-choices">
        <legend className="small">Which calendar is yours for work?</legend>
        {list.map((c) => (
          <label key={c.id} className="check calendar-choice">
            <input type="radio" name="cal" value={c.id} checked={pick === c.id} onChange={() => setPick(c.id)} />
            <span>{c.name}{c.primary ? <span className="muted"> (main calendar)</span> : null}</span>
          </label>
        ))}
      </fieldset>
      <p className="muted small">If you share the support@ account, pick your own calendar there (e.g. “Academy – Carol”). Your events from it show in the dashboard, and your dashboard tasks are added to it.</p>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Syncing…' : 'Use this calendar'}</button>
    </form>
  );
}

/** Full-screen step that department heads must finish before using the dashboard. */
export function CalendarGate({ backend, me, conn, onDone }: { backend: Backend; me: Profile; conn?: CalendarConnection; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const step = !conn || conn.status !== 'connected' ? 'connect' : 'choose';
  return (
    <main className="login-wrap">
      <div className="login glass gate">
        <Logo size={56} />
        <h1>{step === 'connect' ? 'Connect your Google Calendar' : 'Choose your calendar'}</h1>
        {step === 'connect' ? (
          <>
            {conn?.status === 'revoked'
              ? <p className="error">Your calendar connection stopped working (access was removed or expired). Please connect it again to keep using the dashboard.</p>
              : <p className="muted">Hi {firstName(me)}! Connecting your calendar is required to use the dashboard.</p>}
            <ul className="gate-points small">
              <li>Your upcoming events show next to your to-do list.</li>
              <li>Events titled like <code>[{firstName(me)}] Mock interview</code> become tasks automatically.</li>
              <li>Your dashboard tasks with a due date appear on your calendar, and get a ✅ when done.</li>
              <li>Events marked private in Google show only as “Busy”. Only you and Kern see your events.</li>
            </ul>
            <button className="btn btn-primary btn-block" disabled={busy} onClick={async () => {
              setBusy(true); setErr('');
              try { await startConnect(backend, onDone); } catch (e) { setErr((e as Error).message); setBusy(false); }
            }}><GoogleG /> {busy ? 'Opening Google…' : 'Connect Google Calendar'}</button>
          </>
        ) : (
          <>
            <p className="muted">Connected as <strong>{conn!.google_email}</strong>. One last step.</p>
            <ChooseCalendar backend={backend} current={conn!.calendar_id} onChosen={onDone} />
          </>
        )}
        {err && <p className="error" role="alert">{err}</p>}
        <button className="link small" onClick={() => backend.signOut().then(onDone)}>Sign out</button>
      </div>
    </main>
  );
}

/** Header "Calendar" panel: status, change calendar, sync now, disconnect. */
export function CalendarPanel({ onClose }: { onClose: () => void }) {
  const { store, backend, run, isAdmin } = useApp();
  const conn = store.calendarConnections.find((c) => c.user_id === store.me.id);
  const [changing, setChanging] = useState(false);
  return (
    <Modal title="Google Calendar" onClose={onClose}>
      <div className="stack">
        {!conn || conn.status !== 'connected' ? (
          <>
            <p className="muted">{isAdmin ? 'Optional for you: connect to see your events here and get your dashboard tasks on your calendar.' : 'Your calendar isn’t connected.'}</p>
            <button className="btn btn-primary" onClick={() => run(() => startConnect(backend, () => undefined), 'Calendar connected')}><GoogleG /> Connect Google Calendar</button>
          </>
        ) : changing ? (
          <ChooseCalendar backend={backend} current={conn.calendar_id} onChosen={() => { setChanging(false); run(async () => undefined, 'Calendar changed'); }} />
        ) : (
          <>
            <dl className="meta small">
              <dt>Account</dt><dd>{conn.google_email}</dd>
              <dt>Calendar</dt><dd>{conn.calendar_name} <button className="link small" onClick={() => setChanging(true)}>Change</button></dd>
              <dt>Last synced</dt><dd>{conn.last_synced_at ? fmtWhen(conn.last_synced_at) : 'Not yet'}</dd>
              {conn.last_error && <><dt>Problem</dt><dd className="error">{conn.last_error}</dd></>}
            </dl>
            <p className="muted small">Syncs automatically every 15 minutes and whenever you open the dashboard.</p>
            <div className="row-between wrap">
              <button className="btn btn-ghost btn-sm danger" onClick={() => {
                const msg = isAdmin ? 'Disconnect your Google Calendar? Dashboard tasks will be removed from it.'
                  : 'Disconnect your Google Calendar? You won’t be able to use the dashboard until you connect one again, and dashboard tasks will be removed from your calendar.';
                if (confirm(msg)) run(() => backend.calendarDisconnect(), 'Calendar disconnected').then(onClose);
              }}>Disconnect</button>
              <div className="row-end">
                {isAdmin && <button className="btn btn-ghost btn-sm" onClick={() => run(() => backend.calendarSync('all'), 'Everyone’s calendars synced')}>Sync everyone</button>}
                <button className="btn btn-primary btn-sm" onClick={() => run(() => backend.calendarSync(), 'Calendar synced')}>Sync now</button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** One-line calendar status for a person (People & setup, department tab). */
export function CalendarStatus({ p }: { p: Profile }) {
  const { store } = useApp();
  const c = store.calendarConnections.find((x) => x.user_id === p.id);
  if (!c) return <span className={p.role === 'admin' ? 'muted' : 'cal-missing'}>📅 {p.role === 'admin' ? 'No calendar (optional)' : 'Calendar not connected: can’t use the dashboard yet'}</span>;
  if (c.status !== 'connected') return <span className="cal-missing">📅 Calendar connection lost: must reconnect</span>;
  if (!c.calendar_confirmed) return <span className="cal-missing">📅 Connected, hasn’t picked a calendar yet</span>;
  return <span>📅 {c.calendar_name}{c.last_synced_at ? ` · synced ${fmtWhen(c.last_synced_at)}` : ''}{c.last_error ? ' · sync problem' : ''}</span>;
}

/** Department tab card: the heads' events for the next 7 days. */
export function CalendarCard({ dept }: { dept: Department }) {
  const { store, headsOf, person, isAdmin } = useApp();
  const heads = headsOf(dept.id);
  const ids = new Set(heads.map((h) => h.id));
  const t0 = today();
  const end = addDays(t0, 7);
  const events = store.calendarEvents.filter((e) => ids.has(e.user_id) && e.start_date >= t0 && e.start_date < end)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || Number(b.all_day) - Number(a.all_day) || (a.starts_at ?? '').localeCompare(b.starts_at ?? ''));
  const visibleHeads = heads.filter((h) => isAdmin || h.id === store.me.id);
  const days = [...new Set(events.map((e) => e.start_date))];
  const multi = new Set(events.map((e) => e.user_id)).size > 1;
  return (
    <Section title="Calendar · next 7 days">
      {visibleHeads.map((h) => <p key={h.id} className="small muted"><CalendarStatus p={h} /></p>)}
      {events.length === 0 ? <Empty>No upcoming events.</Empty> : days.map((d) => (
        <div key={d} className="cal-day">
          <h5>{d === t0 ? 'Today' : fmtLongDay(d)}</h5>
          <ul className="list compact">
            {events.filter((e) => e.start_date === d).map((e) => (
              <li key={e.id} className={`list-row small ${e.is_private ? 'muted' : ''}`}>
                <span className="cal-time num">{e.all_day ? 'All day' : fmtTime(e.starts_at)}</span>
                <span className="grow">{e.title}{e.location ? <span className="muted"> · {e.location}</span> : null}</span>
                {e.task_id && <Badge kind="olive">→ task</Badge>}
                {multi && <Avatar p={person(e.user_id)} size={18} />}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Section>
  );
}
