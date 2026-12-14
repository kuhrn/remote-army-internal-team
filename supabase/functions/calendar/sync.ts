// Calendar sync core: no network or database code here, so it can be tested on its own.
// The Edge Function (index.ts) supplies a Google Calendar client and a database store.

export const DAYS_BACK = 1;     // events copied from yesterday …
export const DAYS_AHEAD = 14;   // … to two weeks ahead
export const TASK_DAYS_BACK = 7; // tasks due in the last week (and later) are written to the calendar
export const TASK_MARKER = 'ratDashboardTaskId'; // private event property marking events we created

export interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  location?: string;
  htmlLink?: string;
  visibility?: string;
  /** self = true when the event belongs to this calendar, not an invite from someone else's. */
  organizer?: { email?: string; self?: boolean };
  extendedProperties?: { private?: Record<string, string> };
}
export interface EventRow {
  google_event_id: string; calendar_id: string; title: string; all_day: boolean;
  starts_at: string | null; ends_at: string | null; start_date: string;
  location: string | null; html_link: string | null; is_private: boolean; task_id: string | null;
}
export interface TaskLite {
  id: string; title: string; due_date: string | null; status: 'todo' | 'in_progress' | 'done';
  assigned_to: string | null; department_id: string; calendar_event_id: string | null; completed_at: string | null;
}
export interface Mapping { task_id: string; google_event_id: string; calendar_id: string; synced_hash: string }
export interface Person { id: string; full_name: string; departments: string[] }

export interface GoogleApi {
  listEvents(calendarId: string, timeMin: string, timeMax: string): Promise<GEvent[]>;
  insertEvent(calendarId: string, body: Record<string, unknown>): Promise<{ id: string }>;
  patchEvent(calendarId: string, eventId: string, body: Record<string, unknown>): Promise<void>;
  deleteEvent(calendarId: string, eventId: string): Promise<void>;
}
export interface SyncStore {
  replaceEvents(userId: string, rows: EventRow[]): Promise<void>;
  tasksForUser(userId: string, dueFrom: string): Promise<TaskLite[]>;
  tasksByCalendarEventIds(ids: string[]): Promise<TaskLite[]>;
  tasksByIds(ids: string[]): Promise<TaskLite[]>;
  createTaskFromEvent(t: { department_id: string; title: string; due_date: string; calendar_event_id: string; source_label: string }): Promise<TaskLite>;
  updateTaskFromEvent(id: string, patch: { title: string; due_date: string }): Promise<void>;
  mappings(userId: string): Promise<Mapping[]>;
  saveMapping(userId: string, m: Mapping): Promise<void>;
  deleteMapping(userId: string, taskId: string): Promise<void>;
}

// --- small helpers --------------------------------------------------------

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' });
export const manilaDay = (iso: string) => dayFmt.format(new Date(iso));
export function addDays(day: string, n: number) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
/** Start of a Manila day as an ISO timestamp (Manila is UTC+8, no daylight saving). */
export const manilaStart = (day: string) => new Date(`${day}T00:00:00+08:00`).toISOString();

/** "[Carol] Mock interview" → "Carol". */
export function ownerTag(title: string): string | null {
  const m = /^\s*\[([^\]]+)\]/.exec(title);
  return m ? m[1].trim() : null;
}
const firstName = (n: string) => n.trim().split(/\s+/)[0]?.toLowerCase() ?? '';

export function isOurEvent(e: GEvent) {
  return !!e.extendedProperties?.private?.[TASK_MARKER];
}

export function eventToRow(e: GEvent, calendarId: string): EventRow | null {
  if (e.status === 'cancelled' || isOurEvent(e)) return null;
  const allDay = !!e.start?.date;
  const startIso = e.start?.dateTime ?? null;
  const startDate = allDay ? e.start!.date! : startIso ? manilaDay(startIso) : null;
  if (!startDate) return null;
  const isPrivate = e.visibility === 'private' || e.visibility === 'confidential';
  return {
    google_event_id: e.id,
    calendar_id: calendarId,
    title: isPrivate ? 'Busy' : (e.summary?.trim() || '(no title)'),
    all_day: allDay,
    starts_at: startIso,
    ends_at: e.end?.dateTime ?? null,
    start_date: startDate,
    location: isPrivate ? null : e.location ?? null,
    html_link: e.htmlLink ?? null,
    is_private: isPrivate,
    task_id: null,
  };
}

export function taskEventBody(t: TaskLite, appUrl: string) {
  const done = t.status === 'done';
  return {
    summary: `${done ? '✅' : '☐'} ${t.title}`,
    description: `Task from the Remote Army Internal Team dashboard. Tick it off there:\n${appUrl}`,
    start: { date: t.due_date },
    end: { date: addDays(t.due_date!, 1) },
    transparency: 'transparent',               // doesn't block time
    reminders: { useDefault: false, overrides: [] },
    extendedProperties: { private: { [TASK_MARKER]: t.id } },
  };
}
export const taskHash = (t: TaskLite) => `${t.status === 'done' ? 1 : 0}|${t.due_date}|${t.title}`;

const notFound = (e: unknown) => /\b(404|410)\b|not ?found|deleted/i.test(String((e as Error)?.message ?? e));

// --- the sync -------------------------------------------------------------

