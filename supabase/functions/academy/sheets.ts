// The Academy enrollees in the Google Sheet "VA Academy – Remote Army Application Form (Responses)",
// columns B to M, read with a Google service account. The Status column (B) can also be set from the
// dashboard, and new entries can be added (appended below the last row). Pure parts are tested in tests/academy.test.ts.

export const DEFAULT_RANGE = "'Form Responses 1'!B1:M";
/** Read and write, so the Status column can be changed (the sheet is shared with the account as Editor). */
export const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
export const STATUSES = ['APPROVED', 'DECLINED', 'DUPLICATE'] as const;
export type EnrolleeStatus = typeof STATUSES[number];

/** Column positions inside B–M (0 = column B). */
export const ECOL = { status: 0, start: 1, lastCoaching: 2, email: 3, name: 4, phone: 5 } as const;

export interface EnrolleeSheet { headers: string[]; rows: string[][]; row_numbers: number[]; fetched_at: string }

/** Splits a range like 'Form Responses 1'!B1:M into the tab name, first column and header row. */
export function parseRange(range: string) {
  const m = /^(?:'((?:[^']|'')+)'|([^!]+))!([A-Z]+)(\d+)(?::[A-Z]+\d*)?$/.exec(range.trim());
  if (!m) throw new Error(`ENROLLEES_RANGE isn’t a range like 'Form Responses 1'!B1:M.`);
  return { tab: (m[1] ?? m[2]).replace(/''/g, "'"), col: m[3], headerRow: Number(m[4]) };
}
export const colNum = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
export const colName = (n: number): string => (n > 26 ? colName(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26));
export const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

/** First row is the header; every row is padded to the header's width; blank rows are dropped (their sheet row numbers are kept). */
export function parseValues(values: unknown[][] | undefined, now = new Date(), headerRow = 1): EnrolleeSheet {
  const all = (values ?? []).map((r) => (r ?? []).map((c) => String(c ?? '').trim()));
  const headers = all[0] ?? [];
  if (!headers.length) throw new Error('The enrollees sheet has no header row in columns B–M.');
  const rows: string[][] = [], row_numbers: number[] = [];
  all.slice(1).forEach((r, i) => {
    const row = headers.map((_, j) => r[j] ?? '');
    if (row.some((c) => c !== '')) { rows.push(row); row_numbers.push(headerRow + 1 + i); }
  });
  return { headers, rows, row_numbers, fetched_at: now.toISOString() };
}

export function normalizeStatus(s: unknown): EnrolleeStatus {
  const v = String(s ?? '').trim().toUpperCase();
  if (!(STATUSES as readonly string[]).includes(v)) throw new Error('Pick Approved, Declined or Duplicate.');
  return v as EnrolleeStatus;
}

