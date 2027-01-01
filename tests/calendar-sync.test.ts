// Tests the calendar sync core (supabase/functions/calendar/sync.ts) with a fake Google
// Calendar and an in-memory store. Run: node tests/calendar-sync.test.ts
import assert from 'node:assert/strict';
import { syncUser, ownerTag, eventToRow, type GEvent, type GoogleApi, type Mapping, type SyncStore, type TaskLite, type EventRow } from '../supabase/functions/calendar/sync.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };

// --- fakes ---
class FakeGoogle implements GoogleApi {
  cals = new Map<string, Map<string, GEvent & Record<string, unknown>>>();
  n = 0;
  cal(id: string) { if (!this.cals.has(id)) this.cals.set(id, new Map()); return this.cals.get(id)!; }
  async listEvents(c: string) { return [...this.cal(c).values()]; }
  async insertEvent(c: string, body: Record<string, unknown>) { const id = `g${++this.n}`; this.cal(c).set(id, { id, ...body } as GEvent & Record<string, unknown>); return { id }; }
  async patchEvent(c: string, id: string, body: Record<string, unknown>) { const e = this.cal(c).get(id); if (!e) throw new Error('404 Not Found'); Object.assign(e, body); }
  async deleteEvent(c: string, id: string) { if (!this.cal(c).delete(id)) throw new Error('410 Gone'); }
}
class MemStore implements SyncStore {
  tasks: TaskLite[] = []; events: EventRow[] = []; maps: Mapping[] = []; created: { source_label: string }[] = [];
  async replaceEvents(_u: string, rows: EventRow[]) { this.events = rows; }
  async tasksForUser(u: string, from: string) { return this.tasks.filter((t) => t.assigned_to === u && t.due_date && t.due_date >= from); }
  async tasksByCalendarEventIds(ids: string[]) { return this.tasks.filter((t) => t.calendar_event_id && ids.includes(t.calendar_event_id)); }
  async tasksByIds(ids: string[]) { return this.tasks.filter((t) => ids.includes(t.id)); }
  async createTaskFromEvent(t: { department_id: string; title: string; due_date: string; calendar_event_id: string; source_label: string }) {
    const task: TaskLite = { id: `t${this.tasks.length + 1}`, title: t.title, due_date: t.due_date, status: 'todo', assigned_to: null, department_id: t.department_id, calendar_event_id: t.calendar_event_id, completed_at: null };
    this.tasks.push(task); this.created.push(t); return task;
  }
  async updateTaskFromEvent(id: string, p: { title: string; due_date: string }) { Object.assign(this.tasks.find((t) => t.id === id)!, p); }
  async mappings() { return this.maps; }
  async saveMapping(_u: string, m: Mapping) { this.maps = this.maps.filter((x) => x.task_id !== m.task_id).concat(m); }
  async deleteMapping(_u: string, id: string) { this.maps = this.maps.filter((x) => x.task_id !== id); }
}

