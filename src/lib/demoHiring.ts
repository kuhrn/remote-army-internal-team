// Demo mode for the Applications tab: made-up applicants, kept in memory until the page reloads. No email is sent.
import type { Profile } from './types';
import type { ActivityList, Answer, ApplicantDetail, ApplicantRow, Choice, Done, EmailSettings, HiringRequest, HiringUser, Stage, StageSettings } from './hiring';
import { emailLinks, fillSample } from './hiring';

const POSITIONS: Choice[] = [['general_va', 'General VA'], ['lead_generation', 'Lead Generation'], ['graphic_design', 'Graphic Design'], ['social_media', 'Social Media']].map(([key, label]) => ({ key, label }));
const HOURS: Choice[] = [{ key: '20_hours', label: '20 hrs per week (Part-Time)' }, { key: '40_hours', label: '40 hrs per week (Full Time)' }];
const TONES = [['amber', 'Amber', '#77510e'], ['red', 'Rose', '#913c3c'], ['blue', 'Blue', '#285c85'], ['green', 'Green', '#17613e'], ['purple', 'Purple', '#645087'], ['olive', 'Olive', '#4b5524'], ['gray', 'Gray', '#4e5851']].map(([key, label, color]) => ({ key, label, color }));
const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
const ok = (message: string, attention = false): Done => ({ ok: true, message, attention });

const filler = (a: ApplicantRow, s: Stage) => (t: string | null) => fillSample(t ?? '', s.label).replaceAll('Alex Santos', a.name).replaceAll('RA-2026-00001', a.reference);
const design = (s: StageSettings, fill: (t: string | null) => string) => ({ heading: fill(s.email_heading), footer: fill(s.email_footer), color: TONES.find((t) => t.key === s.tone)?.color ?? '', links: emailLinks(s.message_template).map(fill) });

interface Db { applicants: (ApplicantDetail & { positionKey: string; hoursKey: string })[]; stages: StageSettings[]; email: EmailSettings; users: HiringUser[]; log: ActivityList['rows']; previews: Map<string, { ref: string; status: string }>; n: number }
let db: Db | null = null;

function seed(): Db {
  const stages: StageSettings[] = ([['reviewing', 'Under Review', 'amber'], ['interview_scheduled', 'Interview Scheduled', 'blue'], ['offer_sent', 'Offer Sent', 'purple'], ['hired', 'Hired', 'green'], ['onboarded', 'Onboarded', 'olive'], ['declined', 'Declined', 'red']] as const).map(([key, label, tone], i) => ({
    id: i + 1, key, label, tone, enabled: true, is_default: i === 0, sort_order: (i + 1) * 10, email_heading: 'Remote Army PH', email_footer: '', count: 0, version: '1',
    subject_template: '{{company}} — {{status}} ({{reference}})', message_template: 'Hello {{applicant_name}},\n\nYour application status is now {{status}}.\n\nApplication reference: {{reference}}\n\nRemote Army PH Hiring Team',
  }));
  const applicants = Array.from({ length: 14 }, (_, i) => {
    const p = POSITIONS[i % 4], h = HOURS[i % 2], s = stages[[0, 0, 0, 1, 2, 3, 5][i % 7]], name = `Sample Applicant ${String.fromCharCode(65 + i)}`, at = ago(i + 0.2);
    const a = (field: string, label: string, type: Answer['type'], value: string | null, extra: Partial<Answer> = {}): Answer => ({ field, label, type, value, text: value, file: null, options: null, required: false, max: 5000, accept: null, help: null, ...extra });
    return {
      reference: `RA-2026-${String(14 - i).padStart(5, '0')}`, name, email: `applicant${i + 1}@example.com`, mobile: '+63 900 000 0000', position: p.label, hours: h.label, rate: '$5 / hour', status: s as Stage, applied_at: at, positionKey: p.key, hoursKey: h.key,
      answers: [a('full_name', 'Full Name', 'text', name, { required: true }), a('email', 'Email', 'email', `applicant${i + 1}@example.com`, { required: true }), a('mobile_number', 'WhatsApp Number', 'tel', '+63 900 000 0000', { required: true }),
        a('desired_position', 'What is your ideal job role from this list below?', 'select', p.key, { text: p.label, options: POSITIONS }), a('work_experience', 'What is your general work experience?', 'textarea', 'Two years supporting a small e-commerce team. (made-up answer)'),
        a('area_of_expertise', 'What are your top 1-3 fields of expertise?', 'textarea', 'Research, inbox care', { required: true }), a('weekly_availability', 'How many hours are you available to work per week?', 'radio', h.key, { text: h.label, options: HOURS }),
        a('expected_hourly_rate', 'What hourly rate are you expecting?', 'text', '$5 / hour'), a('resume', 'Please Upload your Resume', 'file', null, { file: { name: 'sample-resume.pdf', size: 48_000 }, accept: '.pdf' }), a('intro_video_url', '2-Minute Video (Google Drive link)', 'url', null)],
      referral: null, changes: [], notes: [], statuses: [], mail_ready: false, consent: { privacy: true, privacy_at: at, version: 'demo', marketing: i % 3 === 0, marketing_at: i % 3 === 0 ? at : null }, can: { update: true, delete: true },
    };
  });
  return { applicants, stages, users: [], log: [], previews: new Map(), n: 1, email: { host: '', port: 587, encryption: 'tls', username: '', from_address: '', from_name: 'Remote Army PH Hiring Team', reply_to: '', enabled: false, has_password: false } };
}

