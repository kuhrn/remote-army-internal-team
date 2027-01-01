// Reads the Notion lead tracker (API version 2025-09-03) as plain rows, with the column names of Notion's own CSV,
// so the Import window treats both the same (src/lib/leads.ts readLeadRows). It only reads; nothing in Notion changes.
// The network call is passed in, so this can be tested with fake answers (tests/leads.test.ts).

export const TRACKER = 'Lead Generation Tracker';
export const COLUMNS = ['Lead Name', 'Company', 'Email', 'Phone', 'Status', 'Priority', 'Niche', 'Lead Source', 'Country', 'Links', 'First Contact Date', 'Next Follow-up', 'Notes', 'Created time', 'Assigned To'];

type Answer = { status: number; data: any };
export type Call = (path: string, body: unknown) => Promise<Answer>;
const fail = (message: string, status = 400) => Object.assign(new Error(message), { status });

/** A key is only ever sent to Notion, so refuse anything that can't be one. */
export function checkKey(key: unknown): string {
  const k = String(key ?? '').trim();
  if (!/^(ntn_|secret_)[A-Za-z0-9_]{20,200}$/.test(k)) throw fail('That doesn’t look like a Notion key. It starts with “ntn_” or “secret_”.');
  return k;
}

async function ask(call: Call, path: string, body: unknown) {
  const { status, data } = await call(path, body);
  if (status < 300) return data;
  throw fail(status === 401 ? 'Notion didn’t accept this key. Copy it again from Notion.' : status === 429 ? 'Notion is busy. Try again in a minute.'
    : status === 403 || status === 404 ? `The key can’t read “${TRACKER}”. In Notion, open it → ⋯ → Connections, and add your integration.` : `Notion error: ${data?.message ?? status}`, status === 429 ? 429 : status >= 500 ? 502 : 400);
}

const id = (s: unknown) => (/^[0-9a-f-]{32,36}$/i.test(String(s ?? '')) ? String(s) : null);
const words = (rich: any[] | undefined) => (rich ?? []).map((t) => t.plain_text ?? '').join('');

/** The tracker among the lists shared with this key: by its name, or the only one with a "Lead Name" column. */
export async function findTracker(call: Call): Promise<string> {
  const lists: any[] = []; let cursor: string | undefined;
  do {
    const r = await ask(call, '/search', { filter: { property: 'object', value: 'data_source' }, page_size: 100, ...(cursor && { start_cursor: cursor }) });
    lists.push(...(r.results ?? []).filter((d: any) => d.properties?.['Lead Name'] && !d.in_trash && !d.archived)); cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  const named = lists.filter((d) => words(d.title).trim().toLowerCase() === TRACKER.toLowerCase()), hit = named.length ? named : lists;
  if (!hit.length) throw fail(`This key can’t see “${TRACKER}”. In Notion, open it → ⋯ → Connections, and add your integration.`);
  if (hit.length > 1) throw fail(`This key can see ${hit.length} lead lists. Share only “${TRACKER}” with it.`);
  return hit[0].id;
}

/** One value as text. A linked word keeps its address: as [word](address) in names, where the import moves it to Links. */
function text(name: string, p: any): string {
  if (!p) return '';
  const v = p[p.type];
  if (p.type === 'title' || p.type === 'rich_text') return (v ?? []).map((t: any) => {
    const w = t.plain_text ?? '', url = /^https?:\/\//.test(t.href ?? '') && !w.includes(t.href) ? t.href : '';
    return !url ? w : name === 'Lead Name' || name === 'Company' ? `[${w}](${url})` : `${w} ${url} `;
  }).join('').trim();
  if (p.type === 'date') return v?.start ?? '';
  if (p.type === 'select' || p.type === 'status') return v?.name ?? '';
  if (p.type === 'multi_select') return (v ?? []).map((o: any) => o.name).join(', ');
  return typeof v === 'string' ? v : ''; // email, phone, web address, created time
}
export const leadRow = (page: any): string[] => COLUMNS.map((c) => (c === 'Assigned To' ? '' : text(c, page.properties?.[c]) || (c === 'Created time' ? page.created_time ?? '' : '')));

/** Up to 100 leads, and where to go on. The first call finds the tracker. */
export async function readPage(call: Call, at: { source?: unknown; cursor?: unknown }) {
  const source = id(at.source) ?? await findTracker(call), cursor = id(at.cursor);
  const r = await ask(call, `/data_sources/${source}/query`, { page_size: 100, sorts: [{ timestamp: 'created_time', direction: 'ascending' }], ...(cursor && { start_cursor: cursor }) });
  return { source, columns: COLUMNS, rows: (r.results ?? []).filter((p: any) => p.object === 'page' && !p.in_trash && !p.archived).map(leadRow) as string[][], next: (r.has_more && r.next_cursor) || null };
}
