// Pure logic for the VA Academy Lesson Plan page: merging what Carol saved onto the seed lessons,
// counts, filters and how complete each brief is. No network or React here (tested in tests/lesson-plan.test.ts).
import type { Audience, Lesson, LessonFormat, LessonStatus, Owner, Section, Stage } from './lessonPlanData';

/** One saved row (academy_lessons table / demo store). Seed lessons only store changes; added lessons also store `custom`. */
export interface LessonRecord {
  lesson_id: string;
  status: LessonStatus;
  owner: Owner;
  notes: string | null;
  asset_url: string | null;
  custom: CustomLesson | null;
  /** The whole lesson as Carol edited it on the page. Null means the original content is used. */
  content?: LessonContent | null;
  updated_at?: string | null;
}
/** Everything about a lesson that can be edited (its ID and section stay fixed). */
export interface LessonContent {
  title: string; objective: string; stage: Stage; alsoStages: Stage[]; format: LessonFormat; audience: Audience;
  estimatedMinutes: number | null;
  outline: { title: string; minutes?: number; detail?: string }[];
  talkingPoints: string[]; demoIdeas: string[]; memberActivity: string; quickCheck: string[];
  recommendedFormat: string; presentationNotes: string; assetChecklist: string[]; resources: string[]; relatedLessons: string[];
}
export interface CustomLesson {
  sectionId: string; stage: Stage; title: string; format: LessonFormat; audience: Audience;
  estimatedMinutes?: number | null; objective: string;
}
export type LessonPatch = Partial<Pick<LessonRecord, 'status' | 'owner' | 'notes' | 'asset_url' | 'content'>>;

const STATUS_LIST: LessonStatus[] = ['Not Started', 'Drafting', 'In Review', 'Published'];
const OWNER_LIST: Owner[] = ['Carol', 'Guest', 'AI-assisted'];
const STAGE_LIST: Stage[] = ['Start Here', 'Get Hired', 'Thrive', 'Level Up', 'All stages'];
const FORMAT_LIST: LessonFormat[] = ['Video', 'Guide', 'Template', 'Interactive Tool', 'Worksheet', 'Live Session', 'Bot Practice'];
const AUDIENCE_LIST: Audience[] = ['Beginner', 'Intermediate', 'Beginner + Intermediate'];

/** The seed lessons with Carol's saved changes on top, plus the lessons she added. */
export function mergeLessons(seed: Lesson[], records: LessonRecord[]): Lesson[] {
  const byId = new Map(records.map((r) => [r.lesson_id, r]));
  const apply = (l: Lesson, r?: LessonRecord): Lesson => (r ? applyContent({
    ...l, status: r.status, owner: r.owner, notes: r.notes ?? undefined, assetUrl: r.asset_url ?? undefined, updatedAt: r.updated_at ?? undefined,
  }, r.content) : l);
  const out = seed.map((l) => apply(l, byId.get(l.id)));
  const seedIds = new Set(seed.map((l) => l.id));
  const added = records.filter((r) => r.custom && !seedIds.has(r.lesson_id)).map((r): Lesson => {
    const c = r.custom!;
    return apply({
      id: r.lesson_id, sectionId: c.sectionId, stage: c.stage, title: c.title, format: c.format, audience: c.audience,
      ...(c.estimatedMinutes ? { estimatedMinutes: c.estimatedMinutes } : {}), status: 'Not Started', owner: 'Carol', custom: true,
      order: 1000 + Number(r.lesson_id.split('-')[1] ?? 0),
      brief: { objective: c.objective, outline: [], talkingPoints: [], demoIdeas: [], memberActivity: '', recommendedFormat: c.format, assetChecklist: [] },
    }, r);
  });
  return [...out, ...added];
}

/** A lesson's editable content, for filling in the edit form. */
export function contentOf(l: Lesson): LessonContent {
  const b = l.brief;
  return {
    title: l.title, objective: b.objective, stage: l.stage, alsoStages: [...(l.alsoStages ?? [])], format: l.format, audience: l.audience,
    estimatedMinutes: l.estimatedMinutes ?? null,
    outline: b.outline.map((o) => ({ title: o.title, ...(o.minutes ? { minutes: o.minutes } : {}), ...(o.detail ? { detail: o.detail } : {}) })),
    talkingPoints: [...b.talkingPoints], demoIdeas: [...b.demoIdeas], memberActivity: b.memberActivity, quickCheck: [...(b.quickCheck ?? [])],
    recommendedFormat: b.recommendedFormat, presentationNotes: b.presentationNotes ?? '', assetChecklist: [...b.assetChecklist],
    resources: [...(b.resources ?? [])], relatedLessons: [...(b.relatedLessons ?? [])],
  };
}

