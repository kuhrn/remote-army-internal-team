// Tests the Applications tab's request check (supabase/functions/hiring/request.ts) and its demo mode. Run: node tests/hiring.test.ts
import assert from 'node:assert/strict';
import { target, type HiringRequest } from '../supabase/functions/hiring/request.ts';
import { rememberPage, takePage } from '../src/lib/afterLogin.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const bad = (r: unknown, msg: string) => { assert.throws(() => target(r as HiringRequest), undefined, msg); passed++; console.log('  ✓', msg); };

ok(target({ path: 'applicants' }).path === '/internal/workspace/applicants' && target({ path: 'applicants' }).method === 'GET', 'a page reads by default');
ok(target({ path: 'applicants', query: { search: 'Ana & Co', status: '', page: 2 } }).path.endsWith('?search=Ana+%26+Co&page=2'), 'filters are encoded, empty ones left out');
ok(target({ path: 'applicants/RA-2026-00001/emails/12/retry', method: 'POST' }).path.endsWith('/emails/12/retry'), 'an applicant’s actions are reachable');
for (const path of ['../../admin/users', 'applicants/../../../up', '/etc', 'applicants//x', 'applicants?x=1', 'applicants/a%2Fb', '', 'http://evil.test', 'a/b/c/d/e/f']) bad({ path }, `“${path}” is refused`);
bad({ path: 'applicants', method: 'PATCH' }, 'unknown methods are refused'); bad({}, 'a missing page is refused');
// Signing in from the hiring address opens Applications: the wanted page is remembered across sign-in.
const kept = new Map<string, string>();
const box = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
rememberPage('applications/applicants?x=a|b', box, 1_000);
ok(takePage(box, 60_000) === 'applications/applicants?x=a|b' && takePage(box, 60_000) === '', 'the page asked for before sign-in is opened after it, once');
rememberPage('applications', box, 1_000); ok(takePage(box, 1_000 + 31 * 60_000) === '' && kept.size === 0, 'an old one is forgotten');
rememberPage('', box, 1_000); ok(kept.size === 0 && takePage(box, 2_000) === '', 'no page asked for means nothing to open');
console.log(`\nAll ${passed} Applications checks passed.`);