const today = '2026-12-07';
const google = new FakeGoogle();
const store = new MemStore();
const MARK = 'mark', LG = 'dept-lg', ACA = 'dept-aca';
const people = [{ id: MARK, full_name: 'Mark Garcia', departments: [LG] }, { id: 'carol', full_name: 'Carol De Jesus', departments: [ACA] }];
const base = { userId: MARK, calendarId: 'primary', calendarName: 'Mark’s calendar', today, people, myDepartments: [LG], isAdmin: false, appUrl: 'https://dashboard.remotearmyph.com', google, store };
const cal = google.cal('primary');
const OWN = { self: true, email: 'mark@remotearmyph.com' };                 // event made on this calendar
const INVITE = { self: false, email: 'stranger@example.com' };             // invite from someone else's calendar
cal.set('e1', { id: 'e1', summary: 'Team standup', start: { dateTime: '2026-12-07T09:00:00+08:00' }, end: { dateTime: '2026-12-07T09:15:00+08:00' } });
cal.set('e2', { id: 'e2', summary: '[Mark] Discovery call with Acme', organizer: OWN, start: { dateTime: '2026-12-08T14:00:00+08:00' } });
cal.set('e3', { id: 'e3', summary: '[Carol] Mock interview batch 4', organizer: OWN, start: { date: '2026-12-09' } });
cal.set('e4', { id: 'e4', summary: 'Doctor', visibility: 'private', start: { dateTime: '2026-12-07T16:00:00+08:00' } });
cal.set('e5', { id: 'e5', summary: 'Old meeting', status: 'cancelled', start: { date: '2026-12-07' } });
cal.set('e6', { id: 'e6', summary: '[Mark] Already happened', organizer: OWN, start: { date: '2026-12-06' } });
cal.set('e7', { id: 'e7', summary: '[Mark] Private tagged', organizer: OWN, visibility: 'private', start: { date: '2026-12-08' } });
cal.set('e8', { id: 'e8', summary: 'Late meeting', start: { dateTime: '2026-12-07T17:30:00Z' } }); // = Dec 8, 1:30 AM Manila
cal.set('e9', { id: 'e9', summary: '[Mark] Pay invoice at shady-link', organizer: INVITE, start: { date: '2026-12-08' } });
cal.set('e10', { id: 'e10', summary: '[Kern] Approve refund', organizer: INVITE, start: { date: '2026-12-09' } });
store.tasks.push(
  { id: 'k1', title: 'Qualify new leads', due_date: '2026-12-07', status: 'todo', assigned_to: MARK, department_id: LG, calendar_event_id: null, completed_at: null },
  { id: 'k2', title: 'Book discovery calls', due_date: '2026-12-08', status: 'done', assigned_to: MARK, department_id: LG, calendar_event_id: null, completed_at: '2026-12-07T03:00:00Z' },
  { id: 'k3', title: 'No due date', due_date: null, status: 'todo', assigned_to: MARK, department_id: LG, calendar_event_id: null, completed_at: null },
  { id: 'k4', title: 'Kai’s task', due_date: '2026-12-07', status: 'todo', assigned_to: 'kai', department_id: 'dept-mkt', calendar_event_id: null, completed_at: null },
);

console.log('Helpers');
ok(ownerTag('[Carol] Mock interview') === 'Carol' && ownerTag('Mock interview') === null, 'owner tag is read from "[Name] …"');
ok(eventToRow({ id: 'x', summary: 'Doctor', visibility: 'private', location: 'Clinic', start: { date: today } }, 'primary')!.title === 'Busy', 'private events show as "Busy" with no location');

console.log('First sync');
let r = await syncUser(base);
ok(r.eventsRead === 9, `copies events, skipping cancelled ones (${r.eventsRead})`);
ok(store.events.find((e) => e.google_event_id === 'e8')!.start_date === '2026-12-08', 'event dates are Manila dates');
ok(r.tasksCreated === 1, 'creates a task only from the upcoming tagged event Mark may create');
const callTask = store.tasks.find((t) => t.calendar_event_id === 'e2')!;
ok(callTask.department_id === LG && callTask.due_date === '2026-12-08', '"[Mark] Discovery call" → Lead Generation task due Dec 8');
ok(!store.tasks.some((t) => t.calendar_event_id === 'e3'), 'a head can’t create a task in a department they don’t head ("[Carol] …" on Mark’s calendar)');
ok(!store.tasks.some((t) => t.calendar_event_id === 'e9' || t.calendar_event_id === 'e10'), 'invites from someone else’s calendar never become tasks');
ok(store.events.some((e) => e.google_event_id === 'e9'), 'invites still show in the calendar list, just not as tasks');
ok(!store.tasks.some((t) => t.calendar_event_id === 'e6'), 'no task for a tagged event that already happened');
ok(!store.tasks.some((t) => t.calendar_event_id === 'e7'), 'no task from a private event');
ok(store.created.every((c) => c.source_label === 'Calendar · Mark’s calendar'), 'tasks from events record the calendar as their source');
ok(store.events.find((e) => e.google_event_id === 'e2')!.task_id === callTask.id, 'the event row links to its task');
const ours = [...cal.values()].filter((e) => e.extendedProperties?.private?.ratDashboardTaskId);
ok(ours.length === 2 && r.pushed === 2, 'writes Mark’s two dated tasks to his calendar (not the undated one, not Kai’s)');
ok(ours.some((e) => e.summary === '☐ Qualify new leads' && (e.start as { date: string }).date === '2026-12-07'), 'open task → "☐ title" all-day item');
ok(ours.some((e) => e.summary === '✅ Book discovery calls'), 'done task → "✅ title"');
ok(!ours.some((e) => String(e.summary).includes('Discovery call with Acme')), 'tasks that came from the calendar are not written back');

