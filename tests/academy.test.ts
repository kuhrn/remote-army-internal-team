// Tests the Academy members mapping (supabase/functions/academy/notion.ts) with a made-up Notion row.
// Run: node tests/academy.test.ts
import assert from 'node:assert/strict';
import { parseValues, serviceAccountJwt, readEnrollees, parseRange, setEnrolleeStatus, sheetDate, memberName, enrolleeToMember, alreadyMember, addEnrollee, cleanEnrollee, duplicateRow, formTimestamp } from '../supabase/functions/academy/sheets.ts';
import { fromNotion, toNotion, validate, validatePatch, patchToNotion, inSource, topicsFrom } from '../supabase/functions/academy/notion.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };

const page = {
  object: 'page', id: 'p1', url: 'https://www.notion.so/p1', created_time: '2026-11-02T03:00:00.000Z',
  properties: {
    Name: { type: 'title', title: [{ plain_text: 'Ana ' }, { plain_text: 'Reyes' }] },
    Email: { type: 'email', email: 'ana@example.com' },
    Phone: { type: 'phone_number', phone_number: '+63 917 000 0000' },
    'Last Coaching': { type: 'date', date: { start: '2026-12-10', end: null } },
    'Next Topic': { type: 'select', select: { name: 'Portfolio Creation' } },
    Notes: { type: 'rich_text', rich_text: [{ plain_text: 'Needs help with Canva' }] },
  },
};
const m = fromNotion(page);
ok(m.name === 'Ana Reyes' && m.email === 'ana@example.com' && m.phone === '+63 917 000 0000', 'reads name, email and phone');
ok(m.last_coaching === '2026-12-10' && m.next_topic === 'Portfolio Creation' && m.notes === 'Needs help with Canva', 'reads last coaching, next topic and notes');
const blank = fromNotion({ id: 'p2', properties: { Name: { title: [] }, Email: { email: null }, 'Last Coaching': { date: null }, 'Next Topic': { select: null }, Notes: { rich_text: [] } } });
ok(blank.name === '(no name)' && blank.email === null && blank.last_coaching === null && blank.next_topic === null && blank.notes === null, 'empty Notion fields stay empty');

const topics = topicsFrom({ properties: { 'Next Topic': { select: { options: [{ name: 'Introduction' }, { name: 'Portfolio Creation' }] } } } });
ok(topics.join('|') === 'Introduction|Portfolio Creation', 'topic options come from the Notion column');

const v = validate({ name: '  Ben Cruz ', email: 'ben@example.com', phone: '', next_topic: 'Introduction', last_coaching: '2026-12-18', notes: ' ' }, topics);
ok(v.name === 'Ben Cruz' && v.phone === null && v.notes === null, 'trims text and turns blanks into empty');
const props = toNotion(v);
ok(props.Name.title[0].text.content === 'Ben Cruz' && props['Next Topic'].select.name === 'Introduction' && props['Last Coaching'].date.start === '2026-12-18' && !('Phone' in props) && !('Notes' in props), 'builds Notion properties, leaving out empty fields');
ok(fromNotion({ id: 'x', properties: props }).email === 'ben@example.com', 'what is written reads back the same');

const err = (f: () => unknown) => { try { f(); return ''; } catch (e) { return (e as Error).message; } };
ok(/name/i.test(err(() => validate({ name: ' ' }, topics))), 'a name is required');
ok(/email/i.test(err(() => validate({ name: 'X', email: 'not-an-email' }, topics))), 'a bad email is refused');
ok(/phone/i.test(err(() => validate({ name: 'X', phone: 'call me' }, topics))), 'a bad phone number is refused');
ok(/topic/i.test(err(() => validate({ name: 'X', next_topic: 'Made up' }, topics))), 'only topics that exist in Notion are allowed');

