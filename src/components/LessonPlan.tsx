import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../lib/context';
import { AUDIENCES, FORMATS, LESSONS, OWNERS, SECTIONS, STAGES, STATUSES, type Audience, type Lesson, type LessonFormat, type LessonStatus, type Owner, type Stage } from '../lib/lessonPlanData';
import { completeness, contentOf, matches, mergeLessons, nextLessonId, pageOf, sortLessons, stageLabel, statusCounts, validateContent, validateCustom, type CustomLesson, type LessonContent, type LessonPatch, type LessonRecord } from '../lib/lessonPlan';
import { fmtWhen } from '../lib/time';
import { Empty, Modal } from './ui';
import { Pager } from './hiring/common';

const PER_PAGE = 20; // as on Applications → Applicants
const ROUTE = 'd/academy-coaching/lesson-plan';
const statusClass = (s: LessonStatus) => `ls-${s.toLowerCase().replace(/\s+/g, '-')}`;
const mins = (l: Lesson) => (l.estimatedMinutes ? (l.estimatedMinutes >= 90 ? `${Math.round(l.estimatedMinutes / 6) / 10} h` : `${l.estimatedMinutes} min`) : null);

/** The lesson ID in the link (#/d/academy-coaching/lesson-plan?lesson=AB-01), so a lesson can be shared or bookmarked. */
const lessonFromUrl = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('lesson');
const setLessonInUrl = (id: string | null) => {
  const url = `${window.location.pathname}${window.location.search}#/${ROUTE}${id ? `?lesson=${encodeURIComponent(id)}` : ''}`;
  window.history.replaceState(null, '', url);
};

