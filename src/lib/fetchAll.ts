// Supabase returns at most a fixed number of rows per request (the project's "Max rows" API
// setting, 1,000 by default), whatever .limit() asks for. Anything past it is silently dropped.
// fetchAll reads a query page by page so every matching row is loaded.
// No imports, so the tests can load this file directly with Node.

export interface PageResult<T> { data: T[] | null; error: { message: string } | null; count?: number | null }

/**
 * `page(from, to, first)` must build a fresh query with a stable order (end with .order('id'))
 * and `.range(from, to)`. On the first page, ask for `{ count: 'exact' }` so the total is known
 * even if the server's row cap is lower than `size`. `max` keeps only the first `max` rows.
 */
export async function fetchAll<T>(
  page: (from: number, to: number, first: boolean) => PromiseLike<PageResult<T>>,
  max = Infinity,
  size = 1000,
): Promise<T[]> {
  const out: T[] = [];
  let total = Infinity;
  while (out.length < Math.min(total, max)) {
    const from = out.length;
    const to = Math.min(from + size, max) - 1;
    const { data, error, count } = await page(from, to, from === 0);
    if (error) throw new Error(error.message);
    if (from === 0 && count != null) total = count;
    if (!data?.length) break;
    out.push(...data);
    // Without a total, a short page is the last one.
    if (total === Infinity && data.length < to - from + 1) break;
  }
  return out.length > max ? out.slice(0, max) : out;
}

/** Splits a list into chunks, e.g. ids for .in() filters, which go in the URL. */
export const chunks = <T>(list: T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
