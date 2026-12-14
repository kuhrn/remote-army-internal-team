import { useState } from 'react';
import type { Store, Task } from '../lib/types';
import { useApp } from '../lib/context';
import { fmtNum } from '../lib/stats';
import { Modal } from './ui';

export interface KpiLinkValue { metric_id: string | null; metric_value: number | null; metric_ask: boolean }
export const NO_KPI: KpiLinkValue = { metric_id: null, metric_value: null, metric_ask: false };

/**
 * Tag text for a KPI-linked task: "+15 New leads added", or for ask-tasks
 * "Emails sent · asks how many" (before) / "+47 Emails sent" (after it's done).
 */
export function kpiLinkLabel(store: Store, link: KpiLinkValue & { metric_reported?: number | null; status?: Task['status'] }): string | null {
  if (!link.metric_id) return null;
  const m = store.metrics.find((x) => x.id === link.metric_id);
  if (!m) return null;
  const n = link.metric_ask ? (link.status === 'done' ? link.metric_reported : null) : link.metric_value;
  if (n == null) return link.metric_ask ? `${m.name} · asks how many` : null;
  return `${Number(n) >= 0 ? '+' : ''}${fmtNum(Number(n), m.unit)} ${m.name}`;
}

/** Admin-only fields: which KPI finishing this task counts toward, and how the amount is decided. */
export function KpiLinkFields({ deptId, value, onChange, compact }: { deptId: string; value: KpiLinkValue; onChange: (v: KpiLinkValue) => void; compact?: boolean }) {
  const { store } = useApp();
  const metrics = store.metrics.filter((m) => m.department_id === deptId && (m.active || m.id === value.metric_id)).sort((a, b) => a.sort_order - b.sort_order);
  const unit = metrics.find((m) => m.id === value.metric_id)?.unit;
  const select = (
    <select aria-label="Counts toward KPI" value={value.metric_id ?? ''}
      onChange={(e) => onChange(e.target.value ? { metric_id: e.target.value, metric_value: value.metric_value ?? 1, metric_ask: value.metric_ask } : NO_KPI)}>
      <option value="">{compact ? 'No KPI' : 'Doesn’t count toward a KPI'}</option>
      {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
    </select>
  );
  const mode = value.metric_id ? (
    <select aria-label="How the amount is decided" value={value.metric_ask ? 'ask' : 'fixed'}
      onChange={(e) => onChange({ ...value, metric_ask: e.target.value === 'ask', metric_value: e.target.value === 'ask' ? null : (value.metric_value ?? 1) })}>
      <option value="fixed">Fixed amount</option>
      <option value="ask">Ask how many when ticked</option>
    </select>
  ) : null;
  const amount = value.metric_id ? (
    <input type="number" step="any" min={0} className="w-num" required={!value.metric_ask}
      aria-label={value.metric_ask ? 'Suggested amount (optional)' : 'Amount added when done'}
      placeholder={value.metric_ask ? 'e.g. 40' : ''}
      value={value.metric_value ?? ''} onChange={(e) => onChange({ ...value, metric_value: e.target.value === '' ? null : Number(e.target.value) })} />
  ) : null;
  if (compact) return <>{select}{mode}{amount}</>;
  return (
    <div className="form-row">
      <label>Counts toward KPI{select}</label>
      {value.metric_id && <label>Amount{mode}</label>}
      {value.metric_id && <label>{value.metric_ask ? 'Suggested (optional)' : 'Adds when done'}{unit ? ` (${unit})` : ''}{amount}</label>}
    </div>
  );
}

/** Shown to whoever ticks an "ask how many" task. */
export function AskAmount({ task, onDone, onCancel }: { task: Task; onDone: (n: number) => void; onCancel: () => void }) {
  const { store } = useApp();
  const m = store.metrics.find((x) => x.id === task.metric_id);
  const [n, setN] = useState(task.metric_value != null ? String(task.metric_value) : '');
  return (
    <Modal title="How many?" onClose={onCancel}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onDone(Number(n)); }}>
        <p className="small">Finishing <strong>“{task.title}”</strong> adds to <strong>{m?.name ?? 'a KPI'}</strong>.</p>
        <label>{m?.name ?? 'Amount'}{m?.unit ? ` (${m.unit})` : ''}
          <input type="number" step="any" min={0} inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} required autoFocus />
        </label>
        <p className="muted small">You can’t change this after ticking. If it’s wrong, untick the task and tick it again.</p>
        <div className="row-end">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" data-sound="off" disabled={n === '' || Number(n) < 0}>Mark done</button>
        </div>
      </form>
    </Modal>
  );
}
