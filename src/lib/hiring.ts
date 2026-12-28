// Applications tab: the shapes the hiring app sends (apps/hiring, WorkspaceController). It decides who may do what.
import type { HiringRequest } from '../../supabase/functions/hiring/request';
export type { HiringRequest };

export interface Stage { key: string; label: string; tone: string }
export interface Choice { key: string; label: string }
export interface Paged<T> { rows: T[]; total: number; page: number; pages: number }
export interface ApplicantRow {
  reference: string; name: string; email: string; mobile: string; position: string | null; hours: string | null; rate: string | null; status: Stage; applied_at: string | null;
}
export interface HiringDashboard {
  metrics: { key: string; label: string; value: number }[]; queue: { count: number; label: string; status: string }; next: ApplicantRow | null;
  positions: { key: string; label: string; total: number; new: number }[]; hours: { key: string; label: string; count: number }[]; recent: ApplicantRow[]; apply_url: string;
}
export type ApplicantList = Paged<ApplicantRow> & { statuses: Stage[]; positions: Choice[]; hours: Choice[]; can: { export: boolean; delete: boolean } };
export interface Answer {
  field: string; label: string; type: 'text' | 'email' | 'tel' | 'url' | 'textarea' | 'select' | 'radio' | 'file'; value: string | null; text: string | null;
  file: { name: string; size: number } | null; options: Choice[] | null; required: boolean; max: number | null; accept: string | null; help: string | null;
}
/** The email around its message, as the hiring app sends it (resources/views/partials/status-email.blade.php). links: the ones that become clickable. */
export interface EmailDesign { heading: string; footer: string; color: string; links: string[] }
export interface StatusEmail extends EmailDesign {
  id: number; status: Stage; delivery: 'pending' | 'sending' | 'sent' | 'failed'; recipient: string; subject: string; message: string; actor: string;
  created_at: string; sent_at: string | null; attempts: number; can_retry: boolean;
}
export interface ApplicantDetail extends ApplicantRow {
  answers: Answer[]; referral: string | null; changes: StatusEmail[]; notes: { id: number; note: string; author: string; created_at: string }[]; statuses: Stage[]; mail_ready: boolean;
  consent: { privacy: boolean; privacy_at: string | null; version: string | null; marketing: boolean; marketing_at: string | null }; can: { update: boolean; delete: boolean };
}
export interface StatusPreview extends EmailDesign { confirmation: string; to: string; subject: string; message: string; status: Stage; mail_ready: boolean }
export interface StageSettings extends Stage {
  id: number; enabled: boolean; is_default: boolean; sort_order: number; email_heading: string; email_footer: string | null; subject_template: string; message_template: string; count: number; version: string;
}
export interface StageList { stages: StageSettings[]; tones: (Choice & { color: string })[]; tokens: string[]; mail_ready: boolean; can: { manage: boolean } }
export interface EmailSettings {
  host: string; port: number; encryption: 'tls' | 'ssl' | 'none'; username: string; from_address: string; from_name: string; reply_to: string; enabled: boolean; has_password: boolean;
}
export interface HiringUser {
  id: number; name: string; email: string; role: string; role_label: string; status: string; last_login_at: string | null; created_at: string | null; me: boolean; can: { edit: boolean; delete: boolean };
}
export type UserList = Paged<HiringUser> & { roles: Choice[]; assignable_roles: Choice[]; statuses: Choice[] };
export type ActivityList = Paged<{ id: number; at: string; actor: string; event: string; target: string; description: string; details: string[] }> & { users: Choice[]; events: Choice[] };
/** What every action answers. ok false or attention true = done, but read the message. */
export interface Done { ok: boolean; message: string; attention?: boolean }

/** Fills {{placeholders}} with sample details, the way the hiring app does when it sends. */
export const fillSample = (text: string, status: string) => {
  const sample: Record<string, string> = { applicant_name: 'Alex Santos', reference: 'RA-2026-00001', status: status || 'Status name', position: 'General VA', company: 'Remote Army PH' };
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (all, k: string) => sample[k] ?? all);
};

const LINKS = /\[([^\]\r\n]+)\]\((https?:\/\/[^\s<>()"']+)\)/gu;
const valid = (url: string) => { try { return !!new URL(url); } catch { return false; } };
/** The links written in a template. */
export const emailLinks = (template: string): string[] => template.match(LINKS) ?? [];
/** Splits a message into text and [Title](https://…) links, by the hiring app's rule (ApplicantEmailContent). Only links in `allowed` count; without it, all do. */
export const emailParts = (text: string, allowed?: string[]) => {
  const parts: { text: string; url?: string }[] = []; let at = 0;
  for (const m of text.matchAll(LINKS)) {
    if ((allowed && !allowed.includes(m[0])) || !valid(m[2])) continue;
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: m[1], url: m[2] }); at = m.index + m[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
};
