import { useState } from 'react';
import type { Department, Report } from '../lib/types';
import { useApp } from '../lib/context';
import { fmtNum, weeklySummary } from '../lib/stats';
import { addDays, fmtDay, fmtDuration, fmtLongDay, fmtWhen, today, weekStart } from '../lib/time';
import { Badge, Empty, Progress, Section } from './ui';

export default function Reports({ dept }: { dept: Department }) {
  const [tab, setTab] = useState<'daily' | 'weekly'>('daily');
  return (
    <Section title="Productivity report" action={
      <div className="seg" role="tablist">
        <button role="tab" aria-selected={tab === 'daily'} className={tab === 'daily' ? 'on' : ''} onClick={() => setTab('daily')}>Daily</button>
        <button role="tab" aria-selected={tab === 'weekly'} className={tab === 'weekly' ? 'on' : ''} onClick={() => setTab('weekly')}>Weekly</button>
      </div>
    }>
      {tab === 'daily' ? <Daily dept={dept} /> : <Weekly dept={dept} />}
    </Section>
  );
}

function Daily({ dept }: { dept: Department }) {
  const { store, person } = useApp();
  const [date, setDate] = useState(today());
  const isHead = store.heads.some((h) => h.department_id === dept.id && h.user_id === store.me.id);
  const reports = store.reports.filter((r) => r.department_id === dept.id && r.type === 'daily' && r.report_date === date);
  const mine = reports.find((r) => r.author_id === store.me.id);
  const others = reports.filter((r) => r.author_id !== store.me.id);
  const recentDates = [...new Set(store.reports.filter((r) => r.department_id === dept.id && r.type === 'daily').map((r) => r.report_date))].slice(0, 30);

  return (
    <div className="stack">
      <div className="row-between">
        <div className="date-nav">
          <button className="btn-icon" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">‹</button>
          <input type="date" aria-label="Report date" value={date} max={today()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          <button className="btn-icon" onClick={() => setDate(addDays(date, 1))} disabled={date >= today()} aria-label="Next day">›</button>
        </div>
        {reports.length ? <Badge kind="done">Submitted</Badge> : <Badge kind="muted">Not submitted</Badge>}
      </div>
      {isHead && <ReportForm key={`${date}-${mine?.id}`} dept={dept} type="daily" date={date} existing={mine} />}
      {others.map((r) => <ReportView key={r.id} r={r} author={person(r.author_id)?.full_name} />)}
      {!isHead && reports.length === 0 && <Empty>No report for {fmtLongDay(date)}.</Empty>}
      {recentDates.length > 0 && (
        <details>
          <summary className="small muted">Report history</summary>
          <div className="chips wrap">{recentDates.map((d) => <button key={d} className={`chip ${d === date ? 'on' : ''}`} onClick={() => setDate(d)}>{fmtDay(d)}</button>)}</div>
        </details>
      )}
    </div>
  );
}

function ReportView({ r, author }: { r: Report; author?: string }) {
  return (
    <div className="report">
      <div className="muted small">{author ?? 'Someone'} · {fmtWhen(r.updated_at)}</div>
      {r.done_today && <><h5>{r.type === 'daily' ? 'Done today' : 'Highlights'}</h5><p className="pre">{r.done_today}</p></>}
      {r.blockers && <><h5>Blockers</h5><p className="pre">{r.blockers}</p></>}
      {r.next_steps && <><h5>{r.type === 'daily' ? 'Plan for tomorrow' : 'Focus next week'}</h5><p className="pre">{r.next_steps}</p></>}
    </div>
  );
}

function ReportForm({ dept, type, date, existing }: { dept: Department; type: 'daily' | 'weekly'; date: string; existing?: Report }) {
  const { backend, run } = useApp();
  const [f, setF] = useState({ done_today: existing?.done_today ?? '', blockers: existing?.blockers ?? '', next_steps: existing?.next_steps ?? '' });
  const [editing, setEditing] = useState(!existing);
  if (existing && !editing) return (
    <div className="stack">
      <ReportView r={existing} author="You" />
      <button className="link small align-start" onClick={() => setEditing(true)}>Edit my report</button>
    </div>
  );
  const labels = type === 'daily' ? ['Done today', 'Blockers', 'Plan for tomorrow'] : ['Highlights this week', 'Blockers', 'Focus next week'];
  return (
    <form className="stack" onSubmit={async (e) => {
      e.preventDefault();
      if (await run(() => backend.saveReport({ department_id: dept.id, type, report_date: date, ...f }), existing ? 'Report updated' : 'Report submitted')) setEditing(false);
    }}>
      <label>{labels[0]}<textarea rows={3} value={f.done_today} onChange={(e) => setF({ ...f, done_today: e.target.value })} required /></label>
      <label>{labels[1]}<textarea rows={2} value={f.blockers} onChange={(e) => setF({ ...f, blockers: e.target.value })} placeholder="None" /></label>
      <label>{labels[2]}<textarea rows={2} value={f.next_steps} onChange={(e) => setF({ ...f, next_steps: e.target.value })} /></label>
      <div className="row-end">
        {existing && <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
        <button className="btn btn-primary">{existing ? 'Save' : 'Submit report'}</button>
      </div>
    </form>
  );
}

function Weekly({ dept }: { dept: Department }) {
  const { store, person } = useApp();
  const [ws, setWs] = useState(weekStart(today()));
  const s = weeklySummary(store, dept.id, ws);
  const isHead = store.heads.some((h) => h.department_id === dept.id && h.user_id === store.me.id);
  const notes = store.reports.filter((r) => r.department_id === dept.id && r.type === 'weekly' && r.report_date === ws);
  const mine = notes.find((r) => r.author_id === store.me.id);
  const current = ws === weekStart(today());

  return (
    <div className="stack">
      <div className="date-nav">
        <button className="btn-icon" onClick={() => setWs(addDays(ws, -7))} aria-label="Previous week">‹</button>
        <span className="small"><strong>{fmtDay(ws)} – {fmtDay(addDays(ws, 6))}</strong>{current ? ' · this week' : ''}</span>
        <button className="btn-icon" onClick={() => setWs(addDays(ws, 7))} disabled={current} aria-label="Next week">›</button>
      </div>
      <div className="stat-grid">
        <div className="stat"><span className="stat-num">{s.completed}</span><span className="muted small">tasks completed</span></div>
        <div className="stat"><span className="stat-num">{s.onTimeRate == null ? '—' : `${Math.round(s.onTimeRate * 100)}%`}</span><span className="muted small">on time</span></div>
        <div className="stat"><span className="stat-num">{fmtDuration(s.avgDuration)}</span><span className="muted small">avg task duration</span></div>
        <div className="stat"><span className="stat-num">{s.reportsFiled}</span><span className="muted small">daily reports filed</span></div>
      </div>
      {s.kpis.length > 0 && (
        <ul className="mini-kpis">
          {s.kpis.map((k) => (
            <li key={k.metric.id}>
              <div className="mini-kpi-top"><span>{k.metric.name}{k.metric.period !== 'weekly' ? <span className="muted"> ({k.metric.period})</span> : null}</span><span className="num">{fmtNum(k.actual, k.metric.unit)} / {fmtNum(k.target, k.metric.unit)}</span></div>
              <Progress value={k.progress} tone={k.progress != null && k.progress >= 1 ? 'ok' : undefined} />
            </li>
          ))}
        </ul>
      )}
      <h4 className="sub">Weekly notes</h4>
      {isHead && <ReportForm key={`${ws}-${mine?.id}`} dept={dept} type="weekly" date={ws} existing={mine} />}
      {notes.filter((r) => r.author_id !== store.me.id).map((r) => <ReportView key={r.id} r={r} author={person(r.author_id)?.full_name} />)}
      {!isHead && notes.length === 0 && <Empty>No weekly notes for this week.</Empty>}
    </div>
  );
}