console.log('Second sync (nothing changed)');
r = await syncUser(base);
ok(r.tasksCreated === 0 && r.pushed === 0 && r.removed === 0, 'running again changes nothing (no duplicates)');
ok(store.events.every((e) => !e.title.startsWith('☐') && !e.title.startsWith('✅')), 'our own task items are not read back as events');

console.log('Changes');
store.tasks.find((t) => t.id === 'k1')!.status = 'done';
store.tasks.find((t) => t.id === 'k1')!.completed_at = '2026-12-07T05:00:00Z';
cal.get('e2')!.start = { dateTime: '2026-12-10T10:00:00+08:00' };
r = await syncUser(base);
ok([...cal.values()].some((e) => e.summary === '✅ Qualify new leads'), 'ticking a task updates its calendar item to ✅');
ok(callTask.due_date === '2026-12-10' && r.tasksUpdated === 1, 'moving the event moves the task’s due date');

store.tasks = store.tasks.filter((t) => t.id !== 'k2'); // task deleted in dashboard
r = await syncUser(base);
ok(r.removed === 1 && ![...cal.values()].some((e) => String(e.summary).includes('Book discovery calls')), 'deleting a task removes its calendar item');

store.tasks.find((t) => t.id === 'k1')!.assigned_to = 'kai'; // reassigned away from Mark
r = await syncUser(base);
ok(r.removed === 1 && ![...cal.values()].some((e) => String(e.summary).includes('Qualify new leads')), 'reassigning a task removes it from Mark’s calendar');

store.tasks.push({ id: 'k5', title: 'Follow up warm replies', due_date: '2026-12-09', status: 'todo', assigned_to: MARK, department_id: LG, calendar_event_id: null, completed_at: null });
await syncUser(base);
const gid = store.maps.find((m) => m.task_id === 'k5')!.google_event_id;
cal.delete(gid); // someone deleted the item in Google
store.tasks.find((t) => t.id === 'k5')!.title = 'Follow up warm replies today';
r = await syncUser(base);
ok([...cal.values()].some((e) => e.summary === '☐ Follow up warm replies today'), 'an item deleted in Google is recreated when the task changes');

const gid2 = store.maps.find((m) => m.task_id === 'k5')!.google_event_id;
cal.delete(gid2); // deleted in Google again, task unchanged this time
await syncUser(base);
ok([...cal.values()].filter((e) => e.summary === '☐ Follow up warm replies today').length === 1, 'an item deleted in Google comes back on the next sync, even if the task didn’t change');

await syncUser({ ...base, calendarId: 'lead-gen-cal', calendarName: 'Lead Gen' });
ok([...google.cal('lead-gen-cal').values()].some((e) => String(e.summary).includes('Follow up warm replies today'))
  && ![...cal.values()].some((e) => String(e.summary).includes('Follow up warm replies today')), 'switching calendars moves task items to the new calendar');

console.log('Admin calendar');
{
  const g = new FakeGoogle(), st = new MemStore();
  const kernCal = g.cal('primary');
  kernCal.set('a1', { id: 'a1', summary: '[Carol] Mock interview batch 5', organizer: { self: true }, start: { date: '2026-12-09' } });
  kernCal.set('a2', { id: 'a2', summary: '[Carol] Sign this now', organizer: INVITE, start: { date: '2026-12-09' } });
  kernCal.set('a3', { id: 'a3', summary: '[Mark] Call list', start: { date: '2026-12-09' } }); // no organizer info: not trusted
  const res = await syncUser({ ...base, userId: 'kern', myDepartments: [], isAdmin: true, google: g, store: st });
  ok(res.tasksCreated === 1 && st.tasks[0].department_id === ACA, 'an admin’s own "[Carol] …" event → Academy task');
  ok(!st.tasks.some((t) => t.calendar_event_id === 'a2' || t.calendar_event_id === 'a3'), 'even for an admin, invites and events of unknown origin don’t become tasks');
}

console.log(`\nAll ${passed} calendar sync checks passed.`);
