// Tests the Human Resource helpers: Birthdays (supabase/functions/hr/birthdays.ts) and Client Directory (hr/clients.ts).
// Run: node tests/hr.test.ts
import assert from 'node:assert/strict';
import { addClient, addSheetColumn, addSheetRow, CLIENTS, cleanFieldName, cleanClient, cleanCell, columnKind, EMPLOYEES, isSensitive, readClients, readSheet, requiredCols, rowLabel, setClientCell, setSheetCell, statusColumn } from '../supabase/functions/hr/clients.ts';
import { birthdayLabel, fromNotion, inSource, nextBirthday, toNotion, turning, validate, whenLabel } from '../supabase/functions/hr/birthdays.ts';

let passed = 0;
const ok = (c: unknown, msg: string) => { assert.ok(c, msg); passed++; console.log('  ✓', msg); };
const err = (fn: () => unknown) => { try { fn(); return ''; } catch (e) { return (e as Error).message; } };

console.log('Notion rows');
const page = { id: 'p1', url: 'https://notion.so/p1', created_time: '2026-01-01T00:00:00Z', parent: { type: 'data_source_id', data_source_id: '0a1b2c3d-1111-4222-8333-444455556666' },
  properties: { Name: { title: [{ plain_text: 'Ana ' }, { plain_text: 'Santos' }] }, Date: { date: { start: '1994-01-14' } }, Notes: { rich_text: [{ plain_text: 'Gift card sent. Wishes: a headset.' }] } } };
const b = fromNotion(page);
ok(b.name === 'Ana Santos' && b.date === '1994-01-14' && b.notes === 'Gift card sent. Wishes: a headset.' && b.url === 'https://notion.so/p1', 'a Notion row becomes a name, a date and notes');
ok(fromNotion({ id: 'x', properties: {} }).name === '(no name)' && fromNotion({ id: 'x', properties: {} }).date === null, 'empty rows don’t break the page');
ok(inSource(page, '0a1b2c3d111142228333444455556666') && !inSource(page, 'other'), 'only entries from the Birthdays database can be edited');
const props = toNotion({ name: 'Ben', date: '1990-02-03' }) as Record<string, any>;
ok(props.Name.title[0].text.content === 'Ben' && props.Date.date.start === '1990-02-03' && !('Name' in toNotion({ date: null })), 'changes are sent as Notion properties, only the fields changed');

console.log('Checks');
ok(/name/.test(err(() => validate({ name: ' ', date: '1990-01-01' }))) && /birthday/.test(err(() => validate({ name: 'Ana' }))), 'a new birthday needs a name and a date');
ok(/valid/.test(err(() => validate({ name: 'Ana', date: '1990-02-30' }))) && /valid/.test(err(() => validate({ name: 'Ana', date: 'soon' }))), 'impossible dates are refused');
ok(validate({ date: '' }, true).date === null && !('name' in validate({ date: '1990-01-01' }, true)) && /Nothing/.test(err(() => validate({}, true))), 'a change only touches the fields given');

const np = toNotion({ notes: 'Cake delivered' }) as Record<string, any>;
ok(np.Notes.rich_text[0].text.content === 'Cake delivered' && (toNotion({ notes: null }) as Record<string, any>).Notes.rich_text.length === 0 && Object.keys(np).join() === 'Notes', 'notes are saved to the Notion Notes column; clearing them empties it');
ok(validate({ notes: '  ' }, true).notes === null && /2,000/.test(err(() => validate({ notes: 'x'.repeat(2001) }, true))) && validate({ name: 'Ana', date: '1990-01-01', notes: ' Wishes: flowers ' }).notes === 'Wishes: flowers',
  'notes are trimmed, can be cleared, and are capped at 2,000 characters');

console.log('Dates');
ok(birthdayLabel('1994-01-14') === 'January 14', 'birthdays show as month and day');
ok(nextBirthday('1994-01-14', '2026-12-19') === '2027-01-14' && nextBirthday('1994-12-19', '2026-12-19') === '2026-12-19', 'the next birthday rolls into next year; today counts');
ok(nextBirthday('1988-02-29', '2027-01-01') === '2027-02-28' && nextBirthday('1988-02-29', '2028-01-01') === '2028-02-29', 'Feb 29 birthdays fall on Feb 28 in other years');
ok(turning('1994-01-14', '2026-12-19') === 33 && turning('2026-03-08', '2026-12-19') === null, 'the age is shown only when the year is a real birth year');
ok(whenLabel('1994-12-19', '2026-12-19') === 'Today' && whenLabel('1994-12-20', '2026-12-19') === 'Tomorrow' && whenLabel('1994-12-31', '2026-12-19') === 'in 12 days', 'today, tomorrow and “in N days”');