const row = (a: Db['applicants'][number]): ApplicantRow => ({ reference: a.reference, name: a.name, email: a.email, mobile: a.mobile, position: a.position, hours: a.hours, rate: a.rate, status: a.status, applied_at: a.applied_at });
const pageOf = <T,>(rows: T[], page: unknown, size = 20) => { const pages = Math.max(1, Math.ceil(rows.length / size)), p = Math.min(pages, Math.max(1, Number(page) || 1)); return { rows: rows.slice((p - 1) * size, p * size), total: rows.length, page: p, pages }; };

export const demoCsv = () => ['reference_number,full_name,email,status', ...(db ??= seed()).applicants.map((a) => [a.reference, a.name, a.email, a.status.label].join(','))].join('\n');

export function demoHiring(r: HiringRequest | FormData, me: Profile): unknown {
  const d = (db ??= seed());
  if (!d.users.some((u) => u.email === me.email)) d.users.push({ id: d.n++, name: me.full_name, email: me.email, role: 'developer', role_label: 'Developer', status: 'active', last_login_at: null, created_at: ago(0), me: true, can: { edit: true, delete: false } });
  const log = (event: string, target: string, description: string) => d.log.unshift({ id: d.n++, at: new Date().toISOString(), actor: me.full_name, event, target, description, details: [] });
  const stage = (key: string) => d.stages.find((s) => s.key === key)!;
  const badge = (s: StageSettings): Stage => ({ key: s.key, label: s.label, tone: s.tone });

  if (r instanceof FormData) {
    const a = d.applicants.find((x) => x.reference === String(r.get('_path')).split('/')[1]); if (!a) throw new Error('That application is gone.');
    for (const x of a.answers) { const v = r.get(x.field); if (v instanceof File) x.file = { name: v.name, size: v.size }; else if (v !== null) { x.value = v || null; x.text = x.options?.find((o) => o.key === v)?.label ?? (v || null); } }
    const get = (f: string) => a.answers.find((x) => x.field === f)?.text ?? '';
    Object.assign(a, { name: get('full_name'), email: get('email'), mobile: get('mobile_number'), position: get('desired_position') || null, hours: get('weekly_availability') || null, rate: get('expected_hourly_rate') || null });
    log('Applicant updated', a.name, 'Updated applicant information.'); return ok('Applicant information updated.');
  }

  const [what, id, sub] = r.path.split('/'), m = r.method ?? 'GET', q = r.query ?? {}, body = (r.data ?? {}) as Record<string, any>;
  const count = (key: string) => d.applicants.filter((a) => a.status.key === key).length;

  if (what === 'dashboard') {
    const start = d.stages.find((s) => s.is_default)!;
    return {
      metrics: [{ key: 'total', label: 'Total Applications', value: d.applicants.length, tone: 'olive' }, ...d.stages.filter((s) => s.enabled).map((s) => ({ key: s.key, label: s.label, value: count(s.key), tone: s.tone }))],
      queue: { count: count(start.key), label: start.label, status: start.key }, next: d.applicants.filter((a) => a.status.key === start.key).map(row).at(-1) ?? null, recent: d.applicants.slice(0, 5).map(row), apply_url: '',
      positions: POSITIONS.map((p) => { const x = d.applicants.filter((a) => a.positionKey === p.key); return { ...p, total: x.length, new: x.filter((a) => a.status.key === start.key).length }; }),
      hours: HOURS.map((h) => ({ ...h, count: d.applicants.filter((a) => a.hoursKey === h.key).length })),
    };
  }
  if (what === 'applicants' && !id) {
    const words = String(q.search ?? '').toLowerCase();
    let rows = d.applicants.filter((a) => (!q.status || a.status.key === q.status) && (!q.position || a.positionKey === q.position) && (!q.hours || a.hoursKey === q.hours) && (!words || `${a.name} ${a.email} ${a.reference} ${a.position}`.toLowerCase().includes(words)));
    if (q.sort === 'oldest') rows = [...rows].reverse();
    return { ...pageOf(rows.map(row), q.page), statuses: d.stages.map(badge), positions: POSITIONS, hours: HOURS, can: { export: true, delete: true } };
  }
  if (what === 'applicants') {
    const a = d.applicants.find((x) => x.reference === id); if (!a) throw new Error('That application is gone.');
    if (m === 'DELETE') { d.applicants = d.applicants.filter((x) => x !== a); log('Applicant deleted', a.name, 'Permanently deleted an applicant.'); return ok('Application permanently deleted.'); }
    if (sub === 'notes') { a.notes.unshift({ id: d.n++, note: String(body.note), author: me.full_name, created_at: new Date().toISOString() }); log('Applicant note added', a.name, 'Added an internal applicant note.'); return ok('Internal note added.'); }
    if (sub === 'emails') return ok('Demo mode never sends email. The message stays pending.', true);
    if (sub === 'status' && m === 'GET') {
      const s = stage(String(q.status)), key = String(d.n++); d.previews.set(key, { ref: a.reference, status: s.key });
      const fill = filler(a, s);
      return { confirmation: key, to: a.email, subject: fill(s.subject_template), message: fill(s.message_template), ...design(s, fill), status: badge(s), mail_ready: false };
    }
    if (sub === 'status') {
      const p = d.previews.get(String(body.confirmation)); if (!p || p.ref !== a.reference) throw new Error('This confirmation has expired. Review the message again.');
      d.previews.delete(String(body.confirmation)); const st = stage(p.status), s = badge(st);
      a.status = s; a.changes.unshift({ ...design(st, filler(a, st)), id: d.n++, status: s, delivery: 'pending', recipient: a.email, subject: `Remote Army PH — ${s.label} (${a.reference})`, message: String(body.message), actor: me.full_name, created_at: new Date().toISOString(), sent_at: null, attempts: 0, can_retry: true });
      log('Applicant status changed', a.name, `Status: ${s.label}`); return ok('Status saved. Demo mode never sends email, so the message stays pending.', true);
    }
    return { ...a, statuses: d.stages.filter((s) => s.enabled).map(badge) };
  }
  if (what === 'stages') {
    if (m === 'GET') return { stages: [...d.stages].sort((a, b) => a.sort_order - b.sort_order).map((s) => ({ ...s, count: count(s.key) })), tones: TONES, tokens: ['applicant_name', 'reference', 'status', 'position', 'company'], mail_ready: false, can: { manage: true } };
    if (sub === 'test') return { ok: false, message: 'Demo mode never sends email.' };
    if (body.is_default && !body.enabled) throw new Error('The starting status must be enabled.');
    const cur = id ? d.stages.find((s) => s.id === Number(id)) : undefined;
    if (cur?.is_default && (!body.is_default || !body.enabled)) throw new Error('Choose another starting status first.');
    if (body.is_default) d.stages.forEach((s) => { s.is_default = false; });
    const { version: _, ...data } = body;
    if (cur) { Object.assign(cur, data); d.applicants.forEach((a) => { if (a.status.key === cur.key) a.status = badge(cur); }); }
    else d.stages.push({ ...(data as StageSettings), id: d.n++, key: `stage_${d.n}`, count: 0, version: '1' });
    log('Status settings updated', String(body.label), cur ? 'Updated application status settings.' : 'Created an application status.'); return ok('Status settings saved.');
  }
  if (what === 'email') {
    if (m === 'GET') return d.email;
    if (id === 'test') return { ok: false, message: 'Demo mode never sends email.' };
    const { password, ...data } = body; d.email = { ...(data as EmailSettings), has_password: d.email.has_password || !!password }; return ok('Email settings saved in this demo only.');
  }
  if (what === 'users') {
    const roles = [{ key: 'developer', label: 'Developer' }, { key: 'super_admin', label: 'Super Admin' }, { key: 'manager', label: 'Manager' }], label = (k: string) => roles.find((x) => x.key === k)?.label ?? k;
    if (m === 'GET') {
      const rows = d.users.filter((u) => (!q.role || u.role === q.role) && (!q.status || u.status === q.status) && (!q.search || `${u.name} ${u.email}`.toLowerCase().includes(String(q.search).toLowerCase())));
      return { ...pageOf(rows, q.page), roles, assignable_roles: roles, statuses: [{ key: 'active', label: 'Active' }, { key: 'inactive', label: 'Inactive' }, { key: 'disabled', label: 'Disabled' }] };
    }
    const u = d.users.find((x) => x.id === Number(id));
    if (m === 'DELETE') { d.users = d.users.filter((x) => x !== u); log('User deleted', u?.name ?? '', 'Permanently deleted an account.'); return ok('User account permanently deleted.'); }
    if (u) Object.assign(u, { name: body.name, email: body.email, role: body.role, status: body.status, role_label: label(body.role) });
    else {
      if (body.temporary_password !== body.temporary_password_confirmation) throw new Error('The passwords don’t match.');
      d.users.push({ id: d.n++, name: body.name, email: body.email, role: body.role, role_label: label(body.role), status: body.status, last_login_at: null, created_at: ago(0), me: false, can: { edit: true, delete: true } });
    }
    log(u ? 'User updated' : 'User created', body.name, u ? 'Updated a user account.' : 'Created an account.'); return ok(u ? 'User account updated.' : 'User account created.');
  }
  if (what === 'activity') return { ...pageOf(d.log.filter((l) => !q.event || l.event === q.event), q.page, 30), users: d.users.map((u) => ({ key: String(u.id), label: u.name })), events: [...new Set(d.log.map((l) => l.event))].map((e) => ({ key: e, label: e })) };
  throw new Error('Unknown page.');
}
