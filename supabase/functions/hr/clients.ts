// Human Resource → Client Directory and Employee Directory: a Google Sheet each, read and edited with the same Google
// service account as the Academy enrollees. The columns come from the sheet's header row, so adding, renaming or moving
// a column in the sheet needs no code change. The Employee Directory leaves out payroll and government-ID columns here,
// on the server, so they never reach the browser. Pure parts are tested in tests/hr.test.ts.
import { colName, colNum, parseRange, parseValues, quoteTab, sheetClient, type Fetch } from '../academy/sheets.ts';

import { cleanCell, cleanClient, cleanFieldName, isSensitive, rowLabel, type ClientSheet } from './clientFields.ts';
export * from './clientFields.ts';

export interface Directory { label: string; what: string; hide?: (header: string) => boolean }
export const CLIENTS: Directory = { label: 'client sheet', what: 'client', hide: isSensitive };
export const EMPLOYEES: Directory = { label: 'employee sheet', what: 'employee', hide: isSensitive };

/** The range to use: the *_RANGE secret when set, otherwise columns A–Z of the sheet's first tab. */
async function resolveRange(dir: Directory, client: Awaited<ReturnType<typeof sheetClient>>, range: string) {
  if (range) return range;
  const first = (await client.tabs())[0];
  if (!first) throw new Error(`The ${dir.label} has no tabs.`);
  return `${quoteTab(first)}!A1:Z`;
}

/** The sheet as the page sees it, plus `cols`: where each shown column sits in the sheet (0 = the range's first column). */
function parse(dir: Directory, values: unknown[][] | undefined, now: Date, headerRow: number): ClientSheet & { cols: number[]; width: number } {
  const sheet = parseValues(values, now, headerRow);
  // Columns with no header (after the last real one) are dropped; a gap in the middle gets a placeholder title.
  let width = sheet.headers.length;
  while (width > 0 && !sheet.headers[width - 1]) width--;
  if (!width) throw new Error(`The ${dir.label} has no header row.`);
  const all = sheet.headers.slice(0, width).map((h, i) => h || `Column ${i + 1}`);
  const cols = all.map((h, i) => (dir.hide?.(h) ? -1 : i)).filter((i) => i >= 0);
  return {
    headers: cols.map((i) => all[i]),
    rows: sheet.rows.map((r) => cols.map((i) => r[i] ?? '')),
    row_numbers: sheet.row_numbers, fetched_at: sheet.fetched_at, cols, width,
  };
}

export async function readSheet(dir: Directory, saJson: string, sheetId: string, range: string, doFetch: Fetch = fetch, now = new Date()): Promise<ClientSheet> {
  const client = await sheetClient(saJson, sheetId, doFetch, dir.label);
  const r = await resolveRange(dir, client, range);
  const { headers, rows, row_numbers, fetched_at } = parse(dir, (await client.read(r)).values, now, parseRange(r).headerRow);
  // Rows whose only content was in hidden columns would show up blank; leave them out.
  const keep = rows.map((row) => row.some(Boolean));
  return { headers, rows: rows.filter((_, i) => keep[i]), row_numbers: row_numbers.filter((_, i) => keep[i]), fetched_at };
}

/**
 * Changes one cell. To be sure the row wasn't moved or changed since the page loaded, the row is read first
 * and its shown columns must still hold what the person saw.
 */
export async function setSheetCell(
  dir: Directory, saJson: string, sheetId: string, range: string,
  input: { row: unknown; col: unknown; value: unknown; expect: unknown }, doFetch: Fetch = fetch,
): Promise<{ row: string[]; row_number: number; label: string }> {
  const client = await sheetClient(saJson, sheetId, doFetch, dir.label);
  const r = await resolveRange(dir, client, range);
  const { tab, col, headerRow } = parseRange(r);
  const rowNum = Number(input.row), c = Number(input.col);
  if (!Number.isInteger(rowNum) || rowNum <= headerRow || rowNum > 100000) throw new Error(`Unknown ${dir.what} row. Press Refresh.`);
  const { headers, cols, width } = parse(dir, (await client.read(`${quoteTab(tab)}!${col}${headerRow}:Z${headerRow}`)).values ?? [[]], new Date(), headerRow);
  if (!Number.isInteger(c) || c < 0 || c >= headers.length) throw new Error('Unknown column. Press Refresh.');
  const value = cleanCell(headers[c], input.value);
  const got: unknown[] = (await client.read(`${quoteTab(tab)}!${col}${rowNum}:${colName(colNum(col) + width - 1)}${rowNum}`)).values?.[0] ?? [];
  const current = cols.map((i) => String(got[i] ?? '').trim());
  const expect = Array.isArray(input.expect) ? input.expect.map((x) => String(x ?? '').trim()) : [];
  if (!current.some(Boolean) || headers.some((_, i) => (expect[i] ?? '') !== current[i])) {
    throw Object.assign(new Error('The sheet changed since this page loaded. Press Refresh and try again.'), { status: 409 });
  }
  await client.write(`${quoteTab(tab)}!${colName(colNum(col) + cols[c])}${rowNum}`, [[value]]);
  current[c] = value;
  return { row: current, row_number: rowNum, label: rowLabel(headers, current) };
}

