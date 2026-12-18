import { useState } from 'react';
import { useApp } from '../lib/context';
import { fmtWhen } from '../lib/time';
import { Avatar, Empty } from './ui';

const ENTITY: Record<string, string> = {
  task: 'task', actual: 'KPI actual', 'inbox counts': 'shared inbox counts', metrics: 'KPI', targets: 'target', task_templates: 'daily task template',
  department_heads: 'department access', profiles: 'profile', user: '', 'daily report': 'daily report', 'weekly report': 'weekly report',
  social: 'social numbers', 'academy member': 'Academy member', enrollee: 'enrollee', lesson: 'lesson plan', birthday: 'birthday', client: 'client', employee: 'employee', lead: 'social lead', post: 'social post',
};
const VERB: Record<string, string> = { insert: 'added', update: 'changed', delete: 'removed' };

export default function ActivityFeed({ deptId, limit = 15, showDept }: { deptId?: string; limit?: number; showDept?: boolean }) {
  const { store, person } = useApp();
  const [n, setN] = useState(limit);
  const rows = store.activity.filter((a) => !deptId || a.department_id === deptId);
  if (!rows.length) return <Empty>No activity yet.</Empty>;
  return (
    <>
      <ul className="list activity">
        {rows.slice(0, n).map((a) => {
          const who = person(a.user_id);
          const dept = store.departments.find((d) => d.id === a.department_id);
          return (
            <li key={a.id} className="list-row">
              <Avatar p={who} size={22} />
              <div className="grow small">
                <strong>{who ? who.full_name : a.user_id ? 'Someone' : 'System'}</strong>{' '}
                {VERB[a.action] ?? a.action} {ENTITY[a.entity] ?? a.entity}{a.summary ? <> · <span className="quote">{a.summary}</span></> : null}
                {showDept && dept ? <span className="muted"> · {dept.name}</span> : null}
              </div>
              <time className="muted small nowrap">{fmtWhen(a.created_at)}</time>
            </li>
          );
        })}
      </ul>
      {rows.length > n && <button className="link" onClick={() => setN(n + 30)}>Show more</button>}
    </>
  );
}
