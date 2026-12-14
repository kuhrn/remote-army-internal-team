import { useApp } from '../lib/context';
import { fmtNum, isOverdue, kpi, todayStats } from '../lib/stats';
import { fmtDay, fmtWhen, today } from '../lib/time';
import { Avatar, Badge, Empty, Progress, Section, firstName } from './ui';
import InboxActivity from './InboxActivity';
import ActivityFeed from './ActivityFeed';

export default function Overview() {
  const { store, headsOf, person } = useApp();
  const day = today();
  const deptName = (id: string) => store.departments.find((d) => d.id === id);
  const inProgress = store.tasks.filter((t) => t.status === 'in_progress').sort((a, b) => (a.started_at ?? '').localeCompare(b.started_at ?? ''));
  const overdue = store.tasks.filter((t) => isOverdue(t, day)).sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? ''));

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Overview</h1>
        <p className="muted">All departments today, Asia/Manila time.</p>
      </div>

      <div className="grid-cards">
        {store.departments.map((d) => {
          const st = todayStats(store.tasks, d.id, day);
          const heads = headsOf(d.id);
          const reported = store.reports.some((r) => r.department_id === d.id && r.type === 'daily' && r.report_date === day);
          const kpis = store.metrics.filter((m) => m.department_id === d.id && m.active).sort((a, b) => a.sort_order - b.sort_order).slice(0, 3).map((m) => kpi(store, m, day));
          return (
            <a key={d.id} href={`#/d/${d.slug}`} className="card glass dept-card">
              <div className="card-head">
                <h3>{d.name}</h3>
                {reported ? <Badge kind="done">Report in</Badge> : <Badge kind="muted">No report yet</Badge>}
              </div>
              <p className="muted small">{heads.map((h) => h.full_name).join(', ') || 'No head assigned'}</p>
              <div className="today-row">
                <span className="big">{st.pct == null ? '—' : `${Math.round(st.pct * 100)}%`}</span>
                <span className="muted small">of today’s tasks done<br />{st.done} of {st.total}</span>
              </div>
              <Progress value={st.pct} />
              <div className="chips">
                {st.overdue > 0 ? <Badge kind="overdue">{st.overdue} overdue</Badge> : <Badge kind="muted">Nothing overdue</Badge>}
                {st.inProgress > 0 && <Badge kind="progress">{st.inProgress} in progress</Badge>}
                {heads.some((h) => !store.calendarConnections.some((c) => c.user_id === h.id && c.status === 'connected' && c.calendar_confirmed)) && <Badge kind="alert">Calendar not connected</Badge>}
              </div>
              {kpis.length > 0 && (
                <ul className="mini-kpis">
                  {kpis.map((k) => (
                    <li key={k.metric.id}>
                      <div className="mini-kpi-top"><span>{k.metric.name}</span><span className="num">{fmtNum(k.actual, k.metric.unit)} / {fmtNum(k.target, k.metric.unit)}</span></div>
                      <Progress value={k.progress} tone={k.progress == null ? undefined : k.progress >= 1 ? 'ok' : undefined} />
                    </li>
                  ))}
                </ul>
              )}
            </a>
          );
        })}
      </div>

      <div className="grid-2">
        <Section title={<>In progress now <span className="count">{inProgress.length}</span></>}>
          {inProgress.length === 0 ? <Empty>No one has a task running right now.</Empty> : (
            <ul className="list">
              {inProgress.map((t) => (
                <li key={t.id} className="list-row">
                  <Avatar p={person(t.assigned_to)} />
                  <div className="grow">
                    <div className="title">{t.title}</div>
                    <div className="muted small">{deptName(t.department_id)?.name} · {firstName(person(t.assigned_to))} · started {t.started_at ? fmtWhen(t.started_at) : '—'}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={<>Overdue <span className="count">{overdue.length}</span></>} className={overdue.length ? 'card-overdue' : ''}>
          {overdue.length === 0 ? <Empty>Nothing overdue. </Empty> : (
            <ul className="list">
              {overdue.map((t) => (
                <li key={t.id} className="list-row">
                  <Badge kind="overdue">Due {fmtDay(t.due_date)}</Badge>
                  <div className="grow">
                    <div className="title">{t.title}</div>
                    <div className="muted small">{deptName(t.department_id)?.name} · {firstName(person(t.assigned_to))}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <InboxActivity />

      <Section title="Recent activity">
        <ActivityFeed limit={20} showDept />
      </Section>
    </div>
  );
}
