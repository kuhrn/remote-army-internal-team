// Pure helpers for the Academy members list: turn Notion rows (API version 2025-09-03) into plain
// members and back. No network here, so it can be tested with fake answers (tests/academy.test.ts).

export const NOTION_VERSION = '2025-09-03';

/** The Notion columns, by their names in the "VA Academy Members" database. */
export const COL = { name: 'Name', lastCoaching: 'Last Coaching', phone: 'Phone', email: 'Email', nextTopic: 'Next Topic', notes: 'Notes' } as const;

export interface Member {
  id: string; name: string; email: string | null; phone: string | null;
  last_coaching: string | null; next_topic: string | null; notes: string | null;
  url: string | null; created_at: string | null;
}
export type MemberInput = Omit<Member, 'id' | 'url' | 'created_at'>;

type Rich = { plain_text?: string; text?: { content?: string } }[];
const plain = (r: Rich | undefined) => (r ?? []).map((t) => t.plain_text ?? t.text?.content ?? '').join('').trim() || null;

// deno-lint-ignore no-explicit-any
export function fromNotion(page: any): Member {
  const p = page?.properties ?? {};
  return {
    id: page.id,
    name: plain(p[COL.name]?.title) ?? '(no name)',
    email: p[COL.email]?.email || null,
    phone: p[COL.phone]?.phone_number || null,
    last_coaching: p[COL.lastCoaching]?.date?.start?.slice(0, 10) ?? null,
    next_topic: p[COL.nextTopic]?.select?.name ?? null,
    notes: plain(p[COL.notes]?.rich_text),
    url: page.url ?? null,
    created_at: page.created_time ?? null,
  };
}

const clean = (s: string | null | undefined, max = 2000) => { const t = (s ?? '').trim(); return t ? t.slice(0, max) : null; };

/** Checks a new member before it's sent to Notion. Returns the cleaned input or throws a readable error. */
export function validate(m: Partial<MemberInput>, topics: string[]): MemberInput {
  const name = clean(m.name, 200);
  if (!name) throw new Error('Enter a name.');
  const email = clean(m.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email address doesn’t look right.');
  const phone = clean(m.phone, 40);
  if (phone && !/^[+\d][\d\s()./-]{5,}$/.test(phone)) throw new Error('That phone number doesn’t look right.');
  const last = clean(m.last_coaching, 10);
  if (last && !/^\d{4}-\d{2}-\d{2}$/.test(last)) throw new Error('Pick a valid coaching date.');
  const topic = clean(m.next_topic, 100);
  if (topic && topics.length && !topics.includes(topic)) throw new Error('Pick a topic from the list.');
  return { name, email, phone, last_coaching: last, next_topic: topic, notes: clean(m.notes, 2000) };
}

/** Checks a change to some fields of an existing member. Fields left out are not touched. */
export function validatePatch(patch: Partial<MemberInput>, topics: string[]): Partial<MemberInput> {
  const keys = (Object.keys(patch) as (keyof MemberInput)[]).filter((k) => k in EDITABLE);
  if (!keys.length) throw new Error('Nothing to change.');
  // Reuse the full check with a placeholder name when the name isn't being changed.
  const full = validate({ name: 'x', ...patch, ...('name' in patch ? {} : { name: 'x' }) }, topics);
  return Object.fromEntries(keys.map((k) => [k, full[k]]));
}
const EDITABLE: Record<keyof MemberInput, true> = { name: true, email: true, phone: true, last_coaching: true, next_topic: true, notes: true };

/** Notion properties for a change; an emptied field is cleared in Notion. */
export function patchToNotion(patch: Partial<MemberInput>) {
  // deno-lint-ignore no-explicit-any
  const props: Record<string, any> = {};
  if ('name' in patch) props[COL.name] = { title: [{ text: { content: patch.name! } }] };
  if ('email' in patch) props[COL.email] = { email: patch.email ?? null };
  if ('phone' in patch) props[COL.phone] = { phone_number: patch.phone ?? null };
  if ('last_coaching' in patch) props[COL.lastCoaching] = { date: patch.last_coaching ? { start: patch.last_coaching } : null };
  if ('next_topic' in patch) props[COL.nextTopic] = { select: patch.next_topic ? { name: patch.next_topic } : null };
  if ('notes' in patch) props[COL.notes] = { rich_text: patch.notes ? [{ text: { content: patch.notes } }] : [] };
  return props;
}

/** True when a Notion page belongs to the given data source (so only Academy rows can be edited). */
// deno-lint-ignore no-explicit-any
export const inSource = (page: any, sourceId: string) => {
  const norm = (s: string | undefined) => (s ?? '').replace(/-/g, '').toLowerCase();
  return !!page?.parent && norm(page.parent.data_source_id) === norm(sourceId);
};

/** Notion page properties for a new member (empty fields are left out). */
export function toNotion(m: MemberInput) {
  // deno-lint-ignore no-explicit-any
  const props: Record<string, any> = { [COL.name]: { title: [{ text: { content: m.name } }] } };
  if (m.email) props[COL.email] = { email: m.email };
  if (m.phone) props[COL.phone] = { phone_number: m.phone };
  if (m.last_coaching) props[COL.lastCoaching] = { date: { start: m.last_coaching } };
  if (m.next_topic) props[COL.nextTopic] = { select: { name: m.next_topic } };
  if (m.notes) props[COL.notes] = { rich_text: [{ text: { content: m.notes } }] };
  return props;
}

/** Topic options in the order Notion lists them. */
// deno-lint-ignore no-explicit-any
export const topicsFrom = (dataSource: any): string[] => (dataSource?.properties?.[COL.nextTopic]?.select?.options ?? []).map((o: { name: string }) => o.name);
