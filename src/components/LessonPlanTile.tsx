import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../lib/context';
import { LESSONS, SECTIONS, STATUSES, type Lesson, type LessonStatus } from '../lib/lessonPlanData';
import { mergeLessons, sortLessons, statusCounts, type LessonRecord } from '../lib/lessonPlan';

const ROUTE = '#/d/academy-coaching/lesson-plan';
const statusClass = (s: LessonStatus) => `ls-${s.toLowerCase().replace(/\s+/g, '-')}`;
const BAR: LessonStatus[] = ['Published', 'In Review', 'Drafting'];

function Bar({ lessons, mini }: { lessons: Lesson[]; mini?: boolean }) {
  const c = statusCounts(lessons);
  const total = lessons.length || 1;
  return (
    <span className={mini ? 'lp-mini-bar' : 'lp-bar'} aria-hidden="true">
      {BAR.map((s) => <span key={s} className={statusClass(s)} style={{ width: `${(c[s] / total) * 100}%` }} />)}
    </span>
  );
}

/** Academy page tile: what the Lesson Plan holds and how far along it is. Links into the Lesson Plan page. */
export default function LessonPlanTile() {
  const { backend } = useApp();
  const [records, setRecords] = useState<LessonRecord[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    backend.lessonPlan().then((r) => live && setRecords(r), (e) => live && setError((e as Error).message));
    return () => { live = false; };
  }, [backend]);

  const lessons = useMemo(() => sortLessons(mergeLessons(LESSONS, records ?? []), SECTIONS), [records]);
  const c = statusCounts(lessons);
  const pct = lessons.length ? Math.round((c.Published / lessons.length) * 100) : 0;
  const inProgress = lessons.filter((l) => l.status === 'Drafting' || l.status === 'In Review');
  // What to work on: lessons in progress first, otherwise the next ones not started (AI Bots first).
  const upNext = (inProgress.length ? inProgress : lessons.filter((l) => l.status === 'Not Started')).slice(0, 4);
  const sectionsDone = SECTIONS.filter((s) => { const ls = lessons.filter((l) => l.sectionId === s.id); return ls.length && ls.every((l) => l.status === 'Published'); }).length;

  return (
    <section className="card glass lp-tile" aria-label="Lesson Plan progress">
      <div className="card-head wrap">
        <h3>Lesson Plan</h3>
        <a className="btn btn-ghost btn-sm" href={ROUTE}>Open Lesson Plan →</a>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : !records ? <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /></div> : (
        <div className="lp-tile-grid">
          <div className="lp-tile-summary">
            <p className="muted small">The VA Academy curriculum: {lessons.length} lessons in {SECTIONS.length} sections, from AI Bots to home-office readiness.</p>
            <div className="lp-stats">
              <div className="lp-stat"><span className="lp-num">{pct}%</span><span className="muted small">Published</span></div>
              {STATUSES.map((s) => (
                <div key={s} className="lp-stat"><span className="lp-num"><i className={`ls-dot ${statusClass(s)}`} aria-hidden="true" />{c[s]}</span><span className="muted small">{s}</span></div>
              ))}
            </div>
            <div role="img" aria-label={`${c.Published} of ${lessons.length} lessons published, ${c['In Review']} in review, ${c.Drafting} drafting`}><Bar lessons={lessons} /></div>
            <p className="muted small">{c.Published} of {lessons.length} lessons published · {sectionsDone} of {SECTIONS.length} sections complete</p>
            {upNext.length > 0 && (
              <div>
                <h4 className="lp-tile-h">{inProgress.length ? `In progress (${inProgress.length})` : 'Up next'}</h4>
                <ul className="lp-tile-next">
                  {upNext.map((l) => (
                    <li key={l.id}>
                      <a href={`${ROUTE}?lesson=${encodeURIComponent(l.id)}`}><span className="lp-id">{l.id}</span>{l.title}</a>
                      <span className={`ls-pill ${statusClass(l.status)}`}>{l.status}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <ul className="lp-tile-sections" aria-label="Progress by section">
            {SECTIONS.map((s) => {
              const ls = lessons.filter((l) => l.sectionId === s.id);
              const p = statusCounts(ls).Published;
              return (
                <li key={s.id}>
                  <span className="lp-tile-sec"><span className="lp-section-n">{s.order}</span><span className="lp-tile-sec-title" title={s.title}>{s.title}</span><span className="muted small nowrap">{p}/{ls.length}</span></span>
                  <Bar lessons={ls} mini />
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