console.log('Client Directory');
ok(columnKind('Email Address') === 'email' && columnKind('Contact Number') === 'phone' && columnKind('Website') === 'url' && columnKind('Notes') === 'long' && columnKind('Industry') === 'text', 'columns are recognised from their titles');
ok(cleanCell('Email', ' a@b.co ') === 'a@b.co' && /email/.test(err(() => cleanCell('Email', 'nope'))) && cleanCell('Email', '') === '', 'emails are checked; any cell can be cleared');
ok(/Client Name/.test(err(() => cleanClient(['Client Name', 'Email'], ['', 'a@b.co']))) && cleanClient(['Client Name', 'Email'], [' Acme ', '']).join('|') === 'Acme|', 'a new client needs the first column (its name)');
const { generateKeyPairSync } = await import('node:crypto');
const sa = JSON.stringify({ client_email: 'reader@project.iam.gserviceaccount.com', private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() });
const grid = [['Client Name', 'Email', 'Status', ''], ['Bayside Dental', 'lena@bayside.example', 'Active'], [], ['Northpeak', '', 'Paused']];
const sent: { url: string; method: string; body: string }[] = [];
const sheetFetch = async (url: string, init?: RequestInit) => {
  const u = decodeURIComponent(url);
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
  if (u.includes('fields=sheets.properties.title')) return new Response(JSON.stringify({ sheets: [{ properties: { title: 'Clients' } }, { properties: { title: 'Old' } }] }));
  if (init?.method === 'PUT' || init?.method === 'POST') { sent.push({ url: u, method: init.method, body: String(init.body) }); return new Response(JSON.stringify({ updates: { updatedRange: "'Clients'!A6:C6" } })); }
  if (u.includes('!A2:C2')) return new Response(JSON.stringify({ values: [grid[1]] }));
  if (u.includes('!A1:Z1')) return new Response(JSON.stringify({ values: [grid[0]] }));
  return new Response(JSON.stringify({ values: grid }));
};
const cs = await readClients(sa, 'S', '', sheetFetch as never);
ok(cs.headers.join('|') === 'Client Name|Email|Status' && cs.rows.length === 2 && cs.row_numbers.join() === '2,4' && cs.rows[1].join('|') === 'Northpeak||Paused', 'the first tab is read with its own header row; blank rows and untitled end columns are dropped');
const upd = await setClientCell(sa, 'S', '', { row: 2, col: 2, value: 'Paused', expect: grid[1] }, sheetFetch as never);
ok(sent.length === 1 && sent[0].method === 'PUT' && sent[0].url.includes("'Clients'!C2?valueInputOption=RAW") && upd.row[2] === 'Paused', 'editing writes only that cell, as plain text');
ok(/changed/.test(await setClientCell(sa, 'S', '', { row: 2, col: 2, value: 'Ended', expect: ['Someone else', '', ''] }, sheetFetch as never).then(() => '', (e) => e.message)) && sent.length === 1,
  'nothing is written if the row no longer holds what the page showed');
ok(/email/.test(await setClientCell(sa, 'S', '', { row: 2, col: 1, value: 'not an email', expect: grid[1] }, sheetFetch as never).then(() => '', (e) => e.message)), 'bad emails are refused when editing');
const addc = await addClient(sa, 'S', '', ['Copper Kettle', 'hi@copper.example', 'Active'], sheetFetch as never);
ok(sent[1].method === 'POST' && sent[1].url.includes("'Clients'!A1:C:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS") && addc.row_number === 6, 'a new client is appended below the last row, as plain text');
const noShare = async (url: string) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 't' })) : new Response('{}', { status: 403 });
ok(/client sheet isn’t shared with reader@/.test(await readClients(sa, 'S', '', noShare as never).then(() => '', (e) => e.message)), 'an unshared sheet says which account to share it with');

