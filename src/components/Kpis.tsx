import { useState } from 'react';
import type { Department, Metric, MetricInput } from '../lib/types';
import { useApp } from '../lib/context';
import { fmtNum, kpi } from '../lib/stats';
import { fmtDay, periodLabel, periodRange, today } from '../lib/time';
import { Empty, Modal, Progress } from './ui';

export default function Kpis({ dept }: { dept: Department }) {
  const { store, isAdmin } = useApp();
  const [details, setDetails] = useState<Metric | null>(null);
  const [manage, setManage] = useState(false);
  const metrics = store.metrics.filter((m) => m.department_id === dept.id && m.active).sort((a, b) => a.sort_order - b.sort_order);

  return (
    <section>
      <div className="row-between section-head">
        <h2>Targets &amp; KPIs</h2>
        {isAdmin && <button className="btn btn-ghost btn-sm" onClick={() => setManage(true)}>Edit KPIs &amp; targets</button>}
      </div>
      {metrics.length === 0 ? <div className="card glass"><Empty>No KPIs yet.{isAdmin ? ' Use “Edit KPIs & targets” to add some.' : ''}</Empty></div> : (
        <div className="grid-kpis">
          {metrics.map((m) => {
            const k = kpi(store, m);
            const pct = k.progress == null ? null : Math.round(k.progress * 100);
            return (
              <div key={m.id} className="card glass kpi">
                <div className="kpi-name">{m.name}</div>
                <div className="kpi-nums">
                  <span className="kpi-actual">{fmtNum(k.actual, m.unit)}</span>
                  <span className="muted">/ {k.target == null ? 'no target' : fmtNum(k.target, m.unit)} {m.unit !== '%' ? m.unit : ''}</span>
                </div>
                <Progress value={k.progress} tone={k.progress != null && k.progress >= 1 ? 'ok' : undefined} />
                <div className="kpi-foot">
                  <span className="muted small">{periodLabel[m.period]}{!m.higher_is_better ? ' · lower is better' : ''}{pct != null ? ` · ${pct}%` : ''}</span>
                  <button className="link small" onClick={() => setDetails(m)}>{isAdmin && !m.auto ? 'Details · Enter' : 'Details'}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {details && <KpiDetails metric={details} onClose={() => setDetails(null)} />}
      {manage && <ManageKpis dept={dept} onClose={() => setManage(false)} />}
    </section>
  );
}

function KpiDetails({ metric, onClose }: { metric: Metric; onClose: () => void }) {
  const { store, backend, run, person, isAdmin } = useApp();
  const day = today();
  const [s, e] = periodRange(metric.period, day);
  const k = kpi(store, metric, day);
  const rows = store.actuals.filter((a) => a.metric_id === metric.id && a.date >= s && a.date <= e)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));
  const linked = store.tasks.filter((t) => t.metric_id === metric.id && t.status !== 'done');
  const how = metric.auto ? 'Counted automatically from Leads and Campaigns. It updates after every change there.' : { sum: 'Everything below is added up.', average: 'The entries below are averaged.', latest: 'The most recent entry counts.' }[metric.aggregation];
  const range = metric.period === 'daily' ? fmtDay(s) : `${fmtDay(s)} – ${fmtDay(e)}`;

  const [date, setDate] = useState(day);
  const findManual = (d: string) => store.actuals.find((a) => a.metric_id === metric.id && a.date === d && !a.task_id);
  const [value, setValue] = useState(() => { const m = findManual(day); return m ? String(m.value) : ''; });
  const pick = (d: string) => { setDate(d); const ex = findManual(d); setValue(ex ? String(ex.value) : ''); };

  return (
    <Modal title={metric.name} onClose={onClose}>
      <div className="stack">
        <div className="kpi-nums">
          <span className="kpi-actual">{fmtNum(k.actual, metric.unit)}</span>
          <span className="muted">/ {k.target == null ? 'no target' : fmtNum(k.target, metric.unit)} {metric.unit !== '%' ? metric.unit : ''} · {periodLabel[metric.period].toLowerCase()} ({range})</span>
        </div>
        <Progress value={k.progress} tone={k.progress != null && k.progress >= 1 ? 'ok' : undefined} />

        <h4 className="sub">Where this number comes from</h4>
        <p className="muted small">{how}</p>
        {rows.length === 0 ? <Empty>Nothing counted yet {periodLabel[metric.period].toLowerCase()}.</Empty> : (
          <ul className="list compact">
            {rows.map((a) => {
              const task = a.task_id ? store.tasks.find((t) => t.id === a.task_id) : undefined;
              const who = person(a.entered_by);
              return (
                <li key={a.id} className="list-row small">
                  <span className="num kpi-delta">{a.task_id ? '+' : ''}{fmtNum(Number(a.value), metric.unit)}</span>
                  <span className="grow">
                    {a.task_id
                      ? <>Task <strong>“{task?.title ?? 'a completed task'}”</strong> finished by {who?.full_name ?? 'someone'}</>
                      : a.auto ? <>Counted from Leads and Campaigns since {fmtDay(a.date)}</> : <>Entered by {who?.full_name ?? 'admin'}</>}
                    {!a.auto && <span className="muted"> · {fmtDay(a.date)}</span>}
                  </span>
                  {isAdmin && !a.task_id && !a.auto && <button className="link small danger" onClick={() => run(() => backend.deleteActual(a.id), 'Entry removed')}>Remove</button>}
                </li>
              );
            })}
          </ul>
        )}

        {linked.length > 0 && (
          <details>
            <summary className="small muted">Open tasks that will count toward this ({linked.length})</summary>
            <ul className="list compact">{linked.map((t) => (
              <li key={t.id} className="list-row small"><span className="num kpi-delta muted">{t.metric_ask ? 'ask' : `+${fmtNum(Number(t.metric_value), metric.unit)}`}</span><span className="grow">{t.title}<span className="muted"> · due {fmtDay(t.due_date)}</span></span></li>
            ))}</ul>
          </details>
        )}

        {metric.auto ? (
          <p className="muted small">This KPI counts itself, so there’s nothing to enter. The guide on the Leads page says what goes into it.</p>
        ) : isAdmin ? (
          <form className="stack editor" onSubmit={async (ev) => {
            ev.preventDefault();
            await run(() => backend.saveActual(metric.id, date, Number(value)), 'Saved');
          }}>
            <h4>Enter a value yourself</h4>
            <p className="muted small">For numbers that don’t come from a task (e.g. reply rate). Entering again for the same day replaces your earlier entry. Task contributions are kept.</p>
            <div className="form-row">
              <label>Date<input type="date" value={date} max={day} onChange={(ev) => pick(ev.target.value)} required /></label>
              <label>Value{metric.unit ? ` (${metric.unit})` : ''}<input type="number" step="any" inputMode="decimal" value={value} onChange={(ev) => setValue(ev.target.value)} required /></label>
              <button className="btn btn-primary align-end">Save</button>
            </div>
          </form>
        ) : (
          <p className="muted small">This updates when tasks linked to it are ticked off. Only Kern can change KPIs and targets directly.</p>
        )}
      </div>
    </Modal>
  );
}

const blankMetric = (department_id: string, sort_order: number): MetricInput => ({ department_id, name: '', unit: '', period: 'weekly', aggregation: 'sum', higher_is_better: true, active: true, sort_order });

function ManageKpis({ dept, onClose }: { dept: Department; onClose: () => void }) {
  const { store } = useApp();
  const all = store.metrics.filter((m) => m.department_id === dept.id).sort((a, b) => Number(b.active) - Number(a.active) || a.sort_order - b.sort_order);
  const [adding, setAdding] = useState(false);
  return (
    <Modal title={`${dept.name}: KPIs & targets`} onClose={onClose} wide>
      <div className="stack">
        {all.map((m) => <MetricEditor key={m.id} initial={m} />)}
        {adding ? <MetricEditor initial={blankMetric(dept.id, all.length + 1)} onDone={() => setAdding(false)} />
          : <button className="btn btn-ghost" onClick={() => setAdding(true)}>+ Add KPI</button>}
      </div>
    </Modal>
  );
}

function MetricEditor({ initial, onDone }: { initial: MetricInput; onDone?: () => void }) {
  const { store, backend, run } = useApp();
  const [m, setM] = useState<MetricInput>(initial);
  const [tv, setTv] = useState('');
  const [from, setFrom] = useState(today());
  const isNew = !initial.id;
  const current = initial.id ? kpi(store, initial as Metric) : null;
  const history = store.targets.filter((t) => t.metric_id === initial.id).sort((a, b) => b.period_start.localeCompare(a.period_start));
  const dirty = JSON.stringify(m) !== JSON.stringify(initial);
  const set = <K extends keyof MetricInput>(k: K, v: MetricInput[K]) => setM({ ...m, [k]: v });

  return (
    <div className={`editor ${m.active ? '' : 'inactive'}`}>
      <div className="form-grid">
        <label className="span-2">Name<input value={m.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. New leads added" /></label>
        <label>Unit<input value={m.unit} onChange={(e) => set('unit', e.target.value)} placeholder="leads, %, min" /></label>
        <label>Period<select value={m.period} onChange={(e) => set('period', e.target.value as Metric['period'])}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        <label>Combine entries<select value={m.aggregation} onChange={(e) => set('aggregation', e.target.value as Metric['aggregation'])}><option value="sum">Add up</option><option value="average">Average</option><option value="latest">Latest</option></select></label>
        <label>Goal<select value={m.higher_is_better ? 'hi' : 'lo'} onChange={(e) => set('higher_is_better', e.target.value === 'hi')}><option value="hi">Higher is better</option><option value="lo">Lower is better</option></select></label>
        <label>Order<input type="number" value={m.sort_order} onChange={(e) => set('sort_order', Number(e.target.value))} /></label>
        <label className="check"><input type="checkbox" checked={m.active} onChange={(e) => set('active', e.target.checked)} /> Shown</label>
      </div>
      <div className="row-end">
        {isNew && <button className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>}
        <button className="btn btn-primary btn-sm" disabled={!m.name.trim() || (!dirty && !isNew)}
          onClick={async () => { if (await run(() => backend.saveMetric(m), isNew ? 'KPI added' : 'KPI saved')) onDone?.(); }}>{isNew ? 'Add KPI' : 'Save'}</button>
      </div>
      {!isNew && (
        <div className="targets">
          <div className="small"><strong>Target now:</strong> {current?.target == null ? 'not set' : `${fmtNum(current.target, m.unit)} ${m.unit !== '%' ? m.unit : ''} per ${({ daily: 'day', weekly: 'week', monthly: 'month' } as const)[m.period]}`}</div>
          <form className="form-row" onSubmit={async (e) => { e.preventDefault(); if (await run(() => backend.saveTarget(initial.id!, from, null, Number(tv)), 'Target set')) setTv(''); }}>
            <label>New target<input type="number" step="any" value={tv} onChange={(e) => setTv(e.target.value)} required /></label>
            <label>Starting<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
            <button className="btn btn-ghost btn-sm align-end">Set target</button>
          </form>
          {history.length > 0 && (
            <details><summary className="small muted">Target history ({history.length})</summary>
              <ul className="list compact">{history.map((t) => (
                <li key={t.id} className="list-row small"><span className="grow">From {fmtDay(t.period_start)}{t.period_end ? ` to ${fmtDay(t.period_end)}` : ''}</span><span className="num">{fmtNum(Number(t.target_value), m.unit)}</span>
                  <button className="link small danger" onClick={() => run(() => backend.deleteTarget(t.id), 'Target removed')}>Remove</button></li>
              ))}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
