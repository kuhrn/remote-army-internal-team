// Tests src/lib/fetchAll.ts against a fake Supabase that, like the real one, returns at most
// `cap` rows per request whatever range is asked for. Run: node tests/fetch-all.test.ts
import assert from 'node:assert/strict';
import { chunks, fetchAll, type PageResult } from '../src/lib/fetchAll.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };

/** A table of `rows` rows (oldest first), served at most `cap` rows per request. */
function fakeTable(rows: number, cap: number, { withCount = true } = {}) {
  const data = Array.from({ length: rows }, (_, i) => ({ id: i }));
  const calls: [number, number][] = [];
  const page = async (from: number, to: number, first: boolean): Promise<PageResult<{ id: number }>> => {
    calls.push([from, to]);
    const slice = data.slice(from, Math.min(to + 1, from + cap));
    return { data: slice, error: null, count: withCount && first ? rows : null };
  };
  return { page, calls };
}

console.log('Loading past the server’s row cap');
{
  const t = fakeTable(2500, 1000);
  const rows = await fetchAll(t.page);
  ok(rows.length === 2500, `loads all 2,500 rows, not just the first 1,000 (${rows.length})`);
  ok(rows[2499].id === 2499, 'the newest rows (the ones that used to be dropped) are included');
  ok(t.calls.length === 3, `in 3 requests (${t.calls.length})`);
}
{
  const t = fakeTable(1200, 500);
  const rows = await fetchAll(t.page);
  ok(rows.length === 1200, `works when the project's cap is lower than the page size (${rows.length})`);
}
{
  const t = fakeTable(1000, 1000);
  const rows = await fetchAll(t.page);
  ok(rows.length === 1000 && t.calls.length === 1, 'exactly one full page needs one request');
}
{
  const t = fakeTable(40, 1000);
  ok((await fetchAll(t.page)).length === 40 && t.calls.length === 1, 'a small table needs one request');
}
{
  const t = fakeTable(0, 1000);
  ok((await fetchAll(t.page)).length === 0 && t.calls.length === 1, 'an empty table returns no rows');
}

console.log('Limits and errors');
{
  const t = fakeTable(5000, 1000);
  const rows = await fetchAll(t.page, 2000);
  ok(rows.length === 2000 && rows[1999].id === 1999, 'max keeps only the first 2,000 rows');
  ok(t.calls.every(([f, to]) => to < 2000 && f < 2000), 'and never asks for rows past max');
}
{
  const t = fakeTable(2500, 1000, { withCount: false });
  ok((await fetchAll(t.page)).length === 2500, 'without a total, keeps going until a short page');
}
await assert.rejects(fetchAll(async () => ({ data: null, error: { message: 'permission denied' } })), /permission denied/);
ok(true, 'a database error is raised, not swallowed');

console.log('chunks');
ok(JSON.stringify(chunks([1, 2, 3, 4, 5], 2)) === '[[1,2],[3,4],[5]]' && chunks([], 100).length === 0, 'splits lists into groups');

console.log(`\nAll ${passed} fetchAll checks passed.`);
