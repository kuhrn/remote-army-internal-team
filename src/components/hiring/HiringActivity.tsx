import { useState } from 'react';
import type { ActivityList } from '../../lib/hiring';
import { fmtWhen, today } from '../../lib/time';
import { Empty } from '../ui';
import { Loaded, Page, Pager, useHiring } from './common';

/** Applications → Hiring activity: who did what in the hiring workspace. Nobody can edit it. */
export default function HiringActivity() {
  const [q, setQ] = useState({ user_id: '', event: '', date: '', page: 1 });
  const { data, error } = useHiring<ActivityList>('activity', q);
  const set = (x: Partial<typeof q>) => setQ((o) => ({ ...o, page: 1, ...x }));
  return (
    <Page title="Hiring activity" text="Every review, status change, export and settings change in hiring.">
      <section className="card glass" aria-label="Hiring activity">
        {data && <div className="form-row section-head">
          <select aria-label="Filter by person" value={q.user_id} onChange={(e) => set({ user_id: e.target.value })}><option value="">Everyone</option>{data.users.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}</select>
          <select aria-label="Filter by action" value={q.event} onChange={(e) => set({ event: e.target.value })}><option value="">All actions</option>{data.events.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}</select>
          <input type="date" aria-label="Filter by day" max={today()} value={q.date} onChange={(e) => set({ date: e.target.value })} />
        </div>}
        <Loaded data={data} error={error}>{(d) => d.rows.length === 0 ? <Empty>No activity here.</Empty> : (
          <div className="stack">
            <p className="muted small">{d.total} {d.total === 1 ? 'entry' : 'entries'}</p>
            <div className="table-wrap">
              <table className="table academy-table">
                <thead><tr>{['When', 'Who', 'Action', 'About', 'Details'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>{d.rows.map((l) => (
                  <tr key={l.id}><td className="nowrap">{fmtWhen(l.at)}</td><td className="nowrap">{l.actor}</td><td className="nowrap">{l.event}</td><td className="nowrap">{l.target}</td>
                    <td>{l.description}{l.details.length > 0 && <div className="muted small">{l.details.join(' · ')}</div>}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <Pager page={d.page} pages={d.pages} go={(page) => set({ page })} />
          </div>
        )}</Loaded>
      </section>
    </Page>
  );
}
