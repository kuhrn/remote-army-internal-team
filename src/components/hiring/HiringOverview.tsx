import type { CSSProperties } from 'react';
import { kpiIcon, type HiringDashboard } from '../../lib/hiring';
import { fmtWhen } from '../../lib/time';
import { Empty, Progress, Section } from '../ui';
import { Loaded, Page, StageBadge, link, toneKind, useHiring } from './common';
import './kpis.css';

/** Applications: the hiring dashboard, live from the hiring app. */
export default function HiringOverview() {
  const { data, error, loading, reload } = useHiring<HiringDashboard>('dashboard');
  return (
    <Page title="Applications" text="Review applicants, track decisions, and find the right people for each role.">
      <div className="chips">
        <button className="btn btn-ghost btn-sm" onClick={reload} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
        <a className="btn btn-primary btn-sm" href={link('applicants')}>View all applicants</a>
        {data?.apply_url && <a className="btn btn-ghost btn-sm" href={data.apply_url} target="_blank" rel="noreferrer">Open application form</a>}
      </div>
      <Loaded data={data} error={error}>{(d) => {
        const total = d.metrics[0]?.value ?? 0;
        return (
          <>
            <section className="card glass">
              <div className="row-between">
                <div>
                  <h3>{d.queue.count ? `${d.queue.count} ${d.queue.count === 1 ? 'application is' : 'applications are'} in ${d.queue.label}` : 'No applications awaiting review'}</h3>
                  <p className="muted small">{d.next ? <>Next: <strong>{d.next.name}</strong> · {d.next.position ?? 'Position not specified'}{d.next.applied_at && ` · applied ${fmtWhen(d.next.applied_at)}`}</> : `Applications in ${d.queue.label} appear here, oldest first.`}</p>
                </div>
                {d.next && <a className="btn btn-primary btn-sm nowrap" href={link('applicants', { ref: d.next.reference })}>Review next applicant</a>}
              </div>
            </section>
            <div className="hiring-kpis-wrap"><div className="hiring-kpis" style={{ '--cols': d.metrics.length > 8 ? Math.ceil(d.metrics.length / 2) : d.metrics.length } as CSSProperties}>
              {d.metrics.map((m) => (
                <a key={m.key} className="card glass dept-card" href={link('applicants', m.key === 'total' ? {} : { status: m.key })}>
                  <span className="hiring-kpi-top">
                    <span className={`hiring-kpi-icon kpi-${toneKind(m.tone)}`}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={kpiIcon(m.key)} /></svg></span>
                    <span className="big">{m.value}</span></span>
                  <span className="hiring-kpi-name">{m.label}</span>
                </a>
              ))}
            </div></div>
            <Section title="Recent applications">
              {d.recent.length === 0 ? <Empty>No applications yet.</Empty> : (
                <ul className="list">
                  {d.recent.map((a) => (
                    <li key={a.reference} className="list-row">
                      <div className="grow">
                        <div className="title"><a href={link('applicants', { ref: a.reference })}>{a.name}</a></div>
                        <div className="muted small">{[a.position ?? 'Position not provided', a.hours, a.rate, a.applied_at && `applied ${fmtWhen(a.applied_at)}`].filter(Boolean).join(' · ')}</div>
                      </div>
                      <StageBadge s={a.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <div className="grid-2">
              <Section title="Applications by position">
                {d.positions.length === 0 ? <Empty>Positions appear here when applications arrive.</Empty> : (
                  <ul className="mini-kpis">
                    {d.positions.map((p) => (
                      <li key={p.key}>
                        <div className="mini-kpi-top"><a href={link('applicants', { position: p.key })}>{p.label}</a><span className="num">{p.total} · {p.new} in {d.queue.label}</span></div>
                        <Progress value={total ? p.total / total : 0} />
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
              <Section title="Weekly availability">
                <ul className="mini-kpis">
                  {d.hours.map((h) => (
                    <li key={h.key}>
                      <div className="mini-kpi-top"><a href={link('applicants', { hours: h.key })}>{h.label}</a><span className="num">{h.count}</span></div>
                      <Progress value={total ? h.count / total : 0} />
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          </>
        );
      }}</Loaded>
    </Page>
  );
}
