// Tests the public application form's checks (src/careers/form.ts). Run: node tests/careers.test.ts
import assert from 'node:assert/strict';
import { MAX_FILE, check, checkField, fullLink, groups, type Field } from '../src/careers/form.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const f = (field: string, type: Field['type'], x: Partial<Field> = {}): Field => ({ field, label: field, type, required: true, max: null, help: null, placeholder: null, autocomplete: null, accept: null, formats: null, hosts: null, options: null, ...x });
const cv = f('resume', 'file', { accept: '.pdf', formats: 'PDF' }), video = f('intro_video_url', 'url', { hosts: ['drive.google.com', 'docs.google.com'] });
const fields = [f('full_name', 'text'), f('email', 'email'), cv, f('portfolio', 'file', { required: false }), video, f('new_question', 'textarea')];

const none = check(fields, {}, {}, false);
ok(['full_name', 'email', 'resume', 'intro_video_url', 'new_question', 'privacy_consent'].every((k) => none[k]) && !none.portfolio, 'an empty form names every required answer, and only those');
const good = { full_name: 'Ana', email: 'ana@example.test', intro_video_url: 'drive.google.com/file/d/1/view', new_question: 'x' };
ok(!Object.keys(check(fields, good, { resume: { name: 'cv.PDF', size: 1000 } }, true)).length, 'a complete form passes');
ok(checkField(f('full_name', 'text'), '   ') !== '', 'spaces alone aren’t an answer');
ok(checkField(f('email', 'email'), 'ana@') !== '' && checkField(f('x', 'text', { max: 3 }), 'abcd').includes('3'), 'a broken email or an over-long answer is caught');
ok(checkField(cv, '', { name: 'cv.docx', size: 10 }).includes('PDF') && checkField(cv, '', { name: 'cv.pdf', size: MAX_FILE + 1 }).includes('10 MB'), 'the wrong kind of file and one over 10 MB are caught before uploading');
ok(!checkField(cv, '', { name: 'cv.pdf', size: MAX_FILE }), 'exactly 10 MB is fine');
ok(['https://example.com/v', 'https://drive.google.com.evil.test/x', 'ftp://drive.google.com/x', 'not a link', 'javascript:alert(1)'].every((l) => checkField(video, l)), 'only real Google Drive links are accepted');
ok(fullLink(' http://drive.google.com/a ') === 'https://drive.google.com/a' && fullLink('drive.google.com/a') === 'https://drive.google.com/a' && fullLink('') === '', 'links pasted without https are completed');
const g = groups(fields);
ok(g.flatMap((x) => x.fields).length === fields.length && g.at(-1)!.fields[0].field === 'new_question', 'a question added later in the hiring app still shows, at the end');
console.log(`\nAll ${passed} careers form checks passed.`);
