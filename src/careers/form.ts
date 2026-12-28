// The public application form: its shape and the checks made before sending. The hiring app checks everything again.
// No imports, so tests/careers.test.ts can load this file directly.

export interface Field {
  field: string; label: string; type: 'text' | 'email' | 'tel' | 'url' | 'textarea' | 'select' | 'radio' | 'file'; required: boolean; max: number | null;
  help: string | null; placeholder: string | null; autocomplete: string | null; accept: string | null; formats: string | null; hosts: string[] | null; options: { key: string; label: string }[] | null;
}
export interface Privacy {
  version: string; controller_name: string; controller_note: string; contact_label: string; contact_value: string; form_intro: string; form_processing_summary: string;
  required_consent_text: string; marketing_consent_text: string; marketing_helper: string; operational_communications: string[]; collected_information: string[]; purposes: string[]; authorized_access: string[]; rights: string[];
}
export interface FormInfo { fields: Field[]; privacy: Privacy }
export type Values = Record<string, string>;
export type Files = Record<string, { name: string; size: number } | undefined>;
export type Errors = Record<string, string>;

export const MAX_FILE = 10 * 1024 * 1024;

/** How the questions are grouped on the page. A question added in the hiring app that isn't named here still shows, at the end. */
const GROUPS: [string, string[]][] = [
  ['About you', ['full_name', 'email', 'mobile_number']],
  ['Your role and experience', ['desired_position', 'work_experience', 'area_of_expertise', 'software_tools']],
  ['The work you want', ['job_preferences', 'weekly_availability', 'expected_hourly_rate', 'current_employment']],
  ['Files and video', ['resume', 'internet_speed', 'portfolio', 'intro_video_url']],
  ['One last question', ['happiest_memory']],
];
export function groups(fields: Field[]): { title: string; fields: Field[] }[] {
  const by = new Map(fields.map((f) => [f.field, f]));
  const out = GROUPS.map(([title, names]) => ({ title, fields: names.map((n) => by.get(n)).filter((f): f is Field => !!f) }));
  const named = new Set(GROUPS.flatMap(([, n]) => n)), rest = fields.filter((f) => !named.has(f.field));
  if (rest.length) out.push({ title: 'More about you', fields: rest });
  return out.filter((g) => g.fields.length);
}

/** People often paste a link without https://. */
export const fullLink = (v: string) => { const t = v.trim().replace(/^http:\/\//i, 'https://'); return t && !/^[a-z][a-z0-9+.-]*:/i.test(t) ? `https://${t}` : t; };

export function checkField(f: Field, value = '', file?: { name: string; size: number }): string {
  if (f.type === 'file') {
    if (!file) return f.required ? 'Choose a file.' : '';
    if (file.size > MAX_FILE) return `This file is ${(file.size / 1024 / 1024).toFixed(1)} MB. Choose one that is 10 MB or smaller.`;
    const ok = (f.accept ?? '').split(',').filter(Boolean);
    return ok.length && !ok.some((x) => file.name.toLowerCase().endsWith(x.trim().toLowerCase())) ? `Choose a ${f.formats} file.` : '';
  }
  const v = value.trim();
  if (!v) return !f.required ? '' : f.type === 'select' || f.type === 'radio' ? 'Choose an option.' : 'Answer this question.';
  if (f.max && v.length > f.max) return `Shorten this to ${f.max.toLocaleString('en-US')} characters.`;
  if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter an email address like name@example.com.';
  if (f.type === 'url') {
    let host = '';
    try { const u = new URL(fullLink(v)); if (u.protocol === 'https:') host = u.hostname.toLowerCase(); } catch { /* not a link */ }
    if (!host || (f.hosts && !f.hosts.includes(host))) return f.hosts ? 'Paste a Google Drive link that starts with https://drive.google.com/.' : 'Paste a full link that starts with https://.';
  }
  return '';
}

export function check(fields: Field[], values: Values, files: Files, consent: boolean): Errors {
  const e: Errors = {};
  for (const f of fields) { const m = checkField(f, values[f.field], files[f.field]); if (m) e[f.field] = m; }
  if (!consent) e.privacy_consent = 'Tick this box to apply.';
  return e;
}
