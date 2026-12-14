import { useState } from 'react';
import type { Department, TaskTemplate, TemplateInput } from '../lib/types';
import { useApp } from '../lib/context';
import { DOW } from '../lib/time';
import { Badge, Empty, Modal, Section, firstName } from './ui';
import { KpiLinkFields, kpiLinkLabel } from './KpiLink';

const describe = (t: Pick<TaskTemplate, 'recurrence' | 'days_of_week'>) =>
  t.recurrence === 'daily' ? 'Every day' : t.recurrence === 'weekdays' ? 'Mon–Fri'
    : [...t.days_of_week].sort().map((d) => DOW[d]).join(', ') || 'No days picked';

export default function Templates({ dept }: { dept: Department }) {
  const { store, isAdmin, person } = useApp();
  const [editing, setEditing] = useState<TemplateInput | null>(null);
  const list = store.templates.filter((t) => t.department_id === dept.id).sort((a, b) => Number(b.active) - Number(a.active) || a.sort_order - b.sort_order);
  const blank: TemplateInput = { department_id: dept.id, title: '', notes: null, default_assignee: store.heads.find((h) => h.department_id === dept.id)?.user_id ?? null, recurrence: 'weekdays', days_of_week: [], active: true, sort_order: list.length + 1, metric_id: null, metric_value: null, metric_ask: false, linked_template_id: null };

  return (
    <Section title="Daily recurring tasks" action={isAdmin ? <button className="btn btn-ghost btn-sm" onClick={() => setEditing(blank)}>+ Add</button> : undefined}>
      <p className="muted small">Created automatically each morning at 5:00 AM (Manila).</p>
      {list.length === 0 ? <Empty>{isAdmin ? 'No recurring tasks yet. Add the tasks this head should do every day.' : 'Kern hasn’t set any recurring tasks yet.'}</Empty> : (
        <ul className="list">
          {list.map((t) => (
            <li key={t.id} className={`list-row ${t.active ? '' : 'inactive'}`}>
              <div className="grow">
                <div className="title">{t.title}</div>
                <div className="muted small">{describe(t)} · {firstName(person(t.default_assignee))}{kpiLinkLabel(store, t) ? <> · <span className="kpi-inline">{kpiLinkLabel(store, t)}</span></> : null}
                  {t.linked_template_id && <> · <span className="kpi-inline">⇄ hand-off with {list.find((x) => x.id === t.linked_template_id)?.title ?? 'another task'}</span></>}</div>
              </div>
              {!t.active && <Badge kind="muted">Paused</Badge>}
              {isAdmin && <button className="btn-icon" onClick={() => setEditing(t)} aria-label={`Edit “${t.title}”`}>✎</button>}
            </li>
          ))}
        </ul>
      )}
      {editing && <TemplateEditor initial={editing} dept={dept} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function TemplateEditor({ initial, dept, onClose }: { initial: TemplateInput; dept: Department; onClose: () => void }) {
  const { backend, run, headsOf, store } = useApp();
  const [t, setT] = useState<TemplateInput>(initial);
  const people = [...headsOf(dept.id), ...store.profiles.filter((p) => p.role === 'admin' && p.active && !headsOf(dept.id).some((h) => h.id === p.id))];
  const partners = store.templates.filter((x) => x.department_id === dept.id && x.id !== initial.id);
  const toggleDay = (d: number) => setT({ ...t, days_of_week: t.days_of_week.includes(d) ? t.days_of_week.filter((x) => x !== d) : [...t.days_of_week, d] });

  return (
    <Modal title={initial.id ? 'Edit recurring task' : 'New recurring task'} onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault();
        if (await run(() => backend.saveTemplate({ ...t, title: t.title.trim(), notes: t.notes?.trim() || null }), 'Saved')) onClose();
      }}>
        <label>Task<input value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} required placeholder="e.g. Update the lead tracker" /></label>
        <label>Notes<textarea rows={2} value={t.notes ?? ''} onChange={(e) => setT({ ...t, notes: e.target.value })} /></label>
        <div className="form-row">
          <label>Assign to<select value={t.default_assignee ?? ''} onChange={(e) => setT({ ...t, default_assignee: e.target.value || null })}>
            <option value="">Unassigned</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select></label>
          <label>Repeats<select value={t.recurrence} onChange={(e) => setT({ ...t, recurrence: e.target.value as TemplateInput['recurrence'] })}>
            <option value="weekdays">Weekdays (Mon–Fri)</option><option value="daily">Every day</option><option value="specific_days">Specific days</option>
          </select></label>
        </div>
        {t.recurrence === 'specific_days' && (
          <div className="chips" role="group" aria-label="Days">
            {DOW.map((d, i) => <button type="button" key={d} className={`chip ${t.days_of_week.includes(i) ? 'on' : ''}`} aria-pressed={t.days_of_week.includes(i)} onClick={() => toggleDay(i)}>{d}</button>)}
          </div>
        )}
        <KpiLinkFields deptId={dept.id} value={t} onChange={(v) => setT({ ...t, ...v })} />
        <label>Hand-off with (optional)
          <select value={t.linked_template_id ?? ''} onChange={(e) => setT({ ...t, linked_template_id: e.target.value || null })}>
            <option value="">No hand-off</option>
            {partners.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        <p className="muted small">Hand-off pairs (e.g. Kai films → Kern approves) are created as two linked tasks each day, one per owner.</p>
        <label className="check"><input type="checkbox" checked={t.active} onChange={(e) => setT({ ...t, active: e.target.checked })} /> Active (uncheck to pause)</label>
        <p className="muted small">A new recurring task shows up today if today is one of its days. Edits apply to tasks created after the change.</p>
        <div className="row-between">
          {initial.id ? <button type="button" className="btn btn-ghost danger" onClick={async () => {
            if (confirm('Delete this recurring task? Past tasks it created are kept.') && await run(() => backend.deleteTemplate(initial.id!), 'Deleted')) onClose();
          }}>Delete</button> : <span />}
          <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={!t.title.trim() || (t.recurrence === 'specific_days' && !t.days_of_week.length)}>Save</button></div>
        </div>
      </form>
    </Modal>
  );
}
