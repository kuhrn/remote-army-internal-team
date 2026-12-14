import { useState } from 'react';
import type { Department, Task } from '../lib/types';
import { useApp } from '../lib/context';
import { play } from '../lib/sounds';
import { isOverdue } from '../lib/stats';
import { addDays, fmtDay, fmtDuration, fmtTime, fmtWhen, manilaDay, today } from '../lib/time';
import { Avatar, Badge, Empty, Modal, Section, firstName } from './ui';
import { AskAmount, KpiLinkFields, NO_KPI, kpiLinkLabel, type KpiLinkValue } from './KpiLink';

function useAssignees(deptId: string) {
  const { store, headsOf } = useApp();
  const heads = headsOf(deptId);
  const admins = store.profiles.filter((p) => p.role === 'admin' && p.active && !heads.some((h) => h.id === p.id));
  return [...heads, ...admins];
}

export default function Tasks({ dept }: { dept: Department }) {
  const { store, canEditDept } = useApp();
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const day = today();
  const editable = canEditDept(dept.id);
  const mine = store.tasks.filter((t) => t.department_id === dept.id);

  const daily = mine.filter((t) => t.template_id && t.for_date === day)
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.created_at.localeCompare(b.created_at));
  const open = mine.filter((t) => t.status !== 'done' && !(t.template_id && t.for_date === day))
    .sort((a, b) => Number(isOverdue(b, day)) - Number(isOverdue(a, day)) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'));
  const weekAgo = addDays(day, -7);
  const done = mine.filter((t) => t.status === 'done' && !(t.template_id && t.for_date === day) && t.completed_at && manilaDay(t.completed_at) >= weekAgo)
    .sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  const dailyDone = daily.filter((t) => t.status === 'done').length;

  return (
    <Section title="To-do list" className="tasks-card">
      {editable && <AddTask dept={dept} />}

      <div className="task-group">
        <div className="group-head"><h4>Today’s daily tasks</h4><span className="muted small">{dailyDone} of {daily.length} done</span></div>
        {daily.length === 0 ? <Empty>No daily tasks today.</Empty> : <TaskTable tasks={daily} editable={editable} onEdit={setEditing} />}
      </div>

      <div className="task-group">
        <div className="group-head"><h4>Open tasks</h4><span className="muted small">{open.length}</span></div>
        {open.length === 0 ? <Empty>No other open tasks.</Empty> : <TaskTable tasks={open} editable={editable} onEdit={setEditing} />}
      </div>

      <div className="task-group">
        <button className="group-head group-toggle" onClick={() => setShowDone(!showDone)} aria-expanded={showDone}>
          <h4>Completed, last 7 days</h4><span className="muted small">{done.length} {showDone ? '▴' : '▾'}</span>
        </button>
        {showDone && (done.length === 0 ? <Empty>Nothing completed in the last 7 days.</Empty> : <TaskTable tasks={done} editable={editable} onEdit={setEditing} />)}
      </div>

      {editing && <EditTask task={editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function AddTask({ dept }: { dept: Department }) {
  const { backend, run, store, isAdmin } = useApp();
  const [kpi, setKpi] = useState<KpiLinkValue>(NO_KPI);
  const people = useAssignees(dept.id);
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState(people.find((p) => p.role === 'head')?.id ?? store.me.id);
  const [due, setDue] = useState(today());
  // Hand-off (admin): a second, linked task with its own owner, e.g. Kai films → Kern approves.
  const [handoff, setHandoff] = useState(false);
  const [title2, setTitle2] = useState('');
  const [assignee2, setAssignee2] = useState('');
  return (
    <form className="add-task" onSubmit={async (e) => {
      e.preventDefault();
      if (!title.trim() || (handoff && !title2.trim())) return;
      const ok = await run(async () => {
        const first = await backend.createTask({ department_id: dept.id, title: title.trim(), assigned_to: assignee || null, due_date: due || null, ...(isAdmin ? kpi : {}) });
        if (handoff) await backend.createTask({ department_id: dept.id, title: title2.trim(), assigned_to: assignee2 || null, due_date: due || null, linked_task_id: first });
      }, handoff ? 'Hand-off tasks added' : 'Task added');
      if (ok) { setTitle(''); setKpi(NO_KPI); setTitle2(''); setHandoff(false); }
    }}>
      <label className="sr-only" htmlFor={`new-${dept.id}`}>New task</label>
      <input id={`new-${dept.id}`} className="grow" placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} />
      <select aria-label="Assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
        <option value="">Unassigned</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      </select>
      <input aria-label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      {isAdmin && <KpiLinkFields compact deptId={dept.id} value={kpi} onChange={setKpi} />}
      {isAdmin && !handoff && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHandoff(true)} title="Add a second, linked task for the other side of the work">+ Hand-off</button>}
      <button className="btn btn-primary" disabled={!title.trim() || (handoff && !title2.trim())}>Add</button>
      {handoff && (
        <div className="handoff-row">
          <span className="small muted">↳ Then</span>
          <input className="grow" placeholder="Hand-off task, e.g. Approve the reel before posting" value={title2} onChange={(e) => setTitle2(e.target.value)} aria-label="Hand-off task" />
          <select aria-label="Hand-off owner" value={assignee2} onChange={(e) => setAssignee2(e.target.value)}>
            <option value="">Unassigned</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
          <button type="button" className="btn-icon" onClick={() => setHandoff(false)} aria-label="Remove hand-off">✕</button>
        </div>
      )}
    </form>
  );
}

function TaskTable({ tasks, editable, onEdit }: { tasks: Task[]; editable: boolean; onEdit: (t: Task) => void }) {
  return (
    <div className="task-table" role="table">
      <div className="task-row task-header" role="row">
        <span role="columnheader"><span className="sr-only">Done</span></span>
        <span role="columnheader">Task</span>
        <span role="columnheader">Assignee</span>
        <span role="columnheader">Due</span>
        <span role="columnheader">Start</span>
        <span role="columnheader">Finish</span>
        <span role="columnheader">Duration</span>
        <span role="columnheader"><span className="sr-only">Actions</span></span>
      </div>
      {tasks.map((t) => <TaskRow key={t.id} t={t} editable={editable} onEdit={onEdit} />)}
    </div>
  );
}

function TaskRow({ t, editable, onEdit }: { t: Task; editable: boolean; onEdit: (t: Task) => void }) {
  const { backend, run, person, store } = useApp();
  const kpi = kpiLinkLabel(store, t);
  const canTick = editable;
  const partner = t.linked_task_id ? store.tasks.find((x) => x.id === t.linked_task_id) : undefined;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const overdue = isOverdue(t);
  const done = t.status === 'done';
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); const ok = await run(fn); setBusy(false); return ok; };
  const finish = async (reported?: number) => { if (await act(() => backend.setTaskStatus(t.id, 'done', reported))) play('complete'); };
  const reopen = async () => { if (await act(() => backend.setTaskStatus(t.id, t.started_at ? 'in_progress' : 'todo'))) play('undo'); };
  const completer = person(t.completed_by);

  return (
    <div className={`task-row ${done ? 'is-done' : ''} ${overdue ? 'is-overdue' : ''}`} role="row">
      <span role="cell" className="c-check">
        <input type="checkbox" className="tick" checked={done} disabled={!canTick || busy}
          aria-label={done ? `Mark “${t.title}” as not done` : `Mark “${t.title}” as done`}
          onChange={() => (done ? reopen() : t.metric_id && t.metric_ask ? setAsking(true) : finish())} />
        {asking && <AskAmount task={t} onCancel={() => setAsking(false)} onDone={(n) => { setAsking(false); finish(n); }} />}
      </span>
      <span role="cell" className="c-title">
        <span className="title">{t.title}</span>
        <span className="tags">
          {t.template_id && <Badge kind="olive">Daily</Badge>}
          {partner && <span className="badge badge-handoff" title="Linked hand-off task">⇄ {firstName(person(partner.assigned_to))}: {partner.title}{partner.status === 'done' ? ' ✓' : ''}</span>}
          {t.source_label && <span className="badge badge-muted" title="Source (inbox label or calendar)">{t.source_label}</span>}
          {kpi && <span className={`badge badge-kpi ${done ? 'counted' : ''}`} title={done ? 'Counted toward this KPI' : 'Counts toward this KPI when done'}>{done ? '✓ ' : ''}{kpi}</span>}
          {overdue && <Badge kind="overdue">Overdue</Badge>}
          {t.status === 'in_progress' && <Badge kind="progress">In progress</Badge>}
          {done && completer && <span className="muted small">Done by {firstName(completer)}</span>}
        </span>
        {t.notes && <span className="notes small muted">{t.notes}</span>}
      </span>
      <span role="cell" className="c-who"><Avatar p={person(t.assigned_to)} size={22} /><span className="m-label">{firstName(person(t.assigned_to))}</span></span>
      <span role="cell" className="c-due"><span className="m-label">Due </span>{fmtDay(t.due_date)}</span>
      <span role="cell" className="c-start"><span className="m-label">Start </span>{t.started_at ? (manilaDay(t.started_at) === today() ? fmtTime(t.started_at) : fmtWhen(t.started_at)) : '—'}</span>
      <span role="cell" className="c-finish"><span className="m-label">Finish </span>{t.completed_at ? (manilaDay(t.completed_at) === today() ? fmtTime(t.completed_at) : fmtWhen(t.completed_at)) : '—'}</span>
      <span role="cell" className="c-dur num"><span className="m-label">Took </span>{fmtDuration(t.duration_seconds)}</span>
      <span className="c-meta-sm small">
        {firstName(person(t.assigned_to))} · Due {fmtDay(t.due_date)}
        {t.started_at && <> · {fmtWhen(t.started_at)}{t.completed_at ? ` → ${fmtTime(t.completed_at)}` : ''}</>}
        {t.duration_seconds != null && <> · {fmtDuration(t.duration_seconds)}</>}
      </span>
      <span role="cell" className="c-actions">
        {canTick && t.status === 'todo' && <button className="btn btn-ghost btn-xs" disabled={busy} onClick={() => act(() => backend.setTaskStatus(t.id, 'in_progress'))}>Start</button>}
        {editable && <button className="btn-icon" onClick={() => onEdit(t)} aria-label={`Edit “${t.title}”`} title="Edit">✎</button>}
      </span>
    </div>
  );
}

