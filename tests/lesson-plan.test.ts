// Tests the VA Academy Lesson Plan seed data (src/lib/lessonPlanData.ts) and its logic (src/lib/lessonPlan.ts).
// Run: node tests/lesson-plan.test.ts
import assert from 'node:assert/strict';
import { LESSONS, SECTIONS } from '../src/lib/lessonPlanData.ts';
import { CONTENT_RULE, completeness, contentOf, matches, mergeLessons, nextLessonId, pageOf, sortLessons, statusCounts, validateContent, validateCustom, validatePatch, type LessonRecord } from '../src/lib/lessonPlan.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const err = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };

console.log('Seed data');
ok(SECTIONS.length === 10 && SECTIONS[0].id === 'ai-bots' && SECTIONS[0].order === 1, '10 sections, AI Bots & Interactive Practice Tools first');
const ids = LESSONS.map((l) => l.id);
ok(new Set(ids).size === ids.length, `every lesson ID is unique (${ids.length} lessons)`);
const per = Object.fromEntries(SECTIONS.map((s) => [s.id, LESSONS.filter((l) => l.sectionId === s.id).length]));
ok(per['ai-bots'] === 11 && per.roadmaps === 7 && per['plan-30'] === 28 && per.niche === 6 && per['learning-hub'] === 12 && per['career-kit'] === 15
  && per['ai-lab'] === 9 && per.templates === 13 && per.tools === 14 && per.equipment === 8, 'every lesson from the handoff is seeded in its section');
ok(LESSONS.every((l) => l.status === 'Not Started' && l.owner === 'Carol'), 'all lessons start as Not Started, owned by Carol');
ok(LESSONS.every((l) => l.brief.objective && l.brief.outline.length && l.brief.memberActivity && l.brief.assetChecklist.length), 'every lesson has an objective, outline, member activity and asset checklist');
ok(LESSONS.every((l) => (l.brief.relatedLessons ?? []).every((r) => ids.includes(r))), 'related lessons all exist');
const text = JSON.stringify(LESSONS);
ok(!CONTENT_RULE.test(text), 'no money figures, salaries, income or job promises, or referral payouts in lesson content');

console.log('Saved changes');
const recs: LessonRecord[] = [
  { lesson_id: 'AB-01', status: 'Published', owner: 'Guest', notes: 'Recorded', asset_url: 'https://example.com/ab01', custom: null, updated_at: '2026-12-19T01:00:00Z' },
  { lesson_id: 'AB-12', status: 'Drafting', owner: 'Carol', notes: null, asset_url: null, custom: { sectionId: 'ai-bots', stage: 'Start Here', title: 'Bot recap', format: 'Video', audience: 'Beginner', objective: 'Recap all bots' } },
];
const merged = sortLessons(mergeLessons(LESSONS, recs), SECTIONS);
const ab1 = merged.find((l) => l.id === 'AB-01')!;
ok(ab1.status === 'Published' && ab1.owner === 'Guest' && ab1.notes === 'Recorded' && ab1.assetUrl === 'https://example.com/ab01' && ab1.title.startsWith('Meet Your AI'), 'a saved status, owner, notes and link apply on top of the seed lesson');
const ab12 = merged.find((l) => l.id === 'AB-12')!;
ok(ab12?.custom && ab12.status === 'Drafting' && merged.indexOf(ab12) === merged.indexOf(merged.find((l) => l.id === 'AB-11')!) + 1, 'an added lesson appears at the end of its section');
ok(merged.length === LESSONS.length + 1 && merged[0].id === 'AB-01', 'nothing else changes; AI Bots come first');
const c = statusCounts(merged);
ok(c.Published === 1 && c.Drafting === 1 && c['Not Started'] === LESSONS.length - 1, 'overview counts match the statuses');
ok(completeness(ab1).done === completeness(LESSONS[0]).done + 1, 'adding an asset link moves the brief progress marker');

console.log('Filters and IDs');
ok(merged.filter((l) => matches(l, { sectionId: 'ai-bots', status: 'Not Started' })).length === 10, 'section + status filters work');
ok(merged.filter((l) => matches(l, { stage: 'Level Up' })).some((l) => l.id === 'AB-08'), 'a lesson in two stages shows under both');
ok(merged.filter((l) => matches(l, { q: 'mock interview' })).map((l) => l.id).includes('AB-07'), 'search looks at titles and objectives');
ok(nextLessonId(SECTIONS[0], merged) === 'AB-13' && nextLessonId(SECTIONS[2], merged) === 'P30-31', 'a new lesson gets the next free ID in its section');