const b64url = (b: Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b;
  let s = ''; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** The signed JWT a service account trades for an access token (RS256). */
export async function serviceAccountJwt(sa: { client_email: string; private_key: string }, nowSec = Math.floor(Date.now() / 1000)) {
  if (!sa?.client_email || !sa?.private_key) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is missing client_email or private_key.');
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: nowSec, exp: nowSec + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`)));
  return `${header}.${claims}.${b64url(sig)}`;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Signs in as the service account and returns a small client for one spreadsheet. `label` names it in error messages. */
export async function sheetClient(saJson: string, sheetId: string, doFetch: Fetch, label = 'enrollees sheet') {
  let sa: { client_email: string; private_key: string };
  try { sa = JSON.parse(saJson); } catch { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON isn’t valid JSON (paste the whole key file).'); }
  const tokenRes = await doFetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await serviceAccountJwt(sa) }),
  });
  const token = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !token.access_token) throw new Error('Google refused the service account key. Check GOOGLE_SERVICE_ACCOUNT_JSON.');
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/`;
  const call = async (range: string, init: RequestInit = {}, query = '') => {
    const res = await doFetch(`${base}${encodeURIComponent(range)}${query}`, { ...init, headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' } });
    const body = await res.json().catch(() => ({}));
    if (res.status === 403 || res.status === 404) {
      throw new Error(init.method && init.method !== 'GET'
        ? `The dashboard can’t write to the ${label}. Share it with ${sa.client_email} as Editor and try again.`
        : `The ${label} isn’t shared with ${sa.client_email}. Share it (Editor) and try again.`);
    }
    if (!res.ok) throw new Error(`Google Sheets error: ${body?.error?.message ?? res.status}`);
    return body;
  };
  return {
    /** The spreadsheet's tab names, in order. */
    tabs: async (): Promise<string[]> => {
      const res = await doFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=sheets.properties.title`, { headers: { Authorization: `Bearer ${token.access_token}` } });
      const body = await res.json().catch(() => ({}));
      if (res.status === 403 || res.status === 404) throw new Error(`The ${label} isn’t shared with ${sa.client_email}. Share it (Editor) and try again.`);
      if (!res.ok) throw new Error(`Google Sheets error: ${body?.error?.message ?? res.status}`);
      return (body.sheets ?? []).map((x: { properties?: { title?: string } }) => x.properties?.title ?? '').filter(Boolean);
    },
    read: (range: string) => call(range, {}, '?majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE'),
    write: (range: string, values: string[][]) => call(range, { method: 'PUT', body: JSON.stringify({ range, majorDimension: 'ROWS', values }) }, '?valueInputOption=RAW'),
    // RAW: what people type is stored as plain text, never run as a formula.
    append: (range: string, values: string[][]) => call(range, { method: 'POST', body: JSON.stringify({ range, majorDimension: 'ROWS', values }) },
      ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS&includeValuesInResponse=false'),
  };
}

/** Fetches columns B–M of the sheet. */
export async function readEnrollees(saJson: string, sheetId: string, range: string, doFetch: Fetch = fetch): Promise<EnrolleeSheet> {
  const { headerRow } = parseRangeLoose(range);
  const client = await sheetClient(saJson, sheetId, doFetch);
  return parseValues((await client.read(range)).values, new Date(), headerRow);
}

/** A range we can't parse still reads (header row 1); only writing needs the exact layout. */
const parseRangeLoose = (range: string) => { try { return parseRange(range); } catch { return { tab: '', col: 'B', headerRow: 1 }; } };

/**
 * Sets the Status cell of one sheet row. To be sure the row wasn't moved since the page loaded, the
 * row is read first and its email and name must still match what the person saw.
 */
export async function setEnrolleeStatus(
  saJson: string, sheetId: string, range: string,
  input: { row: unknown; status: unknown; email?: unknown; name?: unknown }, doFetch: Fetch = fetch,
): Promise<{ row: string[]; row_number: number }> {
  const { tab, col, headerRow } = parseRange(range);
  const status = normalizeStatus(input.status);
  const rowNum = Number(input.row);
  if (!Number.isInteger(rowNum) || rowNum <= headerRow || rowNum > 100000) throw new Error('Unknown enrollee row. Press Refresh.');
  const client = await sheetClient(saJson, sheetId, doFetch);
  const rowRange = `${quoteTab(tab)}!${col}${rowNum}:${colName(colNum(col) + 11)}${rowNum}`; // 12 columns, B–M
  const current = ((await client.read(rowRange)).values?.[0] ?? []).map((c: unknown) => String(c ?? '').trim());
  const same = (a: unknown, b: string | undefined) => String(a ?? '').trim().toLowerCase() === (b ?? '').toLowerCase();
  if (!current.some((c: string) => c) || !same(input.email, current[ECOL.email]) || !same(input.name, current[ECOL.name])) {
    throw Object.assign(new Error('The sheet changed since this page loaded. Press Refresh and try again.'), { status: 409 });
  }
  await client.write(`${quoteTab(tab)}!${col}${rowNum}`, [[status]]);
  const row = Array.from({ length: 12 }, (_, i) => current[i] ?? '');
  row[ECOL.status] = status;
  return { row, row_number: rowNum };
}

// ---------- Adding a new entry ----------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+\d][\d\s()./-]{5,}$/;

/** Checks a new enrollee typed on the page and returns the 12 cells for columns B–M. */
export function cleanEnrollee(values: unknown): string[] {
  if (!Array.isArray(values)) throw new Error('Fill in the enrollee’s details.');
  const row = Array.from({ length: 12 }, (_, i) => String(values[i] ?? '').trim().slice(0, 5000));
  row[ECOL.status] = row[ECOL.status] ? normalizeStatus(row[ECOL.status]) : '';
  if (!row[ECOL.name]) throw new Error('Enter the enrollee’s full name.');
  if (!EMAIL_RE.test(row[ECOL.email])) throw new Error('Enter a valid email address.');
  row[ECOL.email] = row[ECOL.email].toLowerCase();
  if (row[ECOL.phone] && !PHONE_RE.test(row[ECOL.phone])) throw new Error('The contact number should be digits only (spaces, +, - and brackets are fine).');
  if (row.some((c) => c.length >= 5000)) throw new Error('One of the answers is too long (5,000 characters at most).');
  return row;
}

/** The sheet row already holding this email, if any. */
export function duplicateRow(row: string[], sheet: EnrolleeSheet): number | null {
  const e = row[ECOL.email].toLowerCase();
  const i = sheet.rows.findIndex((r) => (r[ECOL.email] ?? '').trim().toLowerCase() === e);
  return i < 0 ? null : sheet.row_numbers[i] ?? null;
}

/** "12/19/2026 14:05:09", Manila time, like a Google Form timestamp. */
export function formTimestamp(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.month}/${p.day}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

/**
 * Adds a new enrollee below the last row. Refused if the email is already in the sheet. When the column
 * before the range is the form's "Timestamp" column, it gets the time the entry was added.
 */
export async function addEnrollee(
  saJson: string, sheetId: string, range: string, values: unknown, doFetch: Fetch = fetch, now = new Date(),
): Promise<{ row: string[]; row_number: number }> {
  const { tab, col, headerRow } = parseRange(range);
  const row = cleanEnrollee(values);
  const client = await sheetClient(saJson, sheetId, doFetch);
  const sheet = parseValues((await client.read(range)).values, now, headerRow);
  const dup = duplicateRow(row, sheet);
  if (dup) throw Object.assign(new Error(`${row[ECOL.email]} is already in the sheet (row ${dup}). Use that entry, or mark it Duplicate.`), { status: 409 });
  const last = colName(colNum(col) + 11);
  let start = col, cells = row;
  if (colNum(col) > 1) {
    const before = colName(colNum(col) - 1);
    const head = String((await client.read(`${quoteTab(tab)}!${before}${headerRow}`)).values?.[0]?.[0] ?? '');
    if (/time\s*stamp/i.test(head)) { start = before; cells = [formTimestamp(now), ...row]; }
  }
  const res = await client.append(`${quoteTab(tab)}!${start}${headerRow}:${last}`, [cells]);
  const m = /![A-Z]+(\d+)/.exec(String(res?.updates?.updatedRange ?? ''));
  const lastRow = sheet.row_numbers.length ? Math.max(...sheet.row_numbers) : headerRow;
  return { row, row_number: m ? Number(m[1]) : lastRow + 1 };
}

// ---------- Approved enrollee → Academy member ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Reads the free-text dates people type in the sheet (2026-12-01, 12/1/2026, December 1, 2026, 1 Dec 2026). Anything else → null. */
export function sheetDate(s: string | undefined): string | null {
  const t = (s ?? '').trim().toLowerCase();
  const ymd = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d));
    return y > 1990 && y < 2100 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
  };
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t); if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); if (m) return ymd(+m[3], +m[1], +m[2]);
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(t); if (m && MONTHS.includes(m[1])) return ymd(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2]);
  m = /^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/.exec(t); if (m && MONTHS.includes(m[2])) return ymd(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]);
  return null;
}

/** "DELA CRUZ, Juan, A." → "Juan A. Dela Cruz". Names without a comma are kept as typed. */
export function memberName(full: string): string {
  const parts = full.split(',').map((p) => p.trim()).filter(Boolean);
  let name = parts.length >= 2 ? [parts[1], ...parts.slice(2), parts[0]].join(' ') : full.trim();
  name = name.replace(/\s+/g, ' ');
  const word = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  return name.split(' ').map((w) => (w === w.toUpperCase() && w.length > 2 && !/\./.test(w) ? word(w) : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/** The Academy member to add when an enrollee is approved. Bad emails or numbers are left out rather than blocking the add. */
export function enrolleeToMember(row: string[]) {
  const email = (row[ECOL.email] ?? '').trim();
  const phone = (row[ECOL.phone] ?? '').trim();
  const start = (row[ECOL.start] ?? '').trim();
  return {
    name: memberName(row[ECOL.name] ?? '') || email || 'New member',
    email: EMAIL_RE.test(email) ? email : null,
    phone: PHONE_RE.test(phone) ? phone : null,
    last_coaching: sheetDate(row[ECOL.lastCoaching]),
    next_topic: null,
    notes: `Approved from the Enrollees sheet${start ? ` (start date: ${start})` : ''}.`,
  };
}

/** True when this person is already an Academy member (same email, or same name when there is no email). */
export function alreadyMember(m: { name: string; email: string | null }, members: { name: string; email: string | null }[]) {
  const norm = (s: string | null) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  return members.some((x) => (m.email && norm(x.email) === norm(m.email)) || norm(x.name) === norm(m.name));
}