/** Academy → Lesson Plan: Carol's curriculum blueprint and lesson-production tracker. */
export default function LessonPlan() {
  const { backend, run } = useApp();
  const [records, setRecords] = useState<LessonRecord[] | null>(null);
  const [error, setError] = useState('');
  const [section, setSection] = useState('');
  const [f, setF] = useState({ stage: '', format: '', status: '', audience: '', q: '' });
  const [openId, setOpenId] = useState<string | null>(() => lessonFromUrl());
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<{ id: string; rect: DOMRect } | null>(null);
  const timer = useRef<number>(undefined);
  const listTop = useRef<HTMLElement>(null);
  // The page belongs to one section and set of filters: choosing others starts at page 1.
  const view = (inSection: string) => JSON.stringify([inSection, f]);
  const [at, setAt] = useState({ view: '', page: 1 });

  const load = useCallback(async () => {
    setError('');
    try { setRecords(await backend.lessonPlan()); } catch (e) { setError((e as Error).message); }
  }, [backend]);
  useEffect(() => { load(); }, [load]);

  const lessons = useMemo(() => sortLessons(mergeLessons(LESSONS, records ?? []), SECTIONS), [records]);
  const shown = useMemo(() => lessons.filter((l) => matches(l, { ...f, sectionId: section })), [lessons, f, section]);
  const paged = pageOf(shown, at.view === view(section) ? at.page : 1, PER_PAGE);
  const counts = useMemo(() => statusCounts(lessons), [lessons]);
  const open = openId ? lessons.find((l) => l.id === openId) ?? null : null;
  const filtered = !!(f.stage || f.format || f.status || f.audience || f.q);

  // Opening a lesson puts it in the link; closing takes it out and puts focus back on its card.
  const openLesson = (id: string) => { setPreview(null); window.clearTimeout(timer.current); setOpenId(id); setLessonInUrl(id); };
  const closeLesson = () => {
    const id = openId;
    setOpenId(null); setLessonInUrl(null);
    const i = shown.findIndex((l) => l.id === id);
    if (i >= 0) setAt({ view: view(section), page: Math.floor(i / PER_PAGE) + 1 }); // its card may be on another page
    if (id) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-lesson="${id}"]`)?.focus());
  };

  const showPreview = (id: string, el: HTMLElement) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPreview({ id, rect: el.getBoundingClientRect() }), 150);
  };
  const hidePreview = () => { window.clearTimeout(timer.current); setPreview(null); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const goToPage = (page: number) => { hidePreview(); setAt({ view: view(section), page }); listTop.current?.scrollIntoView({ block: 'start' }); };

  const save = async (id: string, patch: LessonPatch, msg: string) => {
    let saved: LessonRecord | undefined;
    const ok = await run(async () => { saved = await backend.saveLesson(id, patch); }, msg);
    if (ok && saved) setRecords((rs) => [...(rs ?? []).filter((r) => r.lesson_id !== id), saved!]);
    return ok;
  };

  const previewLesson = preview ? lessons.find((l) => l.id === preview.id) : null;
  const groups = SECTIONS.filter((s) => !section || s.id === section)
    .map((s) => ({ s, items: paged.rows.filter((l) => l.sectionId === s.id), total: shown.filter((l) => l.sectionId === s.id).length }))
    .filter((g) => g.items.length);

  return (
    <div className="stack-lg">
      <div className="page-head">
        <h1>Lesson Plan</h1>
        <p className="muted">The VA Academy curriculum and lesson-production tracker. Hover a lesson for a quick preview; click it for the full brief, where every part of the lesson can be edited.</p>
      </div>

      <Overview counts={counts} total={lessons.length} />

      {error ? <p className="error" role="alert">{error}</p> : !records ? <div className="skeleton academy-skeleton" aria-busy="true"><span /><span /><span /></div> : (
        <div className="lp-layout">
          <nav className="lp-sections card glass" aria-label="Lesson plan sections">
            <SectionButton active={section === ''} onClick={() => setSection('')} title="All sections" lessons={lessons} />
            {SECTIONS.map((s) => (
              <SectionButton key={s.id} active={section === s.id} onClick={() => setSection(s.id)} title={s.title} lessons={lessons.filter((l) => l.sectionId === s.id)} n={s.order} />
            ))}
          </nav>

          <section ref={listTop} className="card glass lp-main" aria-label="Lessons">
            <div className="card-head wrap">
              <h3>{section ? SECTIONS.find((s) => s.id === section)!.title : 'All lessons'} <span className="count">{shown.length}</span></h3>
              <button className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>+ Add lesson</button>
            </div>
            {section && <p className="muted small lp-section-desc">{SECTIONS.find((s) => s.id === section)!.description}</p>}
            <div className="lp-filters">
              <input type="search" aria-label="Search lessons" placeholder="Search title or objective…" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
              <Pick label="Stage" value={f.stage} options={STAGES} onChange={(v) => setF({ ...f, stage: v })} />
              <Pick label="Format" value={f.format} options={FORMATS} onChange={(v) => setF({ ...f, format: v })} />
              <Pick label="Status" value={f.status} options={STATUSES} onChange={(v) => setF({ ...f, status: v })} />
              <Pick label="Audience" value={f.audience} options={AUDIENCES} onChange={(v) => setF({ ...f, audience: v })} />
              {filtered && <button className="link small" onClick={() => setF({ stage: '', format: '', status: '', audience: '', q: '' })}>Clear filters</button>}
            </div>
            {groups.length === 0 ? <Empty>{filtered ? 'No lessons match.' : 'No lessons in this section yet.'}</Empty> : groups.map(({ s, items, total }) => (
              <div key={s.id} className="lp-group">
                {!section && <h4 className="lp-group-title">{s.order}. {s.title} <span className="muted small">{total}</span></h4>}
                <ul className="lp-list">
                  {items.map((l) => (
                    <li key={l.id}>
                      <LessonCard l={l} onOpen={() => openLesson(l.id)} onPreview={showPreview} onHide={hidePreview}
                        onStatus={(st) => save(l.id, { status: st }, `${l.id} → ${st}`)} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <Pager page={paged.page} pages={paged.pages} go={goToPage} />
          </section>
        </div>
      )}

      {previewLesson && preview && !open && <Preview l={previewLesson} rect={preview.rect} />}
      {open && <Drawer l={open} lessons={lessons} onClose={closeLesson} onGo={(id) => { setOpenId(id); setLessonInUrl(id); }} onSave={save} demo={backend.mode === 'demo'} />}
      {openId && !open && records && <MissingLesson id={openId} onClose={closeLesson} />}
      {adding && <AddLesson lessons={lessons} defaultSection={section || SECTIONS[0].id} onClose={() => setAdding(false)}
        onAdded={(r) => { setRecords((rs) => [...(rs ?? []), r]); setSection(r.custom!.sectionId); setAt({ view: view(r.custom!.sectionId), page: Infinity }); }} />}
    </div>
  );
}

function Overview({ counts, total }: { counts: Record<LessonStatus, number>; total: number }) {
  const pct = (n: number) => (total ? (n / total) * 100 : 0);
  return (
    <section className="card glass lp-overview" aria-label="Lesson plan overview">
      <div className="lp-stats">
        <div className="lp-stat"><span className="lp-num">{total}</span><span className="muted small">Lessons</span></div>
        {STATUSES.map((s) => (
          <div key={s} className="lp-stat"><span className="lp-num"><i className={`ls-dot ${statusClass(s)}`} aria-hidden="true" />{counts[s]}</span><span className="muted small">{s}</span></div>
        ))}
      </div>
      <div className="lp-bar" role="img" aria-label={`${counts.Published} of ${total} lessons published, ${counts['In Review']} in review, ${counts.Drafting} drafting`}>
        {(['Published', 'In Review', 'Drafting'] as LessonStatus[]).map((s) => <span key={s} className={statusClass(s)} style={{ width: `${pct(counts[s])}%` }} />)}
      </div>
      <p className="muted small">{Math.round(pct(counts.Published))}% published · start with Section 1 (AI Bots), then follow the stages in order.</p>
    </section>
  );
}

function SectionButton({ active, onClick, title, lessons, n }: { active: boolean; onClick: () => void; title: string; lessons: Lesson[]; n?: number }) {
  const c = statusCounts(lessons);
  const total = lessons.length || 1;
  return (
    <button type="button" className={`lp-section ${active ? 'on' : ''}`} onClick={onClick} aria-pressed={active}>
      <span className="lp-section-title">{n ? <span className="lp-section-n">{n}</span> : null}{title}</span>
      <span className="lp-section-meta muted small">{c.Published}/{lessons.length} published{c.Drafting + c['In Review'] ? ` · ${c.Drafting + c['In Review']} in progress` : ''}</span>
      <span className="lp-mini-bar" aria-hidden="true">
        {(['Published', 'In Review', 'Drafting'] as LessonStatus[]).map((s) => <span key={s} className={statusClass(s)} style={{ width: `${(c[s] / total) * 100}%` }} />)}
      </span>
    </button>
  );
}

function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: string; options: T[]; onChange: (v: string) => void }) {
  return (
    <select aria-label={`Filter by ${label.toLowerCase()}`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}: all</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

function StatusSelect({ value, onChange, label, disabled }: { value: LessonStatus; onChange: (s: LessonStatus) => void; label: string; disabled?: boolean }) {
  return (
    <select className={`ls-select ${statusClass(value)}`} value={value} aria-label={label} disabled={disabled}
      onClick={(e) => e.stopPropagation()} onChange={(e) => onChange(e.target.value as LessonStatus)}>
      {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

function Completeness({ l }: { l: Lesson }) {
  const { done, total } = completeness(l);
  return (
    <span className="lp-complete" title={`Brief ${done} of ${total} parts filled in`} aria-label={`Brief ${done} of ${total} parts filled in`}>
      <span className="lp-complete-bar"><span style={{ width: `${(done / total) * 100}%` }} /></span>
      <span className="muted small">{done}/{total}</span>
    </span>
  );
}

function LessonCard({ l, onOpen, onPreview, onHide, onStatus }: {
  l: Lesson; onOpen: () => void; onPreview: (id: string, el: HTMLElement) => void; onHide: () => void; onStatus: (s: LessonStatus) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="lp-card" role="button" tabIndex={0} data-lesson={l.id}
      aria-label={`${l.id}: ${l.title}. ${l.status}. Open the lesson brief.`}
      onClick={onOpen} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onOpen(); } }}
      onMouseEnter={(e) => onPreview(l.id, e.currentTarget)} onMouseLeave={onHide}
      onFocus={(e) => { if (e.target === e.currentTarget) onPreview(l.id, e.currentTarget); }} onBlur={onHide}>
      <div className="lp-card-main">
        <div className="lp-card-title"><span className="lp-id">{l.id}</span><strong>{l.title}</strong>{l.custom ? <span className="topic-tag">Added</span> : l.edited ? <span className="topic-tag">Edited</span> : null}</div>
        <p className="lp-objective muted">{l.brief.objective}</p>
        <div className="lp-meta small">
          <span>{stageLabel(l)}</span><span>{l.format}</span><span>{l.audience}</span>{mins(l) && <span>{mins(l)}</span>}<span>Owner: {l.owner}</span>
        </div>
      </div>
      <div className="lp-card-side">
        <StatusSelect value={l.status} label={`Status of ${l.id}`} disabled={busy} onChange={async (s) => { setBusy(true); await onStatus(s); setBusy(false); }} />
        <Completeness l={l} />
      </div>
    </div>
  );
}

function Preview({ l, rect }: { l: Lesson; rect: DOMRect }) {
  // Sit to the right of the card when there's room, otherwise just below it.
  const W = 320;
  const right = rect.right + 12 + W < window.innerWidth;
  const style = right
    ? { left: rect.right + 12, top: Math.min(rect.top, window.innerHeight - 220) }
    : { left: Math.max(12, Math.min(rect.left + 24, window.innerWidth - W - 12)), top: rect.bottom + 8 > window.innerHeight - 200 ? rect.top - 200 : rect.bottom + 8 };
  return createPortal(
    <div className="lp-preview glass" style={{ ...style, width: W }} role="tooltip">
      <div className="lp-card-title"><span className="lp-id">{l.id}</span><strong>{l.title}</strong></div>
      <p>{l.brief.objective}</p>
      <div className="lp-meta small"><span>{l.format}</span>{mins(l) && <span>{mins(l)}</span>}<span className={`ls-pill ${statusClass(l.status)}`}>{l.status}</span></div>
    </div>,
    document.body,
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section className="lp-block"><h4>{title}</h4>{children}</section>;
}
const List = ({ items }: { items: string[] }) => <ul className="lp-bullets">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;

function Drawer({ l, lessons, onClose, onGo, onSave, demo }: {
  l: Lesson; lessons: Lesson[]; onClose: () => void; onGo: (id: string) => void; demo: boolean;
  onSave: (id: string, patch: LessonPatch, msg: string) => Promise<boolean>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [notes, setNotes] = useState(l.notes ?? '');
  const [asset, setAsset] = useState(l.assetUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const dirty = useRef(false);
  useEffect(() => { setNotes(l.notes ?? ''); setAsset(l.assetUrl ?? ''); }, [l.id, l.notes, l.assetUrl]);
  useEffect(() => { setEditing(false); dirty.current = false; }, [l.id]);

  // Esc leaves the editor first (asking if there are unsaved edits), then closes the drawer.
  const leaveEdit = () => { if (!dirty.current || window.confirm('Discard your unsaved edits to this lesson?')) { setEditing(false); dirty.current = false; return true; } return false; };
  const close = useRef(onClose); close.current = onClose;
  const esc = useRef(() => {}); esc.current = () => { if (editing) leaveEdit(); else close.current(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') esc.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('.lp-drawer-close')?.focus(); ref.current?.querySelector('.lp-drawer-body')?.scrollTo(0, 0); }, [l.id]);

  const siblings = lessons.filter((x) => x.sectionId === l.sectionId);
  const i = siblings.findIndex((x) => x.id === l.id);
  const prev = siblings[i - 1], next = siblings[i + 1];
  const section = SECTIONS.find((s) => s.id === l.sectionId);
  const b = l.brief;
  const doSave = async (patch: LessonPatch, msg: string) => { setBusy(true); await onSave(l.id, patch, msg); setBusy(false); };
  const notesChanged = notes.trim() !== (l.notes ?? '');
  const assetChanged = asset.trim() !== (l.assetUrl ?? '');

  return createPortal(
    <div className="lp-drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && (!editing || leaveEdit()) && onClose()}>
      <div className="lp-drawer glass" role="dialog" aria-modal="true" aria-labelledby="lp-drawer-title" ref={ref}>
        <div className="lp-drawer-head">
          <div>
            <div className="lp-meta small"><span className="lp-id">{l.id}</span><span>{section?.title}</span></div>
            <h2 id="lp-drawer-title">{l.title}</h2>
          </div>
          <div className="lp-drawer-actions">
            {!editing && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit lesson</button>}
            <button className="btn-icon lp-drawer-close" onClick={() => (!editing || leaveEdit()) && onClose()} aria-label="Close lesson brief">✕</button>
          </div>
        </div>
        {editing ? <LessonEditor l={l} lessons={lessons} demo={demo} onDirty={(d) => { dirty.current = d; }}
          onDone={() => { setEditing(false); dirty.current = false; }} onSave={(patch, msg) => onSave(l.id, patch, msg)} /> : <>
        <div className="lp-drawer-body">
          <dl className="lp-facts">
            <div><dt>Stage</dt><dd>{stageLabel(l)}</dd></div>
            <div><dt>Audience</dt><dd>{l.audience}</dd></div>
            <div><dt>Format</dt><dd>{l.format}</dd></div>
            <div><dt>Length</dt><dd>{mins(l) ?? '—'}</dd></div>
          </dl>

          <div className="lp-edit">
            <label>Status<StatusSelect value={l.status} label={`Status of ${l.id}`} disabled={busy} onChange={(s) => doSave({ status: s }, `${l.id} → ${s}`)} /></label>
            <label>Owner<select value={l.owner} disabled={busy} onChange={(e) => doSave({ owner: e.target.value as Owner }, `Owner set to ${e.target.value}`)}>
              {OWNERS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select></label>
            <button className="btn btn-primary btn-sm" disabled={busy || l.status === 'Published'} onClick={() => doSave({ status: 'Published' }, `${l.id} marked ready (Published)`)}>
              {l.status === 'Published' ? 'Ready ✓' : 'Mark ready'}
            </button>
          </div>

          {l.edited && <p className="muted small">Edited on this page{l.custom ? '' : ' · the original is kept and can be restored from Edit lesson'}.</p>}
          <Block title="Lesson objective"><p>{b.objective}</p></Block>
          {b.outline.length > 0 && (
            <Block title="Teaching outline">
              <ol className="lp-outline">{b.outline.map((s) => <li key={s.step}><span>{s.title}{s.detail ? <span className="muted"> — {s.detail}</span> : null}</span>{s.minutes ? <span className="muted small nowrap">{s.minutes} min</span> : null}</li>)}</ol>
            </Block>
          )}
          {b.talkingPoints.length > 0 && <Block title="Key talking points"><List items={b.talkingPoints} /></Block>}
          {b.demoIdeas.length > 0 && <Block title="Demo ideas"><List items={b.demoIdeas} /></Block>}
          {b.memberActivity && <Block title="Member activity / worksheet"><p>{b.memberActivity}</p></Block>}
          {b.quickCheck?.length ? <Block title="Quick check"><List items={b.quickCheck} /></Block> : null}
          <Block title="Recommended format">
            <p>{b.recommendedFormat}</p>
            {b.presentationNotes && <p className="lp-note">{b.presentationNotes}</p>}
          </Block>
          {b.assetChecklist.length > 0 && <Block title="Asset and recording checklist"><List items={b.assetChecklist} /></Block>}
          <Block title="Assets and resources">
            <label className="lp-asset">Lesson asset link
              <div className="row-start">
                <input type="url" placeholder="https://… (slides, recording, template)" value={asset} maxLength={1000} onChange={(e) => setAsset(e.target.value)} />
                <button className="btn btn-ghost btn-sm" disabled={busy || !assetChanged} onClick={() => doSave({ asset_url: asset }, asset.trim() ? 'Asset link saved' : 'Asset link removed')}>Save</button>
              </div>
            </label>
            {l.assetUrl && <p><a href={l.assetUrl} target="_blank" rel="noopener noreferrer">Open the lesson asset ↗</a></p>}
            {b.resources?.length ? <List items={b.resources} /> : null}
            {b.relatedLessons?.length ? (
              <p className="lp-related">Related lessons: {b.relatedLessons.map((id) => {
                const r = lessons.find((x) => x.id === id);
                return r ? <button key={id} type="button" className="link" onClick={() => onGo(id)} title={r.title}>{id}</button> : null;
              })}</p>
            ) : null}
            {section && <p className="muted small">Reference (structure only): Katam-Bray {section.inspiredBy}</p>}
          </Block>
          <Block title="Carol’s notes">
            <textarea rows={4} maxLength={4000} value={notes} placeholder="Notes for producing or presenting this lesson…" onChange={(e) => setNotes(e.target.value)} />
            <div className="row-end">
              <span className="muted small">{l.updatedAt ? `Last saved ${fmtWhen(l.updatedAt)}` : demo ? 'Demo: saved only in this browser' : ''}</span>
              <button className="btn btn-ghost btn-sm" disabled={busy || !notesChanged} onClick={() => doSave({ notes }, 'Notes saved')}>Save notes</button>
            </div>
          </Block>
        </div>
        <div className="lp-drawer-foot">
          <button className="btn btn-ghost btn-sm" disabled={!prev} onClick={() => prev && onGo(prev.id)}>← {prev ? prev.id : 'Previous'}</button>
          <span className="muted small">{i + 1} of {siblings.length} in this section</span>
          <button className="btn btn-ghost btn-sm" disabled={!next} onClick={() => next && onGo(next.id)}>{next ? next.id : 'Next'} →</button>
        </div>
        </>}
      </div>
    </div>,
    document.body,
  );
}

const toLines = (a: string[]) => a.join('\n');
const fromLines = (s: string) => s.split('\n');
type Step = { title: string; minutes: string; detail: string; key: number };
let stepKey = 0;
const toSteps = (o: LessonContent['outline']): Step[] => o.map((x) => ({ title: x.title, minutes: x.minutes ? String(x.minutes) : '', detail: x.detail ?? '', key: ++stepKey }));

/** The edit form for a whole lesson. Saves a full copy; the original seed lesson stays untouched and can be restored. */
function LessonEditor({ l, lessons, demo, onDirty, onDone, onSave }: {
  l: Lesson; lessons: Lesson[]; demo: boolean; onDirty: (d: boolean) => void; onDone: () => void;
  onSave: (patch: LessonPatch, msg: string) => Promise<boolean>;
}) {
  const start = useMemo(() => contentOf(l), [l]);
  const init = () => ({
    title: start.title, objective: start.objective, stage: start.stage, alsoStages: start.alsoStages, format: start.format, audience: start.audience,
    minutes: start.estimatedMinutes ? String(start.estimatedMinutes) : '', memberActivity: start.memberActivity, recommendedFormat: start.recommendedFormat,
    presentationNotes: start.presentationNotes, talkingPoints: toLines(start.talkingPoints), demoIdeas: toLines(start.demoIdeas), quickCheck: toLines(start.quickCheck),
    assetChecklist: toLines(start.assetChecklist), resources: toLines(start.resources), related: start.relatedLessons.join(', '),
  });
  const [t, setT] = useState(init);
  const [steps, setSteps] = useState<Step[]>(() => toSteps(start.outline));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); }, []);

  const build = (): Partial<LessonContent> => ({
    title: t.title, objective: t.objective, stage: t.stage, alsoStages: t.alsoStages, format: t.format, audience: t.audience,
    estimatedMinutes: t.minutes === '' ? null : Number(t.minutes),
    outline: steps.map((x) => ({ title: x.title, ...(x.minutes ? { minutes: Number(x.minutes) } : {}), ...(x.detail ? { detail: x.detail } : {}) })),
    talkingPoints: fromLines(t.talkingPoints), demoIdeas: fromLines(t.demoIdeas), memberActivity: t.memberActivity, quickCheck: fromLines(t.quickCheck),
    recommendedFormat: t.recommendedFormat, presentationNotes: t.presentationNotes, assetChecklist: fromLines(t.assetChecklist), resources: fromLines(t.resources),
    relatedLessons: t.related.split(/[\s,]+/),
  });
  const changed = useMemo(() => {
    try { return JSON.stringify(validateContent(build())) !== JSON.stringify(validateContent(start)); } catch { return true; }
  }, [t, steps, start]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onDirty(changed); }, [changed, onDirty]);

  const set = <K extends keyof ReturnType<typeof init>>(k: K, v: ReturnType<typeof init>[K]) => setT((x) => ({ ...x, [k]: v }));
  const setStep = (i: number, patch: Partial<Step>) => setSteps((ss) => ss.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => setSteps((ss) => { const n = [...ss]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; });

  const submit = async (content: LessonContent | null, msg: string) => {
    setBusy(true);
    const ok = await onSave({ content }, msg);
    setBusy(false);
    if (ok) onDone();
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    let content: LessonContent;
    try { content = validateContent(build()); } catch (x) { setErr((x as Error).message); return; }
    const unknown = content.relatedLessons.filter((id) => !lessons.some((x) => x.id === id) || id === l.id);
    if (unknown.length) { setErr(`Related lessons: ${unknown.join(', ')} ${unknown.length > 1 ? 'aren’t other lessons' : 'isn’t another lesson'} in the plan.`); return; }
    await submit(content, `${l.id} saved`);
  };
  const lines = (k: 'talkingPoints' | 'demoIdeas' | 'quickCheck' | 'assetChecklist' | 'resources', label: string, rows = 4) => (
    <label><span>{label} <span className="muted small">· one per line</span></span>
      <textarea rows={rows} value={t[k]} onChange={(e) => set(k, e.target.value)} /></label>
  );

  return (
    <form className="lp-editor" onSubmit={save} aria-label={`Edit ${l.id}`}>
      <div className="lp-drawer-body stack">
        <label>Title<input ref={first} required maxLength={200} value={t.title} onChange={(e) => set('title', e.target.value)} /></label>
        <label>Lesson objective<textarea required rows={2} maxLength={500} value={t.objective} onChange={(e) => set('objective', e.target.value)} /></label>
        <div className="form-grid two">
          <label>Stage<select value={t.stage} onChange={(e) => set('stage', e.target.value as Stage)}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Format<select value={t.format} onChange={(e) => set('format', e.target.value as LessonFormat)}>{FORMATS.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Audience<select value={t.audience} onChange={(e) => set('audience', e.target.value as Audience)}>{AUDIENCES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Length (minutes)<input type="number" min={1} max={600} value={t.minutes} onChange={(e) => set('minutes', e.target.value)} /></label>
        </div>
        <fieldset className="lp-also">
          <legend>Also in these stages</legend>
          {STAGES.filter((s) => s !== t.stage && s !== 'All stages').map((s) => (
            <label key={s} className="row-start"><input type="checkbox" checked={t.alsoStages.includes(s)}
              onChange={(e) => set('alsoStages', e.target.checked ? [...t.alsoStages, s] : t.alsoStages.filter((x) => x !== s))} />{s}</label>
          ))}
        </fieldset>

        <fieldset className="lp-steps">
          <legend>Teaching outline</legend>
          {steps.map((x, i) => (
            <div key={x.key} className="lp-step">
              <span className="lp-step-n muted small">{i + 1}</span>
              <input aria-label={`Step ${i + 1} title`} placeholder="Step" maxLength={300} value={x.title} onChange={(e) => setStep(i, { title: e.target.value })} />
              <input aria-label={`Step ${i + 1} minutes`} placeholder="min" type="number" min={1} max={600} value={x.minutes} onChange={(e) => setStep(i, { minutes: e.target.value })} />
              <input aria-label={`Step ${i + 1} detail`} placeholder="Detail (optional)" maxLength={500} value={x.detail} onChange={(e) => setStep(i, { detail: e.target.value })} />
              <span className="lp-step-btns">
                <button type="button" className="btn-icon" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="btn-icon" aria-label={`Move step ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="btn-icon" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps((ss) => ss.filter((_, j) => j !== i))}>✕</button>
              </span>
            </div>
          ))}
          <button type="button" className="link small" onClick={() => setSteps((ss) => [...ss, { title: '', minutes: '', detail: '', key: ++stepKey }])}>+ Add step</button>
        </fieldset>

        {lines('talkingPoints', 'Key talking points')}
        {lines('demoIdeas', 'Demo ideas', 3)}
        <label>Member activity / worksheet<textarea rows={3} maxLength={2000} value={t.memberActivity} onChange={(e) => set('memberActivity', e.target.value)} /></label>
        {lines('quickCheck', 'Quick check', 3)}
        <label>Recommended format<input maxLength={500} value={t.recommendedFormat} onChange={(e) => set('recommendedFormat', e.target.value)} /></label>
        <label>Presentation notes<textarea rows={2} maxLength={2000} value={t.presentationNotes} onChange={(e) => set('presentationNotes', e.target.value)} /></label>
        {lines('assetChecklist', 'Asset and recording checklist')}
        {lines('resources', 'Resources', 3)}
        <label><span>Related lessons <span className="muted small">· lesson IDs, separated by commas</span></span>
          <input value={t.related} placeholder="e.g. AB-02, CK-03" onChange={(e) => set('related', e.target.value)} /></label>
        <p className="muted small">Member-facing content: VA Academy is 100% free and for Filipinos only. No income figures, rates or job promises, no referral payouts, no client names.{demo ? ' Demo: saved only in this browser.' : ''}</p>
        {err && <p className="error" role="alert">{err}</p>}
      </div>
      <div className="lp-drawer-foot">
        {l.edited ? <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
          onClick={() => window.confirm(`Undo all edits to ${l.id} and go back to the ${l.custom ? 'lesson as it was added' : 'original lesson'}?`) && submit(null, `${l.id} restored`)}>Restore original</button> : <span />}
        <span className="row-end">
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => (!changed || window.confirm('Discard your unsaved edits to this lesson?')) && onDone()}>Cancel</button>
          <button className="btn btn-primary btn-sm" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save lesson'}</button>
        </span>
      </div>
    </form>
  );
}

