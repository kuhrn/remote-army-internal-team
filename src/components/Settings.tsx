import { useState } from 'react';
import type { Department, Profile, Role, RoleName } from '../lib/types';
import { useApp } from '../lib/context';
import { Avatar, Badge, Section } from './ui';
import { CalendarStatus } from './Calendar';
import { SocialConnections } from './SocialAnalytics';

export default function Settings() {
  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>People &amp; setup</h1>
        <p className="muted">Invite people, give them a role and departments, and manage roles and departments.</p>
      </div>
      <div className="grid-2 settings-grid">
        <People />
        <div className="stack-lg"><Invite /><Roles /><Departments /><SocialConnections /></div>
      </div>
    </div>
  );
}

function Invite() {
  const { store, backend, run } = useApp();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [depts, setDepts] = useState<string[]>([]);
  const firstHeadRole = store.roleNames.find((r) => r.access === 'head') ?? store.roleNames[0];
  const [roleId, setRoleId] = useState(firstHeadRole?.id ?? '');
  const role = store.roleNames.find((r) => r.id === roleId);
  return (
    <Section title="Invite someone">
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if (role?.access === 'admin' && !confirm(`“${role.name}” has full access: ${name || email} will see every department and can manage people. Continue?`)) return;
        if (await run(() => backend.inviteUser(email, name, depts, roleId || null), `Invite sent to ${email}`)) { setEmail(''); setName(''); setDepts([]); }
      }}>
        <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Role<RoleSelect value={roleId} onChange={setRoleId} /></label>
        <DeptPicker all={store.departments} value={depts} onChange={setDepts} />
        <p className="muted small">They get an email with a sign-in link. After that they can sign in with that email or with Google.</p>
        <button className="btn btn-primary" disabled={!depts.length && role?.access !== 'admin'}>Send invite</button>
      </form>
    </Section>
  );
}