export interface SyncInput {
  userId: string;
  calendarId: string;
  calendarName: string;
  today: string;                 // Manila YYYY-MM-DD
  people: Person[];              // active staff, for owner tags
  myDepartments: string[];
  isAdmin: boolean;              // admins may tag anyone; heads only people in their own departments
  appUrl: string;
  google: GoogleApi;
  store: SyncStore;
}
export interface SyncResult { eventsRead: number; tasksCreated: number; tasksUpdated: number; pushed: number; removed: number }

export async function syncUser(x: SyncInput): Promise<SyncResult> {
  const r: SyncResult = { eventsRead: 0, tasksCreated: 0, tasksUpdated: 0, pushed: 0, removed: 0 };

  // 1. Calendar → dashboard: copy events; tagged events become tasks.
  const from = addDays(x.today, -DAYS_BACK);
  const to = addDays(x.today, DAYS_AHEAD + 1);
  const events = await x.google.listEvents(x.calendarId, manilaStart(from), manilaStart(to));
  const rows = events.map((e) => eventToRow(e, x.calendarId)).filter((e): e is EventRow => !!e);
  const oursSeen = new Set(events.filter(isOurEvent).map((e) => e.id)); // our task items still in the calendar
  r.eventsRead = rows.length;

  // Only events that belong to this calendar become tasks. An invite from someone else's calendar
  // (anyone can send one, and Google adds it automatically) must not create work in the dashboard.
  const ownEvents = new Set(events.filter((e) => e.organizer?.self === true).map((e) => e.id));
  const tagged = rows.filter((e) => !e.is_private && ownerTag(e.title));
  const existing = new Map((await x.store.tasksByCalendarEventIds(tagged.map((e) => e.google_event_id))).map((t) => [t.calendar_event_id!, t]));
  for (const e of tagged) {
    const task = existing.get(e.google_event_id);
    if (task) {
      e.task_id = task.id;
      if (task.status !== 'done' && (task.due_date !== e.start_date || task.title !== e.title)) {
        await x.store.updateTaskFromEvent(task.id, { title: e.title, due_date: e.start_date });
        r.tasksUpdated++;
      }
      continue;
    }
    if (e.start_date < x.today) continue; // don't create tasks for events already past
    if (!ownEvents.has(e.google_event_id)) continue;
    const owner = x.people.find((p) => firstName(p.full_name) === ownerTag(e.title)!.toLowerCase());
    // A head may only create tasks in departments they head, the same rule as in the dashboard.
    const dept = x.isAdmin
      ? owner?.departments[0] ?? x.myDepartments[0]
      : owner ? owner.departments.find((d) => x.myDepartments.includes(d)) : x.myDepartments[0];
    if (!dept) continue;
    const created = await x.store.createTaskFromEvent({
      department_id: dept, title: e.title, due_date: e.start_date,
      calendar_event_id: e.google_event_id, source_label: `Calendar · ${x.calendarName}`,
    });
    e.task_id = created.id;
    r.tasksCreated++;
  }
  await x.store.replaceEvents(x.userId, rows);

  // 2. Dashboard → calendar: the person's dated tasks as all-day items.
  const since = addDays(x.today, -TASK_DAYS_BACK);
  const tasks = (await x.store.tasksForUser(x.userId, since)).filter((t) =>
    t.due_date && !t.calendar_event_id && (t.status !== 'done' || (t.completed_at && manilaDay(t.completed_at) >= since)));
  const maps = new Map((await x.store.mappings(x.userId)).map((m) => [m.task_id, m]));

  for (const t of tasks) {
    const body = taskEventBody(t, x.appUrl);
    const hash = taskHash(t);
    let m = maps.get(t.id);
    maps.delete(t.id);
    if (m && m.calendar_id !== x.calendarId) { // person switched calendars: move the item
      try { await x.google.deleteEvent(m.calendar_id, m.google_event_id); } catch (e) { if (!notFound(e)) throw e; }
      m = undefined;
    }
    // Deleted in Google (we'd have seen it, as it falls inside the window we just read): put it back.
    if (m && m.calendar_id === x.calendarId && t.due_date! >= from && t.due_date! < to && !oursSeen.has(m.google_event_id)) {
      await x.store.deleteMapping(x.userId, t.id);
      m = undefined;
    }
    if (m && m.synced_hash === hash) continue;
    if (m) {
      try {
        await x.google.patchEvent(m.calendar_id, m.google_event_id, body);
        await x.store.saveMapping(x.userId, { ...m, synced_hash: hash });
        r.pushed++;
        continue;
      } catch (e) {
        if (!notFound(e)) throw e; // someone deleted it in Google: create it again
      }
    }
    const { id } = await x.google.insertEvent(x.calendarId, body);
    await x.store.saveMapping(x.userId, { task_id: t.id, google_event_id: id, calendar_id: x.calendarId, synced_hash: hash });
    r.pushed++;
  }

  // 3. Clean up items for tasks that were deleted or reassigned; forget ones that simply aged out.
  if (maps.size) {
    const still = new Map((await x.store.tasksByIds([...maps.keys()])).map((t) => [t.id, t]));
    for (const m of maps.values()) {
      const t = still.get(m.task_id);
      if (!t || t.assigned_to !== x.userId || !t.due_date) {
        try { await x.google.deleteEvent(m.calendar_id, m.google_event_id); } catch (e) { if (!notFound(e)) throw e; }
        r.removed++;
      }
      await x.store.deleteMapping(x.userId, m.task_id);
    }
  }
  return r;
}