// Employee Directory: the same sheet code, with payroll and government-ID columns left out on the server.
const empHeaders = ['Active/Inactive', 'Employee Number', 'Last Name ', 'Given Name ', 'Marital Status', 'Contact Number', 'Tax Identification Number', 'SSS Number', 'PhilHealth Number ',
  'HDMF PagIbig Number\r', 'Bank', 'Union Bank Payroll Bank Account Number', 'Emergency Contact Person Number '];
ok(empHeaders.filter(isSensitive).length === 6 && !['HMO', 'Employee Number', 'Contact Number', 'Hire Date', 'Number of Dependents', 'Client Name', 'Status'].some(isSensitive),
  'tax, SSS, PhilHealth, Pag-IBIG and bank columns count as sensitive; the rest do not');
ok(columnKind('Emergency Contact Person Number ') === 'phone' && columnKind('Employee Number') === 'text' && columnKind('Number of Dependents') === 'text', 'emergency contact numbers are phone numbers; employee numbers are not');
ok(statusColumn(['Marital Status', 'Active/Inactive']) === 1 && statusColumn(['Name', 'Status']) === 1 && statusColumn(['Name', 'Marital Status']) === -1, 'the status filter uses Status or Active/Inactive, never Marital Status');
ok(requiredCols(['Active/Inactive', 'Last Name', 'Given Name']).join() === '1,2' && requiredCols(['Client Name', 'Email']).join() === '0', 'split name columns are required; otherwise the first column');
ok(rowLabel(['Active/Inactive', 'Last Name', 'Given Name'], ['Active', 'Santos', 'Ana']) === 'Ana Santos' && rowLabel(['Client Name'], ['Acme']) === 'Acme', 'rows are named "Given Last"');
ok(/Given Name/.test(err(() => cleanClient(['Last Name', 'Given Name'], ['Santos', ''], 'employee'))), 'a new employee needs both name columns');
const egrid = [empHeaders, ['Active', 'RA101', 'Santos', 'Ana', 'Single', '0917 555 0000', 'T-SECRET', 'S-SECRET', 'P-SECRET', 'H-SECRET', 'UB', 'ACCT-SECRET', '0918 555 0000'], ['', '', '', '', '', '', 'T-ONLY']];
const esent: { url: string; method: string; body: string }[] = [];
const empFetch = async (url: string, init?: RequestInit) => {
  const u = decodeURIComponent(url);
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
  if (u.includes('fields=sheets.properties.title')) return new Response(JSON.stringify({ sheets: [{ properties: { title: 'Sheet1' } }] }));
  if (init?.method === 'PUT' || init?.method === 'POST') { esent.push({ url: u, method: init.method, body: String(init.body) }); return new Response(JSON.stringify({ updates: { updatedRange: "'Sheet1'!A9:M9" } })); }
  if (u.includes('!A2:M2')) return new Response(JSON.stringify({ values: [egrid[1]] }));
  if (u.includes('!A1:Z1')) return new Response(JSON.stringify({ values: [egrid[0]] }));
  return new Response(JSON.stringify({ values: egrid }));
};
const es = await readSheet(EMPLOYEES, sa, 'E', '', empFetch as never);
ok(es.headers.length === 7 && !JSON.stringify(es).includes('SECRET') && !JSON.stringify(es).includes('T-ONLY') && es.rows.length === 1 && es.headers[6] === 'Emergency Contact Person Number',
  'the employee sheet never sends payroll or government-ID values, and rows holding only those are skipped');
const eupd = await setSheetCell(EMPLOYEES, sa, 'E', '', { row: 2, col: 6, value: '0918 555 1111', expect: es.rows[0] }, empFetch as never);
ok(esent[0].url.includes("'Sheet1'!M2?valueInputOption=RAW") && eupd.label === 'Ana Santos' && !JSON.stringify(eupd).includes('SECRET'), 'an edit lands in the right sheet column, past the hidden ones');
const eadd = await addSheetRow(EMPLOYEES, sa, 'E', '', ['Active', 'RA102', 'Reyes', 'Ben', 'Single', '', ''], empFetch as never);
const appended = JSON.parse(esent[1].body).values[0];
ok(esent[1].url.includes("'Sheet1'!A1:M:append") && appended.length === 13 && appended[3] === 'Ben' && appended.slice(6, 12).every((x: string) => x === '') && eadd.row_number === 9,
  'a new employee is appended with the hidden columns left blank');

