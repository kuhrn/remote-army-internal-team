// Pure helpers for the HR Birthdays list (Notion database "Birthdays": Name, Date and Notes, API version 2025-09-03).
// Notes: gifts or compensation given, and what the celebrant wishes for.
// No network here, so it can be tested with fake answers (tests/hr.test.ts). The dashboard also uses the date
// helpers (next birthday, age) and demo mode uses the checks.

export const COL = { name: 'Name', date: 'Date', notes: 'Notes' } as const;

export interface Birthday { id: string; name: string; date: string | null; notes: string | null; url: string | null; created_at: string | null }
export type BirthdayInput = { name: string; date: string | null; notes?: string | null };

type Rich = { plain_text?: string; text?: { content?: string } }[];
const plain = (r: Rich | undefined) => (r ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('').trim() || null;

// deno-lint-ignore no-explicit-any
export function fromNotion(page: any): Birthday {
  const p = page?.properties ?? {};
  return {
    id: page.id,
    name: plain(p[COL.name]?.title) ?? '(no name)',
    date: p[COL.date]?.date?.start?.slice(0, 10) ?? null,
    notes: plain(p[COL.notes]?.rich_text),
    url: page.url ?? null,
    created_at: page.created_time ?? null,
  };
}

const realDay = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return +m[1] >= 1900 && +m[1] <= 2100 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

/** Checks a new or changed birthday. Fields left out of a change are not touched. */
export function validate(b: Partial<BirthdayInput>, partial = false): Partial<BirthdayInput> {
  const out: Partial<BirthdayInput> = {};
  if (!partial || 'name' in b) {
    const name = String(b.name ?? '').trim().slice(0, 200);
    if (!name) throw new Error('Enter a name.');
    out.name = name;
  }
  if (!partial || 'date' in b) {
    const date = String(b.date ?? '').trim();
    if (!partial && !date) throw new Error('Pick the birthday.');
    if (date && !realDay(date)) throw new Error('Pick a valid date.');
    out.date = date || null;
  }
  if ('notes' in b) {
    const notes = String(b.notes ?? '').trim();
    if (notes.length > 2000) throw new Error('Notes can be 2,000 characters at most.');
    out.notes = notes || null;
  }
  if (!Object.keys(out).length) throw new Error('Nothing to change.');
  return out;
}

/** Notion properties for a new birthday or a change. */
export function toNotion(b: Partial<BirthdayInput>) {
  const props: Record<string, unknown> = {};
  if ('name' in b) props[COL.name] = { title: [{ text: { content: b.name ?? '' } }] };
  if ('date' in b) props[COL.date] = { date: b.date ? { start: b.date } : null };
  if ('notes' in b) props[COL.notes] = { rich_text: b.notes ? [{ text: { content: b.notes } }] : [] };
  return props;
}

/** True when the page belongs to this data source (so a stray ID can't edit another database). */
// deno-lint-ignore no-explicit-any
export const inSource = (page: any, sourceId: string) => {
  const norm = (s: string | undefined) => (s ?? '').replace(/-/g, '').toLowerCase();
  return !!page?.parent && norm(page.parent.data_source_id) === norm(sourceId);
};

// ---------- dates (dashboard) ----------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (m: number) => MONTHS[m - 1] ?? '';
const parts = (d: string) => { const [y, m, day] = d.split('-').map(Number); return { y, m, day }; };

/** "March 5". */
export const birthdayLabel = (d: string) => { const { m, day } = parts(d); return `${monthName(m)} ${day}`; };

/** The next time this birthday comes round (today counts), as YYYY-MM-DD. Feb 29 falls on Feb 28 in other years. */
export function nextBirthday(d: string, today: string): string {
  const { m, day } = parts(d);
  const t = parts(today);
  const on = (y: number) => {
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    const dd = m === 2 && day === 29 && !leap ? 28 : day;
    return `${y}-${String(m).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
  };
  const thisYear = on(t.y);
  return thisYear >= today ? thisYear : on(t.y + 1);
}

export const daysBetween = (a: string, b: string) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

/**
 * The age they turn on their next birthday, or null when the year isn't a real birth year (some entries
 * only hold the month and day, saved with a recent year).
 */
export function turning(d: string, today: string): number | null {
  const born = +d.slice(0, 4);
  if (born > +today.slice(0, 4) - 14) return null;
  return +nextBirthday(d, today).slice(0, 4) - born;
}

/** "Today", "Tomorrow", "in 12 days". */
export function whenLabel(d: string, today: string) {
  const n = daysBetween(today, nextBirthday(d, today));
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`;
}
