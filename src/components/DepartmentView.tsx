import type { Department } from '../lib/types';
import { useApp } from '../lib/context';
import { todayStats } from '../lib/stats';
import Kpis from './Kpis';
import SocialAnalytics from './SocialAnalytics';
import AcademyMembers from './AcademyMembers';
import LessonPlanTile from './LessonPlanTile';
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
  const academy = dept.slug === 'academy-coaching';
  const side = (
    <>
      <CalendarCard dept={dept} />
      <Reports dept={dept} />
      <InboxActivity deptId={dept.id} />
      <Templates dept={dept} />
      <Section title="Activity"><ActivityFeed deptId={dept.id} limit={10} /></Section>
    </>
  );
  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>{dept.name}</h1>
        <p className="muted">
          {heads.length ? [...new Set(heads.map((h) => roleName(h)))].map((rn) => `${rn}: ${heads.filter((h) => roleName(h) === rn).map((h) => h.full_name).join(', ')}`).join(' · ') : 'No one assigned yet'}
          {' · '}{st.done} of {st.total} today’s tasks done{st.overdue ? ` · ${st.overdue} overdue` : ''}
        </p>
      </div>
      {academy ? (
        // Academy: no KPI cards, shared inbox or productivity report. Calendar across the top, then
        // Lesson Plan progress, recurring tasks + activity (left) and to-dos (right) at equal width, then the members list.
        <>
          <CalendarCard dept={dept} />
          <LessonPlanTile />
          <div className="dept-grid dept-grid-even">
            <div className="stack-lg">
              <Templates dept={dept} />
              <Section title="Activity"><ActivityFeed deptId={dept.id} limit={10} /></Section>
            </div>
            <Tasks dept={dept} />
          </div>
          <AcademyMembers />
        </>
      ) : (
        <>
          <Kpis dept={dept} />
          {dept.slug === 'marketing' && <SocialAnalytics />}
          <div className="dept-grid">
            <Tasks dept={dept} />
            <div className="stack-lg">{side}</div>
          </div>
        </>
      )}
    </div>
  );
}
