// Applications tab → hiring app (apps/hiring). The pure part, tested in tests/hiring.test.ts. No imports.

export const METHODS = ['GET', 'POST', 'PUT', 'DELETE'] as const;
export interface HiringRequest { path: string; method?: typeof METHODS[number]; query?: Record<string, string | number>; data?: Record<string, unknown> }

/** Checks a request from the page and gives the address inside the hiring app. Only its workspace can be reached. */
export function target(r: HiringRequest): { method: string; path: string } {
  const method = r.method ?? 'GET';
  if (!METHODS.includes(method)) throw new Error('Unknown action.');
  if (typeof r.path !== 'string' || !/^[a-z]+(\/[A-Za-z0-9_-]+){0,4}$/.test(r.path)) throw new Error('Unknown page.');
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(r.query ?? {})) if (v !== '' && v != null) q.set(k, String(v).slice(0, 500));
  return { method, path: `/internal/workspace/${r.path}${q.size ? `?${q}` : ''}` };
}