function MissingLesson({ id, onClose }: { id: string; onClose: () => void }) {
  return <Modal title="Lesson not found" onClose={onClose}><p>There’s no lesson {id} in the plan.</p><div className="row-end"><button className="btn btn-primary" onClick={onClose}>OK</button></div></Modal>;
}

function AddLesson({ lessons, defaultSection, onClose, onAdded }: { lessons: Lesson[]; defaultSection: string; onClose: () => void; onAdded: (r: LessonRecord) => void }) {
  const { backend, run } = useApp();
  const [c, setC] = useState<Partial<CustomLesson> & { estimatedMinutes?: number | null }>({
    sectionId: defaultSection, stage: 'Start Here' as Stage, format: 'Video' as LessonFormat, audience: 'Beginner' as Audience, title: '', objective: '', estimatedMinutes: null,
  });
  const [busy, setBusy] = useState(false);
  const section = SECTIONS.find((s) => s.id === c.sectionId) ?? SECTIONS[0];
  const id = nextLessonId(section, lessons);
  return (
    <Modal title="Add a lesson" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        let added: LessonRecord | undefined;
        const ok = await run(async () => { added = await backend.addLesson(id, validateCustom(c, SECTIONS)); }, `${id} added`);
        setBusy(false);
        if (ok && added) { onAdded(added); onClose(); }
      }}>
        <label>Section<select value={c.sectionId} onChange={(e) => setC({ ...c, sectionId: e.target.value })}>
          {SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.order}. {s.title}</option>)}
        </select></label>
        <label>Title<input required maxLength={200} value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} /></label>
        <label>Objective (one line)<input required maxLength={500} value={c.objective} onChange={(e) => setC({ ...c, objective: e.target.value })} /></label>
        <div className="form-grid two">
          <label>Stage<select value={c.stage} onChange={(e) => setC({ ...c, stage: e.target.value as Stage })}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Format<select value={c.format} onChange={(e) => setC({ ...c, format: e.target.value as LessonFormat })}>{FORMATS.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Audience<select value={c.audience} onChange={(e) => setC({ ...c, audience: e.target.value as Audience })}>{AUDIENCES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Length (minutes)<input type="number" min={1} max={600} value={c.estimatedMinutes ?? ''} onChange={(e) => setC({ ...c, estimatedMinutes: e.target.value === '' ? null : Number(e.target.value) })} /></label>
        </div>
        <p className="muted small">It will be {id}. Added lessons are saved in the lesson plan only{backend.mode === 'demo' ? ' (demo: in this browser)' : ''}. Remember: no income figures, rates or job promises in member-facing content.</p>
        <div className="row-end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add lesson'}</button></div>
      </form>
    </Modal>
  );
}