// Client sheet: rate and payment columns are left out too; rows are named "Company (VA)".
const realClientHeaders = ['Company Name', 'Contact Person', 'Email', 'Whatsapp', 'Assigned VA', 'Position', 'Start Date', 'End Date', 'Client Rate', 'VA Rate', 'Payment Option', 'VA Contract', 'Client Contract'];
ok(realClientHeaders.filter(isSensitive).join('|') === 'Client Rate|VA Rate|Payment Option' && columnKind('Whatsapp') === 'phone', 'client rates and payment terms are hidden; the rest show');
ok(rowLabel(realClientHeaders, ['Acme', '', '', '', 'Ana Santos']) === 'Acme (Ana Santos)' && rowLabel(realClientHeaders, ['Acme']) === 'Acme', 'a placement row is named after the company and its VA');
const cgrid = [['Company Name', 'Assigned VA', 'Client Rate', 'Notes'], ['Acme', 'Ana', '$9.00', 'hi']];
const cfetch = async (url: string) => url.includes('oauth2') ? new Response(JSON.stringify({ access_token: 't' }))
  : decodeURIComponent(url).includes('fields=sheets') ? new Response(JSON.stringify({ sheets: [{ properties: { title: 'Sheet1' } }] })) : new Response(JSON.stringify({ values: cgrid }));
const cread = await readSheet(CLIENTS, sa, 'C', '', cfetch as never);
ok(cread.headers.join('|') === 'Company Name|Assigned VA|Notes' && !JSON.stringify(cread).includes('$9'), 'client rates never reach the browser');

// Add field: a new header after the last titled column.
ok(cleanFieldName('  Laptop   issued ', ['Name']) === 'Laptop issued', 'field names are tidied');
ok(/already/.test(err(() => cleanFieldName('name', ['Name ']))) && /sheet itself/.test(err(() => cleanFieldName('Daily Rate', []))) && /sheet itself/.test(err(() => cleanFieldName('SSS No', [])))
  && /Enter/.test(err(() => cleanFieldName(' ', []))) && /start with/.test(err(() => cleanFieldName('=HYPERLINK("x")', []))), 'duplicate, empty, formula-like, pay and ID field names are refused');
const fsent: string[] = [];
let fgrid: string[][] = [['Name', 'SSS Number', 'Team'], ['Ana', '123', 'Ops']];
const ffetch = async (url: string, init?: RequestInit) => {
  const u = decodeURIComponent(url);
  if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 't' }));
  if (u.includes('fields=sheets')) return new Response(JSON.stringify({ sheets: [{ properties: { title: 'Sheet1' } }] }));
  if (init?.method === 'PUT') { fsent.push(u + ' ' + String(init.body)); return new Response('{}'); }
  return new Response(JSON.stringify({ values: fgrid }));
};
const fres = await addSheetColumn(EMPLOYEES, sa, 'E', '', 'Laptop issued', ffetch as never);
ok(fres.column === 'D' && fsent.length === 1 && fsent[0].includes("'Sheet1'!D1?valueInputOption=RAW") && fsent[0].includes('Laptop issued'), 'a new field is written as the header of the next empty column (counting hidden ones)');
ok(/already/.test(await addSheetColumn(EMPLOYEES, sa, 'E', '', 'sss number', ffetch as never).then(() => '', (e) => e.message)), 'a hidden column’s name counts as taken');
fgrid = [['Name', 'Team'], ['Ana', 'Ops', 'stray note']];
ok(/has data but no title/.test(await addSheetColumn(EMPLOYEES, sa, 'E', '', 'Shirt size', ffetch as never).then(() => '', (e) => e.message)) && fsent.length === 1, 'a new field never takes over an untitled column that holds data');
fgrid = [['A', 'B'], ['x', 'y']];
ok(/no free column/.test(await addSheetColumn(EMPLOYEES, sa, 'E', "'Sheet1'!A1:B", 'C', ffetch as never).then(() => '', (e) => e.message)), 'a full range is refused');

console.log(`\nAll ${passed} Human Resource checks passed.`);