/** Adds a new row below the last one (plain text, never run as a formula). Hidden columns are left blank. */
export async function addSheetRow(dir: Directory, saJson: string, sheetId: string, range: string, values: unknown, doFetch: Fetch = fetch): Promise<{ row: string[]; row_number: number; label: string }> {
  const client = await sheetClient(saJson, sheetId, doFetch, dir.label);
  const r = await resolveRange(dir, client, range);
  const { tab, col, headerRow } = parseRange(r);
  const sheet = parse(dir, (await client.read(r)).values, new Date(), headerRow);
  const row = cleanClient(sheet.headers, values, dir.what);
  const full: string[] = Array.from({ length: sheet.width }, () => '');
  sheet.cols.forEach((at, i) => { full[at] = row[i]; });
  const res = await client.append(`${quoteTab(tab)}!${col}${headerRow}:${colName(colNum(col) + sheet.width - 1)}`, [full]);
  const m = /![A-Z]+(\d+)/.exec(String(res?.updates?.updatedRange ?? ''));
  const lastRow = sheet.row_numbers.length ? Math.max(...sheet.row_numbers) : headerRow;
  return { row, row_number: m ? Number(m[1]) : lastRow + 1, label: rowLabel(sheet.headers, row) };
}

/**
 * Adds a new field: a header in the first column after the last titled one, in the header row. Refused if that
 * column already holds data (it would be shown under the new name), or if the range has no room left.
 */
export async function addSheetColumn(dir: Directory, saJson: string, sheetId: string, range: string, name: unknown, doFetch: Fetch = fetch): Promise<{ header: string; column: string }> {
  const client = await sheetClient(saJson, sheetId, doFetch, dir.label);
  const r = await resolveRange(dir, client, range);
  const { tab, col, headerRow } = parseRange(r);
  const values: unknown[][] = (await client.read(r)).values ?? [];
  const sheet = parse(dir, values, new Date(), headerRow);
  const all = (values[0] ?? []).slice(0, sheet.width).map((h) => String(h ?? '').trim());
  const header = cleanFieldName(name, all);
  const end = /:([A-Z]+)\d*$/.exec(r)?.[1] ?? 'Z';
  const at = colNum(col) + sheet.width; // the sheet column number of the new field
  if (at > colNum(end)) throw new Error(`The ${dir.label} has no free column left in ${col}–${end}. Remove an unused column in the sheet first.`);
  if (values.slice(1).some((row) => String(row?.[sheet.width] ?? '').trim())) {
    throw new Error(`Column ${colName(at)} of the ${dir.label} has data but no title. Give it a title in the sheet, or clear it, then try again.`);
  }
  await client.write(`${quoteTab(tab)}!${colName(at)}${headerRow}`, [[header]]);
  return { header, column: colName(at) };
}

export const readClients = (sa: string, id: string, range: string, doFetch: Fetch = fetch, now = new Date()) => readSheet(CLIENTS, sa, id, range, doFetch, now);
export const setClientCell = (sa: string, id: string, range: string, input: Parameters<typeof setSheetCell>[4], doFetch: Fetch = fetch) => setSheetCell(CLIENTS, sa, id, range, input, doFetch);
export const addClient = (sa: string, id: string, range: string, values: unknown, doFetch: Fetch = fetch) => addSheetRow(CLIENTS, sa, id, range, values, doFetch);
