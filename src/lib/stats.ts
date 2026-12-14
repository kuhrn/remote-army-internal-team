import type { Metric, MetricActual, Store, Target, Task } from './types';
import { addDays, manilaDay, periodRange, today } from './time';

export const isOverdue = (t: Task, day = today()) => t.status !== 'done' && !!t.due_date && t.due_date < day;

export function targetFor(m: Metric, targets: Target[], day: string): Target | undefined {
  const [start] = periodRange(m.period, day);
  return targets
    .filter((t) => t.metric_id === m.id && t.period_start <= day && (!t.period_end || t.period_end >= start))
    .sort((a, b) => (a.period_start === b.period_start ? b.created_at.localeCompare(a.created_at) : b.period_start.localeCompare(a.period_start)))[0];
}

export function actualFor(m: Metric, actuals: MetricActual[], day: string): number | null {
  const [s, e] = periodRange(m.period, day);
  const rows = actuals.filter((a) => a.metric_id === m.id && a.date >= s && a.date <= e).sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
  if (!rows.length) return null;
  if (m.aggregation === 'latest') return Number(rows[rows.length - 1].value);
  const sum = rows.reduce((acc, r) => acc + Number(r.value), 0);
  return m.aggregation === 'average' ? sum / rows.length : sum;
}

/** 0..1 progress toward target. For "lower is better" metrics, at or under target = 1. */
export function progress(m: Metric, actual: number | null, target: number | undefined): number | null {
  if (actual == null || target == null) return null;
  if (m.higher_is_better) return target <= 0 ? 1 : Math.max(0, Math.min(1, actual / target));
  if (actual <= target) return 1;
  return Math.max(0, Math.min(1, target / actual));
}

export function kpi(store: Store, m: Metric, day = today()) {
  const t = targetFor(m, store.targets, day);
  const target = t?.target_value != null ? Number(t.target_value) : undefined;
  const actual = actualFor(m, store.actuals, day);
  return { metric: m, target, targetRow: t, actual, progress: progress(m, actual, target) };
}

export const fmtNum = (n: number | null | undefined, unit = '') => {
  if (n == null) return '—';
  const s = Number.isInteger(n) ? String(n) : n.toFixed(1);
  return unit === '%' ? `${s}%` : s;
};

export function todayStats(tasks: Task[], deptId: string, day = today()) {
  const mine = tasks.filter((t) => t.department_id === deptId);
  const todays = mine.filter((t) => t.due_date === day);
  const done = todays.filter((t) => t.status === 'done').length;
  return {
    total: todays.length,
    done,
    pct: todays.length ? done / todays.length : null,
    overdue: mine.filter((t) => isOverdue(t, day)).length,
    inProgress: mine.filter((t) => t.status === 'in_progress').length,
  };
}

export function weeklySummary(store: Store, deptId: string, weekStartDay: string) {
  const end = addDays(weekStartDay, 6);
  const completed = store.tasks.filter((t) => t.department_id === deptId && t.status === 'done' && t.completed_at
    && manilaDay(t.completed_at) >= weekStartDay && manilaDay(t.completed_at) <= end);
  const withDue = completed.filter((t) => t.due_date);
  const onTime = withDue.filter((t) => manilaDay(t.completed_at!) <= t.due_date!).length;
  const durations = completed.map((t) => t.duration_seconds).filter((d): d is number => d != null && d >= 0);
  const metrics = store.metrics.filter((m) => m.department_id === deptId && m.active).sort((a, b) => a.sort_order - b.sort_order);
  // KPI as of the end of that week (weekly metrics) — or week-to-date when the week is current.
  const asOf = end > today() ? today() : end;
  return {
    completed: completed.length,
    onTimeRate: withDue.length ? onTime / withDue.length : null,
    avgDuration: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    created: store.tasks.filter((t) => t.department_id === deptId && manilaDay(t.created_at) >= weekStartDay && manilaDay(t.created_at) <= end).length,
    kpis: metrics.map((m) => kpi(store, m, asOf)),
    reportsFiled: new Set(store.reports.filter((r) => r.department_id === deptId && r.type === 'daily' && r.report_date >= weekStartDay && r.report_date <= end).map((r) => r.report_date)).size,
  };
}