console.log('Checks');
ok(/status/.test(err(() => validatePatch({ status: 'Done' as never }))) && /http/.test(err(() => validatePatch({ asset_url: 'javascript:alert(1)' }))), 'bad statuses and non-web links are refused');
ok(validatePatch({ notes: '  ' }).notes === null && validatePatch({ asset_url: '' }).asset_url === null, 'emptying notes or the link clears them');
ok(/title/.test(err(() => validateCustom({ sectionId: 'ai-bots' }, SECTIONS))) && /section/i.test(err(() => validateCustom({ title: 'x', objective: 'y', sectionId: 'nope' }, SECTIONS))), 'an added lesson needs a title, objective and real section');
ok(validateCustom({ title: ' New ', objective: 'Do it', sectionId: 'tools', stage: 'Thrive', format: 'Video', audience: 'Beginner', estimatedMinutes: 20 }, SECTIONS).title === 'New', 'a valid added lesson is cleaned up');

console.log('Editing a whole lesson');
const ab2 = LESSONS.find((l) => l.id === 'AB-02')!;
ok(JSON.stringify(validateContent(contentOf(ab2))) === JSON.stringify(contentOf(ab2)) && LESSONS.every((l) => !!validateContent(contentOf(l))), 'every seed lesson can be opened in the editor and saved unchanged');
const edited = { ...contentOf(ab2), title: 'New title', stage: 'Thrive' as const, alsoStages: ['Thrive', 'Level Up'] as never, outline: [{ title: ' Warm up ', minutes: 5 }, { title: '' }, { title: 'Practice', detail: 'Pairs' }],
  talkingPoints: ['One', ' ', 'Two'], relatedLessons: ['ab-01'] };
const v = validateContent(edited);
ok(v.title === 'New title' && v.alsoStages.join() === 'Level Up' && v.outline.length === 2 && v.outline[0].title === 'Warm up' && v.talkingPoints.join() === 'One,Two' && v.relatedLessons[0] === 'AB-01',
  'edits are cleaned up: blank lines and steps dropped, the main stage not repeated, IDs upper-cased');
const m2 = mergeLessons(LESSONS, [{ lesson_id: 'AB-02', status: 'Drafting', owner: 'Carol', notes: null, asset_url: null, custom: null, content: v }]).find((l) => l.id === 'AB-02')!;
ok(m2.edited && m2.title === 'New title' && m2.stage === 'Thrive' && m2.brief.outline[1].step === 2 && m2.status === 'Drafting' && ab2.title !== 'New title', 'an edited lesson shows the edits; the seed lesson is untouched');
ok(!mergeLessons(LESSONS, [{ lesson_id: 'AB-02', status: 'Drafting', owner: 'Carol', notes: null, asset_url: null, custom: null, content: null }]).find((l) => l.id === 'AB-02')!.edited, 'restoring (no saved content) goes back to the original');
ok(m2.title === 'New title' && matches(m2, { q: 'new title' }) && matches(m2, { stage: 'Level Up' }), 'search and filters use the edited content');
const ab12e = mergeLessons(LESSONS, [{ ...recs[1], content: { ...v, title: 'Recap v2' } }]).find((l) => l.id === 'AB-12')!;
ok(ab12e.custom && ab12e.title === 'Recap v2', 'added lessons can be edited too');
ok(/money|income|referral/.test(err(() => validateContent({ ...contentOf(ab2), talkingPoints: ['You can earn up to a lot'] }))) && /money/.test(err(() => validateContent({ ...contentOf(ab2), objective: 'Charge $10 per task' }))),
  'edits with money figures, income promises or referral payouts are refused');
ok(/title/.test(err(() => validateContent({ ...contentOf(ab2), title: ' ' }))) && /lesson ID/.test(err(() => validateContent({ ...contentOf(ab2), relatedLessons: ['nope'] })))
  && /minutes/.test(err(() => validateContent({ ...contentOf(ab2), outline: [{ title: 'x', minutes: 0 }] }))), 'a title is required; bad IDs and step lengths are refused');
ok(validatePatch({ content: null }).content === null && validatePatch({ content: edited }).content!.title === 'New title', 'saving goes through the same checks');

const all = Array.from({ length: Math.ceil(merged.length / 20) }, (_, i) => pageOf(merged, i + 1, 20));
ok(all.flatMap((p) => p.rows).map((l) => l.id).join() === merged.map((l) => l.id).join() && all.every((p) => p.rows.length <= 20 && p.pages === all.length), 'the pages together hold every lesson once, in order');
ok(pageOf([1, 2, 3], 9, 2).rows.join() === '3' && pageOf([1, 2, 3], Infinity, 2).page === 2 && pageOf([1, 2], 1, 2).pages === 1 && pageOf([], 4, 20).page === 1, 'a page past the end gives the last one, and an empty list has one page');
console.log(`\nAll ${passed} lesson plan checks passed.`);
