// Human Resource → Client Directory and Employee Directory: the pure parts (column kinds and checks), shared by the
// server function, demo mode and the page. No imports, so the dashboard can load it too. Tested in tests/hr.test.ts.

export interface ClientSheet { headers: string[]; rows: string[][]; row_numbers: number[]; fetched_at: string }

/** How a column is shown and edited, from its header. */
export type ColumnKind = 'email' | 'phone' | 'url' | 'long' | 'text';
export function columnKind(header: string): ColumnKind {
  const h = header.toLowerCase();
  if (/e-?mail/.test(h)) return 'email';
  if (/phone|mobile|contact (no|number|#)|(contact|emergency)\b.*\b(no|number|#)\s*$|whatsapp|viber/.test(h)) return 'phone';
  if (/website|url|link|linkedin|facebook|site/.test(h)) return 'url';
  if (/note|remark|comment|description|scope|service|task|requirement|instruction|address/.test(h)) return 'long';
  return 'text';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks one cell before it's written. Empty is always allowed (clears the cell). */
export function cleanCell(header: string, value: unknown): string {
  const v = String(value ?? '').trim();
  if (v.length > 5000) throw new Error(`${header || 'That field'} can be 5,000 characters at most.`);
  if (v && columnKind(header) === 'email' && !v.split(/[,;\s]+/).filter(Boolean).every((e) => EMAIL_RE.test(e))) throw new Error(`${header} doesn’t look like an email address.`);
  return v;
}

/**
 * Money and government-ID columns: rates, pay, payment terms, invoices, tax number, SSS, PhilHealth, Pag-IBIG,
 * bank and account numbers. Both directories leave these out on the server, so they never reach the browser;
 * they stay in the sheet, untouched.
 */
export function isSensitive(header: string): boolean {
  return /\btax\b|\btin\b|\bsss\b|phil\s*health|\bhdmf\b|pag-?\s*ibig|\bbank|payroll|salary|\bwages?\b|\bpay\b|payment|billing|invoice|\brates?\b|\bfees?\b|\bprice|\bcost|\bbudget|account\s*(no|number|#)|passport|\bumid\b|\bgsis\b/i.test(header);
}

/** Checks the name of a new column (field): not empty, not a duplicate, and not a money or ID field. */
export function cleanFieldName(name: unknown, existing: string[]): string {
  const v = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!v) throw new Error('Enter a name for the new field.');
  if (v.length > 80) throw new Error('A field name can be 80 characters at most.');
  if (/^[=+\-@]/.test(v)) throw new Error('A field name can’t start with =, +, - or @.');
  if (existing.some((h) => h.trim().toLowerCase() === v.toLowerCase())) throw new Error(`There’s already a field called “${v}”.`);
  if (isSensitive(v)) throw new Error('Pay, rate and government ID fields are kept in the Google Sheet only, not on the dashboard. Add that column in the sheet itself.');
  return v;
}

const NAME_COL = /^(last|sur|family|given|first)\s*name$/i;

/** The columns that hold a person's name (Last name, Given/First name), if the sheet splits it; otherwise the first column. */
export function requiredCols(headers: string[]): number[] {
  const named = headers.map((h, i) => (NAME_COL.test(h.trim()) ? i : -1)).filter((i) => i >= 0);
  return named.length ? named : [0];
}

/** How a row is named on the page: "Given Last" when the name is split into columns, else the first column. */
export function rowLabel(headers: string[], row: string[]): string {
  const find = (re: RegExp) => headers.findIndex((h) => re.test(h.trim()));
  const first = find(/^(given|first)\s*name$/i), last = find(/^(last|sur|family)\s*name$/i);
  if (first >= 0 || last >= 0) return [row[first] ?? '', row[last] ?? ''].map((x) => x.trim()).filter(Boolean).join(' ');
  // A client sheet with one row per VA placement: "Company (VA name)".
  const va = find(/^(assigned\s*va|va\s*assigned|va(\s*name)?)$/i);
  const name = (row[0] ?? '').trim();
  return va > 0 && row[va]?.trim() && name ? `${name} (${row[va].trim()})` : name;
}

/** The column to filter by and show as a tag: "Status" or "Active/Inactive" (not "Marital Status"). */
export function statusColumn(headers: string[]): number {
  const exact = headers.findIndex((h) => /^\s*((client|employee|employment|account)\s+)?status\s*$|^\s*active\s*\/\s*inactive\s*$/i.test(h));
  return exact >= 0 ? exact : headers.findIndex((h) => /status/i.test(h) && !/marital|civil|tax/i.test(h));
}

/** Checks a new row: one value per column, and the name column(s) must be filled in. */
export function cleanClient(headers: string[], values: unknown, what = 'client'): string[] {
  if (!Array.isArray(values)) throw new Error(`Fill in the ${what}’s details.`);
  const row = headers.map((h, i) => cleanCell(h, values[i]));
  const missing = requiredCols(headers).find((i) => !row[i]);
  if (missing !== undefined) throw new Error(`Enter the ${headers[missing] || `${what} name`}.`);
  return row;
}

