// Tests the Applications tab's request check (supabase/functions/hiring/request.ts) and its demo mode. Run: node tests/hiring.test.ts
import assert from 'node:assert/strict';
import { target, type HiringRequest } from '../supabase/functions/hiring/request.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const bad = (r: unknown, msg: string) => { assert.throws(() => target(r as HiringRequest), undefined, msg); passed++; console.log('  ✓', msg); };

ok(target({ path: 'applicants' }).path === '/internal/workspace/applicants' && target({ path: 'applicants' }).method === 'GET', 'a page reads by default');
ok(target({ path: 'applicants', query: { search: 'Ana & Co', status: '', page: 2 } }).path.endsWith('?search=Ana+%26+Co&page=2'), 'filters are encoded, empty ones left out');
ok(target({ path: 'applicants/RA-2026-00001/emails/12/retry', method: 'POST' }).path.endsWith('/emails/12/retry'), 'an applicant’s actions are reachable');
for (const path of ['../../admin/users', 'applicants/../../../up', '/etc', 'applicants//x', 'applicants?x=1', 'applicants/a%2Fb', '', 'http://evil.test', 'a/b/c/d/e/f']) bad({ path }, `“${path}” is refused`);
bad({ path: 'applicants', method: 'PATCH' }, 'unknown methods are refused'); bad({}, 'a missing page is refused');
console.log(`\nAll ${passed} Applications checks passed.`);