console.log('Editing');
const p1 = validatePatch({ notes: '  Moved to Portfolio  ' }, topics);
ok(Object.keys(p1).join() === 'notes' && p1.notes === 'Moved to Portfolio', 'only the changed field is sent');
const cleared = patchToNotion(validatePatch({ email: '', last_coaching: '', next_topic: '', notes: '' }, topics));
ok(cleared.Email.email === null && cleared['Last Coaching'].date === null && cleared['Next Topic'].select === null && cleared.Notes.rich_text.length === 0, 'emptying a field clears it in Notion');
ok(patchToNotion(validatePatch({ name: 'Ana R. Reyes' }, topics)).Name.title[0].text.content === 'Ana R. Reyes', 'the name can be changed');
ok(/name/i.test(err(() => validatePatch({ name: '' }, topics))), 'the name can’t be emptied');
ok(/email/i.test(err(() => validatePatch({ email: 'nope' }, topics))), 'edits are checked like new entries');
ok(/nothing/i.test(err(() => validatePatch({ id: 'x' } as never, topics))), 'unknown fields are ignored');
ok(inSource({ parent: { type: 'data_source_id', data_source_id: '38744160-23bb-8035-b88c-000bfcd85246' } }, '3874416023bb8035b88c000bfcd85246') && !inSource({ parent: { type: 'page_id', page_id: 'abc' } }, '3874416023bb8035b88c000bfcd85246'), 'only rows of the Academy database can be edited');

console.log('Enrollees sheet');
const sheet = parseValues([['Status', 'Start Date', 'Full Name'], ['APPROVED', '', 'Cruz, Ben'], [], ['', '', ''], ['DECLINED', 'No Show'], [' DUPLICATE ', null, 'Reyes, Ana', 'extra']]);
ok(sheet.headers.join('|') === 'Status|Start Date|Full Name', 'the first row is the header');
ok(sheet.rows.length === 3 && sheet.rows[1].join('|') === 'DECLINED|No Show|' && sheet.rows[2][0] === 'DUPLICATE' && sheet.rows[2].length === 3, 'rows keep sheet order, are padded and trimmed; blank rows are dropped');
ok(sheet.row_numbers.join(',') === '2,5,6', 'each row remembers its row number in the sheet, skipping blank rows');
ok(/header/.test(err(() => parseValues([]))), 'an empty sheet gives a clear error');
const { generateKeyPairSync, createVerify } = await import('node:crypto');
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const sa = { client_email: 'reader@project.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };
const jwt = await serviceAccountJwt(sa, 1_800_000_000);
const [h, c, sig] = jwt.split('.');
const claims = JSON.parse(Buffer.from(c, 'base64url').toString());
ok(claims.iss === sa.client_email && claims.scope.endsWith('/auth/spreadsheets') && claims.exp - claims.iat === 3600, 'the service account asks for sheet access (to set the Status) for one hour');
ok(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(sig, 'base64url')), 'the sign-in token is correctly signed');
const calls: string[] = [];
const fakeFetch = async (url: string) => {
  calls.push(url);
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
  return new Response(JSON.stringify({ values: [['Status', 'Full Name'], ['APPROVED', 'Cruz, Ben']] }));
};
const read = await readEnrollees(JSON.stringify(sa), 'SHEET', "'Form Responses 1'!B1:M", fakeFetch as never);
ok(read.rows[0][1] === 'Cruz, Ben' && decodeURIComponent(calls[1]).includes("'Form Responses 1'!B1:M"), 'reads only columns B to M');
const noShare = async (url: string) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 't' })) : new Response('{}', { status: 403 });
ok(/isn’t shared with reader@/.test(await readEnrollees(JSON.stringify(sa), 'S', 'R', noShare as never).then(() => '', (e) => e.message)), 'an unshared sheet says which account to share it with');

