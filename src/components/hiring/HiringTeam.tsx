import { useState } from 'react';
import type { Done, HiringUser, UserList } from '../../lib/hiring';
import { useApp } from '../../lib/context';
import { fmtWhen } from '../../lib/time';
import { Badge, Empty, Modal } from '../ui';
import { Loaded, Page, Pager, said, useHiring } from './common';

/** Applications → Hiring team: who may use the hiring workspace, and their role there. */
export default function HiringTeam() {
  const [q, setQ] = useState({ search: '', role: '', status: '', page: 1 });
  const { data, error, reload } = useHiring<UserList>('users', q);
  const [open, setOpen] = useState<HiringUser | 'new' | null>(null);
  const [gone, setGone] = useState<HiringUser | null>(null);
  const [busy, setBusy] = useState(false);
  const { backend, run } = useApp();
  const set = (x: Partial<typeof q>) => setQ((o) => ({ ...o, page: 1, ...x }));
  return (
    <Page title="Hiring team" text="Dashboard admins are added here by themselves on their first visit. Add others who only need the separate hiring login, such as managers.">
      <section className="card glass" aria-label="Hiring team">
        <div className="form-row section-head">
          <input type="search" aria-label="Search people" placeholder="Search name or email…" value={q.search} onChange={(e) => set({ search: e.target.value })} />
          {data && <>
            <select aria-label="Filter by role" value={q.role} onChange={(e) => set({ role: e.target.value })}><option value="">All roles</option>{data.roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
            <select aria-label="Filter by status" value={q.status} onChange={(e) => set({ status: e.target.value })}><option value="">Any status</option>{data.statuses.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select>
          </>}
          <button className="btn btn-primary btn-sm" disabled={!data} onClick={() => setOpen('new')}>+ Add person</button>
        </div>
        <Loaded data={data} error={error}>{(d) => d.rows.length === 0 ? <Empty>No one matches.</Empty> : (
          <div className="stack">
            <div className="table-wrap">
              <table className="table academy-table">
                <thead><tr>{['Name', 'Email', 'Role', 'Status', 'Last hiring login', ''].map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead>
                <tbody>
                  {d.rows.map((u) => (
                    <tr key={u.id}>
                      <td className="nowrap"><strong>{u.name}</strong>{u.me && <span className="muted small"> · you</span>}</td>
                      <td className="nowrap">{u.email}</td><td className="nowrap">{u.role_label}</td>
                      <td><Badge kind={u.status === 'active' ? 'done' : 'muted'}>{d.statuses.find((s) => s.key === u.status)?.label ?? u.status}</Badge></td>
                      <td className="nowrap">{u.last_login_at ? fmtWhen(u.last_login_at) : <span className="muted">Never</span>}</td>
                      <td className="nowrap">{u.can.edit && <button className="link small" onClick={() => setOpen(u)}>Edit</button>} {u.can.delete && <button className="link small" onClick={() => setGone(u)}>Delete</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={d.page} pages={d.pages} go={(page) => set({ page })} />
          </div>
        )}</Loaded>
      </section>
      {open && data && <Person list={data} user={open === 'new' ? null : open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
      {gone && (
        <Modal title="Delete this person?" onClose={() => setGone(null)}>
          <div className="stack">
            <p><strong>{gone.name}</strong> · {gone.email} · {gone.role_label}</p>
            <p>They lose the hiring login for good. Their name stays on past notes and activity. A dashboard admin gets a new account on their next visit; to keep someone out, set them to Disabled instead.</p>
            <div className="row-end"><button className="btn btn-ghost" onClick={() => setGone(null)}>Cancel</button>
              <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); const ok = await run(() => backend.hiring<Done>({ path: `users/${gone.id}`, method: 'DELETE' }), said); setBusy(false); if (ok) { setGone(null); reload(); } }}>Delete permanently</button></div>
          </div>
        </Modal>
      )}
    </Page>
  );
}

function Person({ list, user, onClose, onSaved }: { list: UserList; user: HiringUser | null; onClose: () => void; onSaved: () => void }) {
  const { backend, run } = useApp();
  const [v, setV] = useState({ name: user?.name ?? '', email: user?.email ?? '', role: user?.role ?? list.assignable_roles.at(-1)?.key ?? 'manager', status: user?.status ?? 'active', temporary_password: '', temporary_password_confirmation: '', must_change_password: true });
  const [busy, setBusy] = useState(false);
  const set = (x: Partial<typeof v>) => setV((o) => ({ ...o, ...x }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { temporary_password: _a, temporary_password_confirmation: _b, must_change_password: _c, ...basic } = v;
    const ok = await run(() => backend.hiring<Done>(user ? { path: `users/${user.id}`, method: 'PUT', data: basic } : { path: 'users', method: 'POST', data: v }), said);
    setBusy(false); if (ok) onSaved();
  };
  return (
    <Modal title={user ? `Edit ${user.name}` : 'Add a person'} onClose={onClose}>
      <form className="stack" onSubmit={submit} autoComplete="off">
        <label>Full name *<input required maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>Email *<input type="email" required maxLength={160} disabled={user?.me} value={v.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <div className="form-row">
          <label>Role<select disabled={user?.me} value={v.role} onChange={(e) => set({ role: e.target.value })}>{list.assignable_roles.some((r) => r.key === v.role) ? null : <option value={v.role}>{user?.role_label}</option>}{list.assignable_roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
          <label>Status<select disabled={user?.me} value={v.status} onChange={(e) => set({ status: e.target.value })}>{list.statuses.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
        </div>
        {!user && <>
          <div className="form-row">
            <label>Temporary password *<input type="password" required autoComplete="new-password" value={v.temporary_password} onChange={(e) => set({ temporary_password: e.target.value })} /></label>
            <label>Repeat it *<input type="password" required autoComplete="new-password" value={v.temporary_password_confirmation} onChange={(e) => set({ temporary_password_confirmation: e.target.value })} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={v.must_change_password} onChange={(e) => set({ must_change_password: e.target.checked })} /> They must change it at first login</label>
          <p className="muted small">For the separate hiring login. Give it to them yourself; it isn’t emailed.</p>
        </>}
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : user ? 'Save' : 'Add person'}</button></div>
      </form>
    </Modal>
  );
}