function EditTask({ task, onClose }: { task: Task; onClose: () => void }) {
  const { backend, run, isAdmin, person, store } = useApp();
  const [kpi, setKpi] = useState<KpiLinkValue>({ metric_id: task.metric_id, metric_value: task.metric_value, metric_ask: task.metric_ask });
  const [reported, setReported] = useState(task.metric_reported != null ? String(task.metric_reported) : '');
  const kpiText = kpiLinkLabel(store, task);
  const people = useAssignees(task.department_id);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes ?? '');
  const [assignee, setAssignee] = useState(task.assigned_to ?? '');
  const [due, setDue] = useState(task.due_date ?? '');
  const [source, setSource] = useState(task.source_label ?? '');
  return (
    <Modal title="Edit task" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => backend.updateTask(task.id, { title: title.trim(), notes: notes.trim() || null, assigned_to: assignee || null, due_date: due || null, ...(isAdmin ? { source_label: source.trim() || null } : {}), ...(isAdmin ? { ...kpi, ...(task.status === 'done' && kpi.metric_ask && reported !== '' ? { metric_reported: Number(reported) } : {}) } : {}) }), 'Task saved')) onClose();
      }}>
        <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>Notes<textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <div className="form-row">
          <label>Assignee (owner)<select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Unassigned</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select></label>
          <label>Due date<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        {isAdmin && (
          <label>Source (optional)
            <input list="source-labels" value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. support@ · Assigned/Carol, or Calendar · Academy – Carol" />
            <datalist id="source-labels">{['hello@ · Staff-MG', 'support@ · Assigned/Carol', 'support@ · Assigned/Kai', 'Calendar · Academy – Carol', 'Calendar · Marketing – Kai'].map((l) => <option key={l} value={l} />)}</datalist>
          </label>
        )}
        {isAdmin ? <KpiLinkFields deptId={task.department_id} value={kpi} onChange={setKpi} />
          : kpiText && <p className="small">Counts toward KPI: <strong>{kpiText}</strong>{task.status === 'done' ? '' : ' when done'}. Only Kern can change this.</p>}
        {isAdmin && task.status === 'done' && kpi.metric_ask && kpi.metric_id && (
          <label>Number given when ticked (correct it if needed)<input type="number" step="any" min={0} className="w-num" value={reported} onChange={(e) => setReported(e.target.value)} /></label>
        )}
        <dl className="meta small">
          <dt>Created</dt><dd>{task.created_by ? `${person(task.created_by)?.full_name ?? 'Someone'} · ` : 'Daily template · '}{fmtWhen(task.created_at)}</dd>
          <dt>Started</dt><dd>{task.started_at ? fmtWhen(task.started_at) : '—'}</dd>
          <dt>Completed</dt><dd>{task.completed_at ? `${person(task.completed_by)?.full_name ?? 'Someone'} · ${fmtWhen(task.completed_at)}` : '—'}</dd>
          <dt>Duration</dt><dd>{fmtDuration(task.duration_seconds)}</dd>
          {(() => {
            const c = store.calendarConnections.find((x) => x.user_id === task.assigned_to && x.status === 'connected');
            if (task.calendar_event_id) return <><dt>Calendar</dt><dd>Created from a calendar event</dd></>;
            if (c && task.due_date) return <><dt>Calendar</dt><dd>Also on {person(task.assigned_to)?.full_name.split(' ')[0]}’s Google Calendar ({c.calendar_name})</dd></>;
            return null;
          })()}
          {task.linked_task_id && <><dt>Hand-off</dt><dd>{(() => { const p = store.tasks.find((x) => x.id === task.linked_task_id); return p ? `${person(p.assigned_to)?.full_name ?? 'Unassigned'}: ${p.title} (${p.status === 'done' ? 'done' : 'open'})` : 'Linked task'; })()}</dd></>}
        </dl>
        <div className="row-between">
          {isAdmin ? <button type="button" className="btn btn-ghost danger" onClick={async () => {
            if (confirm(`Delete “${task.title}”? This cannot be undone.`) && await run(() => backend.deleteTask(task.id), 'Task deleted')) onClose();
          }}>Delete</button> : <span />}
          <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary">Save</button></div>
        </div>
      </form>
    </Modal>
  );
}
