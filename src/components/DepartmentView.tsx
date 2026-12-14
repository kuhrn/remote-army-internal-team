import type { Department } from '../lib/types';
import { useApp } from '../lib/context';
import { todayStats } from '../lib/stats';
import Kpis from './Kpis';
import SocialAnalytics from './SocialAnalytics';
import Tasks from './Tasks';
import Reports from './Reports';
import Templates from './Templates';
import ActivityFeed from './ActivityFeed';
import { Section } from './ui';
import InboxActivity from './InboxActivity';
import { CalendarCard } from './Calendar';

export default function DepartmentView({ dept }: { dept: Department }) {
  const { store, headsOf, roleName } = useApp();
  const st = todayStats(store.tasks, dept.id);
  const heads = headsOf(dept.id);
  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>{dept.name}</h1>
        <p className="muted">
          {heads.length ? [...new Set(heads.map((h) => roleName(h)))].map((rn) => `${rn}: ${heads.filter((h) => roleName(h) === rn).map((h) => h.full_name).join(', ')}`).join(' · ') : 'No one assigned yet'}
          {' · '}{st.done} of {st.total} today’s tasks done{st.overdue ? ` · ${st.overdue} overdue` : ''}
        </p>
      </div>
      <Kpis dept={dept} />
      {dept.slug === 'marketing' && <SocialAnalytics />}
      <div className="dept-grid">
        <Tasks dept={dept} />
        <div className="stack-lg">
          <CalendarCard dept={dept} />
          <Reports dept={dept} />
          <InboxActivity deptId={dept.id} />
          <Templates dept={dept} />
          <Section title="Activity"><ActivityFeed deptId={dept.id} limit={10} /></Section>
        </div>
      </div>
    </div>
  );
}