/** Puts edited content onto a lesson. */
export function applyContent(l: Lesson, c?: LessonContent | null): Lesson {
  if (!c) return l;
  const opt = <T>(v: T[]) => (v.length ? v : undefined);
  return {
    ...l, title: c.title, stage: c.stage, alsoStages: opt(c.alsoStages), format: c.format, audience: c.audience,
    estimatedMinutes: c.estimatedMinutes ?? undefined, edited: true,
    brief: {
      objective: c.objective, outline: c.outline.map((o, i) => ({ step: i + 1, ...o })), talkingPoints: c.talkingPoints, demoIdeas: c.demoIdeas,
      memberActivity: c.memberActivity, quickCheck: opt(c.quickCheck), recommendedFormat: c.recommendedFormat,
      presentationNotes: c.presentationNotes || undefined, assetChecklist: c.assetChecklist, resources: opt(c.resources), relatedLessons: opt(c.relatedLessons),
    },
  };
}

/** Member-facing content rules: no money figures, rates, salaries, income or job promises, or referral payouts. */
export const CONTENT_RULE = /[₱$€£]\s?\d|\d\s?(php|usd|pesos?|dollars?)\b|\bper hour\b|\/hr\b|salary|income of|earn up to|guaranteed (job|income)|referral (fee|payout|bonus)/i;

/** How much of the brief is filled in, for the small progress marker. */
export function completeness(l: Lesson): { done: number; total: number } {
  const b = l.brief;
  const parts = [!!b.objective, b.outline.length > 0, b.talkingPoints.length > 0, b.demoIdeas.length > 0, !!b.memberActivity,
    !!b.quickCheck?.length, b.assetChecklist.length > 0, !!l.assetUrl];
  return { done: parts.filter(Boolean).length, total: parts.length };
}

export const emptyCounts = (): Record<LessonStatus, number> => ({ 'Not Started': 0, Drafting: 0, 'In Review': 0, Published: 0 });
export function statusCounts(lessons: Lesson[]) {
  const c = emptyCounts();
  for (const l of lessons) c[l.status]++;
  return c;
}

export interface LessonFilters { sectionId?: string; stage?: string; format?: string; status?: string; audience?: string; q?: string }
export function matches(l: Lesson, f: LessonFilters) {
  if (f.sectionId && l.sectionId !== f.sectionId) return false;
  if (f.stage && l.stage !== f.stage && !l.alsoStages?.includes(f.stage as Stage)) return false;
  if (f.format && l.format !== f.format) return false;
  if (f.status && l.status !== f.status) return false;
  if (f.audience && l.audience !== f.audience) return false;
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length) {
    const hay = `${l.id} ${l.title} ${l.brief.objective}`.toLowerCase();
    if (!words.every((w) => hay.includes(w))) return false;
  }
  return true;
}

/** Sections in their order (AI Bots first), lessons in their order within each section. */
export function sortLessons(lessons: Lesson[], sections: Section[]) {
  const pos = new Map(sections.map((s) => [s.id, s.order]));
  return [...lessons].sort((a, b) => (pos.get(a.sectionId) ?? 99) - (pos.get(b.sectionId) ?? 99) || a.order - b.order || a.id.localeCompare(b.id));
}

/** The next free ID in a section, e.g. AB-12. */
export function nextLessonId(section: Section, lessons: Lesson[]) {
  const nums = lessons.filter((l) => l.id.startsWith(`${section.prefix}-`)).map((l) => Number(l.id.split('-')[1]) || 0);
  return `${section.prefix}-${String(Math.max(0, ...nums) + 1).padStart(2, '0')}`;
}

/** Stage label including any extra stages, e.g. "Start Here + Level Up". */
/** One page of a list. A page past the end (after a filter or a status change) gives the last one. */
export function pageOf<T>(list: T[], page: number, size: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const at = Math.min(Math.max(1, page), pages);
  return { rows: list.slice((at - 1) * size, at * size), page: at, pages };
}

export const stageLabel = (l: Lesson) => [l.stage, ...(l.alsoStages ?? [])].join(' + ');

const clean = (s: unknown, max: number) => { const t = String(s ?? '').trim(); return t ? t.slice(0, max) : null; };
const list = (v: unknown, what: string) => {
  const items = (Array.isArray(v) ? v : []).map((x) => clean(x, 500)).filter((x): x is string => !!x);
  if (items.length > 40) throw new Error(`${what}: 40 items at most.`);
  return items;
};