console.log('Enrollee status');
const pr = parseRange("'Form Responses 1'!B1:M");
ok(pr.tab === 'Form Responses 1' && pr.col === 'B' && pr.headerRow === 1, 'the sheet range is understood');
const sheetRow = ['', 'December 1, 2026', '12/9/2026', 'ana.santos@example.com', 'SANTOS, Ana, M.', '09175550000', 'College Graduate', 'a', 'b', 'c', 'TikTok', 'Yes'];
const writes: { url: string; body: string }[] = [];
const statusFetch = async (url: string, init?: RequestInit) => {
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
  if (init?.method === 'PUT') { writes.push({ url: decodeURIComponent(url), body: String(init.body) }); return new Response('{}'); }
  return new Response(JSON.stringify({ values: [sheetRow] }));
};
const set = await setEnrolleeStatus(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", { row: 7, status: 'approved', email: 'Ana.Santos@example.com', name: 'SANTOS, Ana, M.' }, statusFetch as never);
ok(writes.length === 1 && writes[0].url.includes("'Form Responses 1'!B7?") && JSON.parse(writes[0].body).values[0][0] === 'APPROVED', 'setting a status writes only the Status cell of that row');
ok(set.row[0] === 'APPROVED' && set.row[4] === 'SANTOS, Ana, M.', 'the updated row comes back');
const moved = await setEnrolleeStatus(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", { row: 7, status: 'DECLINED', email: 'someone.else@example.com', name: 'Else, Some' }, statusFetch as never).then(() => '', (e) => e.message);
ok(/changed/.test(moved) && writes.length === 1, 'nothing is written if the row no longer holds the same person');
ok(/Pick/.test(await setEnrolleeStatus(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", { row: 7, status: 'MAYBE', email: '', name: '' }, statusFetch as never).then(() => '', (e) => e.message)), 'only Approved, Declined or Duplicate are allowed');
ok(/Unknown/.test(await setEnrolleeStatus(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", { row: 1, status: 'APPROVED', email: '', name: '' }, statusFetch as never).then(() => '', (e) => e.message)), 'the header row can’t be changed');
const noWrite = async (url: string, init?: RequestInit) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 't' })) : init?.method === 'PUT' ? new Response('{}', { status: 403 }) : new Response(JSON.stringify({ values: [sheetRow] }));
ok(/as Editor/.test(await setEnrolleeStatus(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", { row: 7, status: 'APPROVED', email: sheetRow[3], name: sheetRow[4] }, noWrite as never).then(() => '', (e) => e.message)), 'a view-only share says to share the sheet as Editor');

console.log('Adding an enrollee');
const newRow = ['approved', 'December 1, 2026', '', ' Mia.Reyes@Example.com ', 'REYES, Mia, T.', '0917 555 1234', 'College Graduate', 'x', 'y', 'z', 'Facebook', 'Yes'];
const cleaned = cleanEnrollee(newRow);
ok(cleaned.length === 12 && cleaned[0] === 'APPROVED' && cleaned[3] === 'mia.reyes@example.com' && cleaned[4] === 'REYES, Mia, T.', 'a new entry is cleaned up: 12 columns, status in capitals, email lower-case');
ok(cleanEnrollee(['', '', '', 'a@b.co', 'Cruz, Ben'])[0] === '' , 'the status can be left empty');
ok(/name/.test(err(() => cleanEnrollee(['', '', '', 'a@b.co', ' ']))) && /email/.test(err(() => cleanEnrollee(['', '', '', 'nope', 'Cruz, Ben'])))
  && /contact number/.test(err(() => cleanEnrollee(['', '', '', 'a@b.co', 'Cruz, Ben', 'call me']))) && /Pick/.test(err(() => cleanEnrollee(['MAYBE', '', '', 'a@b.co', 'Cruz, Ben']))),
  'a name and valid email are required; bad numbers and statuses are refused');
ok(duplicateRow(cleanEnrollee(['', '', '', 'ANA.santos@example.com', 'x']), { headers: [], rows: [sheetRow], row_numbers: [7], fetched_at: '' }) === 7, 'an email already in the sheet is found, with its row');
ok(formTimestamp(new Date('2026-12-19T06:05:09Z')) === '12/19/2026 14:05:09', 'the timestamp is in Manila time, like a form response');
const appends: { url: string; body: string }[] = [];
const addFetch = (timestampHeader: string) => async (url: string, init?: RequestInit) => {
  const u = decodeURIComponent(url);
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
  if (init?.method === 'POST') { appends.push({ url: u, body: String(init.body) }); return new Response(JSON.stringify({ updates: { updatedRange: "'Form Responses 1'!A9:M9" } })); }
  if (u.includes('!A1?')) return new Response(JSON.stringify({ values: [[timestampHeader]] }));
  return new Response(JSON.stringify({ values: [['Status', 'Start', 'Last', 'Email', 'Name'], sheetRow] }));
};
const added = await addEnrollee(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", newRow, addFetch('Timestamp') as never, new Date('2026-12-19T06:05:09Z'));
const sent = JSON.parse(appends[0].body).values[0];
ok(appends.length === 1 && appends[0].url.includes("'Form Responses 1'!A1:M:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS") && sent[0] === '12/19/2026 14:05:09' && sent[1] === 'APPROVED' && sent.length === 13,
  'a new entry is appended as plain text below the last row, with the form timestamp in column A');
ok(added.row_number === 9 && added.row[4] === 'REYES, Mia, T.', 'the new row and its row number come back');
await addEnrollee(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", newRow, addFetch('Notes') as never);
ok(appends[1].url.includes("!B1:M:append") && JSON.parse(appends[1].body).values[0].length === 12, 'column A is left alone when it isn’t the timestamp column');
const dupAdd = await addEnrollee(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", ['', '', '', sheetRow[3], 'Santos, Ana'], addFetch('Timestamp') as never).then(() => '', (e) => e.message);
ok(/already in the sheet \(row 2\)/.test(dupAdd) && appends.length === 2, 'nothing is added when the email is already in the sheet');
const noAppend = async (url: string, init?: RequestInit) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 't' })) : init?.method === 'POST' ? new Response('{}', { status: 403 }) : new Response(JSON.stringify({ values: [['Status']] }));
ok(/as Editor/.test(await addEnrollee(JSON.stringify(sa), 'S', "'Form Responses 1'!B1:M", newRow, noAppend as never).then(() => '', (e) => e.message)), 'a view-only share says to share the sheet as Editor');

console.log('Approved enrollee → member');
ok(sheetDate('December 1, 2026') === '2026-12-01' && sheetDate('12/9/2026') === '2026-12-09' && sheetDate('2026-11-03') === '2026-11-03' && sheetDate('3 Nov 2026') === '2026-11-03', 'common sheet dates are read');
ok(sheetDate('No Show') === null && sheetDate('') === null && sheetDate('2/30/2026') === null, 'anything that isn’t a real date is left empty');
ok(memberName('SANTOS, Ana, M.') === 'Ana M. Santos' && memberName('Dela Cruz, Juan') === 'Juan Dela Cruz' && memberName('Ben Reyes') === 'Ben Reyes', 'names become First M. Last, like the Members list');
const nm = enrolleeToMember(sheetRow);
ok(nm.name === 'Ana M. Santos' && nm.email === 'ana.santos@example.com' && nm.phone === '09175550000' && nm.last_coaching === '2026-12-09' && /start date: December 1, 2026/.test(nm.notes ?? ''), 'an approved enrollee becomes a member with email, phone, last coaching and a note');
ok(enrolleeToMember(['', '', 'No Show', 'not-an-email', 'Cruz, Ben', 'n/a']).email === null && enrolleeToMember(['', '', '', 'x', 'Cruz, Ben', 'n/a']).phone === null, 'a bad email or number is left out instead of blocking the add');
ok(alreadyMember(nm, [{ name: 'Someone', email: 'ANA.SANTOS@example.com' }]) && alreadyMember(nm, [{ name: 'ana m. santos', email: null }]) && !alreadyMember(nm, [{ name: 'Ana Reyes', email: 'ana.reyes@example.com' }]), 'someone already in Members (same email or name) isn’t added twice');

console.log(`\nAll ${passed} Academy member checks passed.`);