function DeptPicker({ all, value, onChange }: { all: Department[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="chips wrap">
      <legend className="small">Departments</legend>
      {all.map((d) => {
        const on = value.includes(d.id);
        return <button type="button" key={d.id} className={`chip ${on ? 'on' : ''}`} aria-pressed={on}
          onClick={() => onChange(on ? value.filter((x) => x !== d.id) : [...value, d.id])}>{d.name}</button>;
      })}
    </fieldset>
  );
}

const ACCESS_LABEL: Record<Role, string> = { admin: 'Full access', head: 'Own departments only' };

function RoleSelect({ value, onChange, disabled }: { value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const { store } = useApp();
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {store.roleNames.map((r) => <option key={r.id} value={r.id}>{r.name} ({ACCESS_LABEL[r.access].toLowerCase()})</option>)}
    </select>
  );
}

/** Role names Kern creates; each one grants either full access or own-departments access. */
function Roles() {
  const { store, backend, run } = useApp();
  const [name, setName] = useState('');
  const [access, setAccess] = useState<Role>('head');
  return (
    <Section title="Roles">
      <p className="muted small">Name roles however you like. A role’s access decides what its people can see: <strong>Full access</strong> (every department, people and setup) or <strong>Own departments only</strong>.</p>
      <ul className="list">{store.roleNames.map((r) => <RoleRow key={r.id} r={r} />)}</ul>
      <form className="add-task" onSubmit={async (e) => {
        e.preventDefault();
        if (access === 'admin' && !confirm(`Anyone given “${name.trim()}” will have full access. Continue?`)) return;
        if (await run(() => backend.saveRoleName({ name: name.trim(), access, sort_order: store.roleNames.length + 1 }), 'Role added')) setName('');
      }}>
        <input className="grow" placeholder="New role name, e.g. Team Lead" value={name} onChange={(e) => setName(e.target.value)} aria-label="New role name" />
        <select className="fit" value={access} onChange={(e) => setAccess(e.target.value as Role)} aria-label="Access">
          <option value="head">{ACCESS_LABEL.head}</option><option value="admin">{ACCESS_LABEL.admin}</option>
        </select>
        <button className="btn btn-primary" disabled={!name.trim()}>Add role</button>
      </form>
    </Section>
  );
}

function RoleRow({ r }: { r: RoleName }) {
  const { store, backend, run } = useApp();
  const [name, setName] = useState(r.name);
  const [access, setAccess] = useState<Role>(r.access);
  const count = store.profiles.filter((p) => p.role_name_id === r.id).length;
  const dirty = name.trim() !== r.name || access !== r.access;
  return (
    <li className="list-row role-row">
      <input className="grow" value={name} onChange={(e) => setName(e.target.value)} aria-label="Role name" />
      <select value={access} onChange={(e) => setAccess(e.target.value as Role)} aria-label={`Access for ${r.name}`}>
        <option value="head">{ACCESS_LABEL.head}</option><option value="admin">{ACCESS_LABEL.admin}</option>
      </select>
      <span className="muted small nowrap" title="People with this role">{count} {count === 1 ? 'person' : 'people'}</span>
      <button className="btn btn-ghost btn-sm" disabled={!dirty || !name.trim()} onClick={() => {
        if (access !== r.access && count && !confirm(`This changes access for ${count} ${count === 1 ? 'person' : 'people'} with “${r.name}” to “${ACCESS_LABEL[access]}”. Continue?`)) return;
        run(() => backend.saveRoleName({ id: r.id, name: name.trim(), access, sort_order: r.sort_order }), 'Role saved')
          .then((ok) => { if (!ok) { setName(r.name); setAccess(r.access); } }); // refused: show what's actually saved
      }}>Save</button>
      <button className="btn-icon" disabled={count > 0} title={count ? 'Give these people another role first' : 'Delete role'} aria-label={`Delete ${r.name}`}
        onClick={() => confirm(`Delete the role “${r.name}”?`) && run(() => backend.deleteRoleName(r.id), 'Role deleted')}>✕</button>
    </li>
  );
}

function People() {
  const { store } = useApp();
  const people = [...store.profiles].sort((a, b) => Number(b.active) - Number(a.active) || Number(b.role === 'admin') - Number(a.role === 'admin') || a.full_name.localeCompare(b.full_name));
  return (
    <Section title={<>People <span className="count">{people.filter((p) => p.active).length}</span></>}>
      <ul className="list people">{people.map((p) => <Person key={p.id} p={p} />)}</ul>
    </Section>
  );
}

function Person({ p }: { p: Profile }) {
  const { store, backend, run, roleName } = useApp();
  const current = store.heads.filter((h) => h.user_id === p.id).map((h) => h.department_id);
  const [depts, setDepts] = useState(current);
  const [open, setOpen] = useState(false);
  const self = p.id === store.me.id;
  const changed = [...depts].sort().join() !== [...current].sort().join();

  return (
    <li className={`person ${p.active ? '' : 'inactive'}`}>
      <div className="list-row">
        <Avatar p={p} size={32} />
        <div className="grow">
          <div className="title">{p.full_name || p.email} <Badge kind={p.role === 'admin' ? 'olive' : 'muted'}>{roleName(p)}</Badge> {!p.active && <Badge kind="muted">Deactivated</Badge>}</div>
          <div className="muted small">{p.email}</div>
          <div className="muted small">{current.map((id) => store.departments.find((d) => d.id === id)?.name).filter(Boolean).join(', ') || (p.role === 'admin' ? 'All departments' : 'No departments')}</div>
          <div className="small"><CalendarStatus p={p} /></div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Close' : 'Manage'}</button>
      </div>
      {open && (
        <div className="person-edit stack">
          <DeptPicker all={store.departments} value={depts} onChange={setDepts} />
          <div className="row-between wrap">
            <label className="inline">Role
              <RoleSelect value={p.role_name_id ?? ''} disabled={self} onChange={(id) => {
                const r = store.roleNames.find((x) => x.id === id);
                if (r?.access === 'admin' && p.role !== 'admin' && !confirm(`“${r.name}” has full access: ${p.full_name} will see every department and can manage people. Continue?`)) return;
                run(() => backend.updateProfile(p.id, { role_name_id: id }), 'Role updated');
              }} />
            </label>
            <div className="row-end">
              {!self && store.calendarConnections.some((c) => c.user_id === p.id) && (
                <button className="btn btn-ghost btn-sm" title="Make them connect their calendar again" onClick={() =>
                  confirm(`Disconnect ${p.full_name}’s Google Calendar? ${p.role === 'admin' ? '' : 'They’ll be asked to connect again before they can use the dashboard.'}`)
                  && run(() => backend.calendarDisconnect(p.id), 'Calendar disconnected')}>Reset calendar</button>
              )}
              {!self && (p.active
                ? <button className="btn btn-ghost btn-sm danger" onClick={() => confirm(`Deactivate ${p.full_name}? They will be signed out and can no longer sign in. Their past work stays.`) && run(() => backend.setUserActive(p.id, false), 'Deactivated')}>Deactivate</button>
                : <button className="btn btn-ghost btn-sm" onClick={() => run(() => backend.setUserActive(p.id, true), 'Reactivated')}>Reactivate</button>)}
              <button className="btn btn-primary btn-sm" disabled={!changed} onClick={() => run(() => backend.setUserDepartments(p.id, depts), 'Departments updated')}>Save departments</button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

function Departments() {
  const { store, backend, run } = useApp();
  const [name, setName] = useState('');
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return (
    <Section title="Departments">
      <ul className="list">{store.departments.map((d) => <DeptRow key={d.id} d={d} />)}</ul>
      <form className="add-task" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => backend.saveDepartment({ name: name.trim(), slug, sort_order: store.departments.length + 1 }), 'Department added')) setName('');
      }}>
        <input className="grow" placeholder="New department name" value={name} onChange={(e) => setName(e.target.value)} aria-label="New department name" />
        <button className="btn btn-primary" disabled={!slug}>Add</button>
      </form>
    </Section>
  );
}

function DeptRow({ d }: { d: Department }) {
  const { backend, run } = useApp();
  const [name, setName] = useState(d.name);
  const [order, setOrder] = useState(d.sort_order);
  const dirty = name !== d.name || order !== d.sort_order;
  return (
    <li className="list-row">
      <input className="grow" value={name} onChange={(e) => setName(e.target.value)} aria-label="Department name" />
      <input type="number" className="w-num" value={order} onChange={(e) => setOrder(Number(e.target.value))} aria-label="Tab order" title="Tab order" />
      <button className="btn btn-ghost btn-sm" disabled={!dirty || !name.trim()} onClick={() => run(() => backend.saveDepartment({ id: d.id, name: name.trim(), slug: d.slug, sort_order: order }), 'Saved')}>Save</button>
    </li>
  );
}