/** Checks an edited lesson before it's saved. */
export function validateContent(c: Partial<LessonContent>): LessonContent {
  const title = clean(c.title, 200);
  if (!title) throw new Error('Enter a lesson title.');
  const objective = clean(c.objective, 500);
  if (!objective) throw new Error('Enter the lesson objective.');
  if (!STAGE_LIST.includes(c.stage!)) throw new Error('Pick a stage.');
  if (!FORMAT_LIST.includes(c.format!)) throw new Error('Pick a format.');
  if (!AUDIENCE_LIST.includes(c.audience!)) throw new Error('Pick an audience.');
  const alsoStages = [...new Set((c.alsoStages ?? []).filter((s) => s !== c.stage))];
  if (!alsoStages.every((s) => STAGE_LIST.includes(s))) throw new Error('Pick stages from the list.');
  const mins = c.estimatedMinutes == null || (c.estimatedMinutes as unknown) === '' ? null : Number(c.estimatedMinutes);
  if (mins != null && (!Number.isInteger(mins) || mins < 1 || mins > 600)) throw new Error('Length must be 1–600 minutes.');
  const outline = (c.outline ?? []).map((o) => {
    const t = clean(o?.title, 300);
    if (!t) return null;
    const m = o.minutes == null || (o.minutes as unknown) === '' ? undefined : Number(o.minutes);
    if (m != null && (!Number.isInteger(m) || m < 1 || m > 600)) throw new Error(`Outline step “${t}”: minutes must be 1–600.`);
    const d = clean(o.detail, 500);
    return { title: t, ...(m ? { minutes: m } : {}), ...(d ? { detail: d } : {}) };
  }).filter((o): o is NonNullable<typeof o> => !!o);
  if (outline.length > 40) throw new Error('Outline: 40 steps at most.');
  const relatedLessons = list(c.relatedLessons, 'Related lessons').map((x) => x.toUpperCase());
  const bad = relatedLessons.find((x) => !/^[A-Z][A-Z0-9]{1,3}-[0-9]{2,3}$/.test(x));
  if (bad) throw new Error(`“${bad}” isn’t a lesson ID (like AB-01).`);
  const out: LessonContent = {
    title, objective, stage: c.stage!, alsoStages, format: c.format!, audience: c.audience!, estimatedMinutes: mins, outline,
    talkingPoints: list(c.talkingPoints, 'Talking points'), demoIdeas: list(c.demoIdeas, 'Demo ideas'), memberActivity: clean(c.memberActivity, 2000) ?? '',
    quickCheck: list(c.quickCheck, 'Quick check'), recommendedFormat: clean(c.recommendedFormat, 500) ?? c.format!, presentationNotes: clean(c.presentationNotes, 2000) ?? '',
    assetChecklist: list(c.assetChecklist, 'Asset checklist'), resources: list(c.resources, 'Resources'), relatedLessons: [...new Set(relatedLessons)],
  };
  const hit = JSON.stringify(out).match(CONTENT_RULE);
  if (hit) throw new Error(`Lesson content can’t include money figures, rates, salaries, income or job promises, or referral payouts (found “${hit[0]}”).`);
  return out;
}

/** Checks a change Carol makes in the drawer or the status dropdown. */
export function validatePatch(p: LessonPatch): LessonPatch {
  const out: LessonPatch = {};
  if ('status' in p) { if (!STATUS_LIST.includes(p.status!)) throw new Error('Pick a status from the list.'); out.status = p.status; }
  if ('owner' in p) { if (!OWNER_LIST.includes(p.owner!)) throw new Error('Pick an owner from the list.'); out.owner = p.owner; }
  if ('notes' in p) out.notes = clean(p.notes, 4000);
  if ('asset_url' in p) {
    const u = clean(p.asset_url, 1000);
    if (u && !/^https?:\/\/\S+$/i.test(u)) throw new Error('The asset link must start with http:// or https://.');
    out.asset_url = u;
  }
  if ('content' in p) out.content = p.content == null ? null : validateContent(p.content);
  if (!Object.keys(out).length) throw new Error('Nothing to change.');
  return out;
}

/** Checks a lesson added with "+ Add lesson". */
export function validateCustom(c: Partial<CustomLesson>, sections: Section[]): CustomLesson {
  const title = clean(c.title, 200);
  if (!title) throw new Error('Enter a lesson title.');
  const objective = clean(c.objective, 500);
  if (!objective) throw new Error('Enter the lesson objective.');
  if (!sections.some((s) => s.id === c.sectionId)) throw new Error('Pick a section.');
  if (!STAGE_LIST.includes(c.stage!)) throw new Error('Pick a stage.');
  if (!FORMAT_LIST.includes(c.format!)) throw new Error('Pick a format.');
  if (!AUDIENCE_LIST.includes(c.audience!)) throw new Error('Pick an audience.');
  const mins = c.estimatedMinutes == null || (c.estimatedMinutes as unknown) === '' ? null : Number(c.estimatedMinutes);
  if (mins != null && (!Number.isInteger(mins) || mins < 1 || mins > 600)) throw new Error('Length must be 1–600 minutes.');
  return { sectionId: c.sectionId!, stage: c.stage!, title, format: c.format!, audience: c.audience!, estimatedMinutes: mins, objective };
}
