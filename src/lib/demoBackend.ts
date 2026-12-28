// Demo mode: runs entirely in the browser with sample data (saved in localStorage).
// It mimics the database rules (who can see what, server-set timestamps) so the
// dashboard can be tried before Supabase is set up. Nothing here is sent anywhere.
import type { Birthday, ClientSheet, EnrolleeSheet, EnrolleeStatusResult, AcademyMember, Activity, Backend, CalendarConnection, CalendarEvent, Department, InboxActivity, InboxInput, Metric, RoleName, MetricActual, Profile, Report, SocialAccount, SocialData, SocialDaily, SocialPlatform, SocialPost, SocialPostMetric, Store, Target, Task, TaskStatus, TaskTemplate } from './types';
import { addDays, dayOfWeek, manilaDay, today, weekStart } from './time';
import { alreadyMember, cleanEnrollee, duplicateRow, enrolleeToMember } from '../../supabase/functions/academy/sheets';
import { validatePatch, type LessonRecord } from './lessonPlan';
import { demoCsv, demoHiring } from './demoHiring';
import { CAMPAIGNS_KEY, demoCampaigns } from './demoCampaigns';
import { sampleLeads } from './demoLeads';
import { ANY_LEAD, LEADS_PER_PAGE, LEAD_CHANGED, LEAD_STATUSES, cleanLead, compareLeads, contactMissing, leadKey, matchesLead, type Lead, type LeadEvent, type LeadFields, type LeadQuery } from './leads';
import type { HiringRequest } from './hiring';
import { validate as validateBirthday, type BirthdayInput } from '../../supabase/functions/hr/birthdays';
import { cleanCell, cleanClient, cleanFieldName, rowLabel } from '../../supabase/functions/hr/clientFields';

const KEY = 'ra-dashboard-demo-v11';
const USER_KEY = 'ra-dashboard-demo-user';
const ACADEMY_KEY = 'ra-dashboard-demo-academy-v1';
const ENROLLEES_KEY = 'ra-dashboard-demo-enrollees-v1';
const LEADS_KEY = 'ra-dashboard-demo-leads-v1';
const LESSONS_KEY = 'ra-dashboard-demo-lesson-plan-v1';
const BIRTHDAYS_KEY = 'ra-dashboard-demo-birthdays-v2';
const CLIENTS_KEY = 'ra-dashboard-demo-clients-v2';
const EMPLOYEES_KEY = 'ra-dashboard-demo-employees-v1';
const DIRECTORY_KEYS = { clients: CLIENTS_KEY, employees: EMPLOYEES_KEY } as const;
/** The "Next Topic" options from the Notion database. */
export const ACADEMY_TOPICS = ['Introduction', 'Introduction Video', 'Portal Access', 'Check on Basics', 'Introduction on AI', 'Systems and Tools', 'Email Management',
  'Calendar management', 'Data Entry', 'Social Media Management', 'Lead Generation', 'Process Documentation', 'Resume Creation', 'Portfolio', 'Portfolio Creation',
  'Interview Questions', 'Client Role Play', 'Where to Find Clients', 'Onboarding'];

/** Made-up enrollees for demo mode, with the sheet's real column headings (B–M). */
function sampleEnrollees(): EnrolleeSheet {
  const headers = ['Status', 'Start Date', 'Last Coaching Session', 'Email Address', 'Full Name (Last Name, First Name, M.I.)', 'Contact Number', 'Educational Attainment',
    'Can you share your previous work experience, including any freelance, part-time, or volunteer roles?', 'Why do you want to become a Virtual Assistant?',
    'What is one challenge you faced recently, and how did you overcome it?', 'How did you hear about Remote Army VA Academy?', 'I certify that the information provided is true and complete.'];
  const people = [['Santos', 'Ana', 'M'], ['Reyes', 'Ben', 'C'], ['Cruz', 'Carla', 'D'], ['Bautista', 'Dino', 'R'], ['Garcia', 'Ella', 'S'], ['Mendoza', 'Franco', 'T'], ['Torres', 'Gia', 'L'],
    ['Flores', 'Hans', 'P'], ['Navarro', 'Iris', 'A'], ['Ramos', 'Jomar', 'B'], ['Aquino', 'Kaye', 'E'], ['Castillo', 'Leo', 'F'], ['Villanueva', 'Mika', 'G'], ['Dela Cruz', 'Nico', 'H'],
    ['Lim', 'Olive', 'J'], ['Tan', 'Paolo', 'K'], ['Gonzales', 'Rina', 'M'], ['Soriano', 'Sam', 'N']];
  const status = ['APPROVED', 'APPROVED', 'DECLINED', 'APPROVED', 'DUPLICATE', 'APPROVED', 'APPROVED', 'DECLINED', 'APPROVED'];
  const edu = ['College Graduate', 'Senior High School Graduate', 'College 2nd year undergraduate', 'Vocational course graduate'];
  const exp = ['Two years as a customer service agent in a BPO, handling email and chat support.', 'Part-time online tutor and freelance data entry for a small online shop.',
    'Volunteer social media helper for our church and barangay events.', 'Office admin for a construction supply store: invoices, scheduling and phone calls.'];
  const why = ['I want to work from home so I can be with my family while growing my skills.', 'I enjoy organising things and want a long-term career helping business owners.',
    'Being a VA lets me keep studying while earning for my tuition.', 'I want to learn new tools and work with clients from other countries.'];
  const challenge = ['Our internet kept failing during work, so I set up a mobile backup and planned tasks offline.', 'I had to balance school and work, so I made a strict weekly schedule.',
    'A difficult customer escalated a complaint; I stayed calm, listened and solved it with my team lead.'];
  const heard = ['TikTok', 'Facebook', 'A friend', 'LinkedIn', 'Instagram'];
  const rows = people.map(([l, f, mi], i) => {
    const s = status[i % status.length];
    const start = s === 'APPROVED' && i % 3 === 0 ? (i % 2 ? 'No Show' : `November ${3 + i}, 2026`) : '';
    const last = start && start !== 'No Show' ? `December ${1 + (i % 15)}, 2026` : start === 'No Show' ? `November ${10 + i}, 2026` : '';
    return [s, start, last, `${f.toLowerCase()}.${l.toLowerCase().replace(/\s+/g, '')}@example.com`, `${l}, ${f}, ${mi}.`, `0917${String(5550000 + i * 137).slice(-7)}`,
      edu[i % edu.length], exp[i % exp.length], why[(i + 1) % why.length], challenge[i % challenge.length], heard[i % heard.length], 'Yes, I confirm.'];
  });
  return { headers, rows, row_numbers: rows.map((_, i) => i + 2), fetched_at: new Date().toISOString() };
}

/** Made-up birthdays for demo mode (the real ones stay in Notion). Some have only a month and day, saved with this year, like the real list. */
function sampleBirthdays(): Birthday[] {
  const y = new Date().getFullYear();
  const people: [string, string][] = [['Ana Santos', '1994-01-14'], ['Ben Reyes', '1988-02-29'], ['Carla Cruz', `${y}-03-08`], ['Dino Bautista', '1991-04-22'], ['Ella Garcia', '1999-05-30'],
    ['Franco Mendoza', '1985-06-11'], ['Gia Torres', `${y}-07-19`], ['Hans Flores', '1996-08-03'], ['Iris Navarro', '1990-09-27'], ['Jomar Ramos', '1993-10-15'],
    ['Kaye Aquino', '1997-11-09'], ['Leo Castillo', '1989-12-21'], ['Mika Villanueva', `${y}-12-28`], ['Nico Dela Cruz', '2000-01-05']];
  const notes: Record<number, string> = { 0: 'Gift card sent last year. Wishes: a new headset.', 3: 'Wishes for a day off on her birthday.', 7: 'Cake delivered to his home last year.' };
  return people.map(([name, date], i) => ({ id: `bday-${i + 1}`, name, date, notes: notes[i] ?? null, url: null, created_at: `${y}-01-01T00:00:00Z` }));
}

/**
 * Made-up clients for demo mode (the real list stays in the Google Sheet). The columns match the client sheet's (one row
 * per VA placement), minus the rate and payment columns the server leaves out.
 */
function sampleClients(): ClientSheet {
  const headers = ['Company Name', 'Contact Person', 'Email', 'Whatsapp', 'Assigned VA', 'Position', 'Start Date', 'End Date', 'VA Contract', 'Client Contract'];
  const rows = [
    ['Bayside Dental Studio', 'Lena Park', 'lena@baysidedental.example', '+1 555 0101', 'Ana Santos', 'Executive Assistant', '03/03/2025', '', 'Signed', 'Signed'],
    ['Bayside Dental Studio', 'Lena Park', 'lena@baysidedental.example', '+1 555 0101', 'Gia Torres', 'Appointment Setter', '08/11/2025', '', 'Signed', 'Signed'],
    ['Northpeak Realty', 'Marcus Hale', 'marcus@northpeak.example', 'N/A', 'Ben Reyes', 'Lead Generation', '06/16/2025', '', 'Signed', 'Signed'],
    ['Copper Kettle Bakery', 'Rosa Jimenez', 'hello@copperkettle.example', '+1 555 0178', 'Carla Cruz', 'Social Media Manager', '09/01/2025', '', 'Signed', 'Pending'],
    ['Ironline Logistics', 'Tom Becker', 'tom@ironline.example', '+1 555 0192', 'Dino Bautista', 'Admin Assistant', '01/08/2026', '', 'Pending', 'Pending'],
    ['Bright Path Tutoring', 'Amira Cole', 'amira@brightpath.example', 'N/A', 'Ella Garcia', 'Copywriter', '02/02/2025', '10/31/2025', 'Signed', 'Signed'],
    ['Summit Fitness Co.', 'Jada Brooks', 'jada@summitfit.example', '+1 555 0137', 'Franco Mendoza', 'Marketing/GA', '05/05/2025', '12/15/2025', 'Signed', 'Signed'],
  ];
  return { headers, rows, row_numbers: rows.map((_, i) => i + 2), fetched_at: new Date().toISOString() };
}

/**
 * Made-up employees for demo mode (the real list stays in the Google Sheet). The columns match the employee sheet's,
 * minus the payroll and government-ID columns the server leaves out.
 */
function sampleEmployees(): ClientSheet {
  const headers = ['Active/Inactive', 'Employee Number', 'Hire Date', 'HMO', 'HMO ISSUANCE', 'Last Name', 'Given Name', 'Middle Name', 'Date of Birth',
    'Marital Status', 'Number of Dependents', 'Complete Address', 'Contact Number', 'Personal Email Address', 'Emergency Contact Person Name', 'Emergency Contact Person Number'];
  const people: [string, string, string, string][] = [
    ['Santos', 'Ana', 'Reyes', 'Single'], ['Reyes', 'Ben', 'Cruz', 'Married'], ['Cruz', 'Carla', 'Lim', 'Single'], ['Bautista', 'Dino', 'Ramos', 'Single'],
    ['Garcia', 'Ella', 'Torres', 'Married'], ['Mendoza', 'Franco', 'Aquino', 'Single'], ['Torres', 'Gia', 'Flores', 'Single'], ['Navarro', 'Hans', 'Castillo', 'Married'],
  ];
  const towns = ['Quezon City', 'Pasig City', 'Cebu City', 'Davao City', 'Makati City', 'Iloilo City', 'Baguio City', 'Taguig City'];
  const rows = people.map(([last, given, middle, marital], i) => [
    i === 2 || i === 6 ? 'Inactive' : 'Active', `RA${String(101 + i).padStart(3, '0')}`, `${(i % 12) + 1}/${(i * 3) % 27 + 1}/202${3 + (i % 3)}`,
    i % 3 === 0 ? 'NO' : 'YES', i % 3 === 0 ? '' : `${((i + 4) % 12) + 1}/1/202${4 + (i % 2)}`, last, given, middle, `${((i * 5) % 12) + 1}/${(i * 7) % 27 + 1}/${1985 + i * 2}`,
    marital, String(marital === 'Married' ? (i % 3) + 1 : 0), `${10 + i * 7} Sample Street, ${towns[i]}`, `0917 555 ${String(1200 + i * 41).slice(-4)}`,
    `${given.toLowerCase()}.${last.toLowerCase()}@example.com`, `${['Rosa', 'Mario', 'Lito', 'Nena'][i % 4]} ${last}`, `0918 555 ${String(3400 + i * 53).slice(-4)}`,
  ]);
  return { headers, rows, row_numbers: rows.map((_, i) => i + 2), fetched_at: new Date().toISOString() };
}

/** Made-up Academy members for demo mode (the real ones stay in Notion). */
function sampleAcademy(t0: string): AcademyMember[] {
  const first = ['Ana', 'Ben', 'Carla', 'Dino', 'Ella', 'Franco', 'Gia', 'Hans', 'Iris', 'Jomar', 'Kaye', 'Leo', 'Mika', 'Nico', 'Olive', 'Paolo', 'Quinn', 'Rina', 'Sam', 'Tess', 'Uly', 'Vina', 'Wes', 'Yna'];
  const last = ['Santos', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Torres', 'Flores', 'Navarro', 'Ramos', 'Aquino', 'Castillo'];
  const notes = ['Needs help with Canva', 'Strong English, shy on calls', 'Has 2 years admin experience', 'Waiting on laptop upgrade', 'Wants to focus on social media', null, null, 'Ready for client interviews', null, 'Missed last session'];
  return first.map((f, i) => {
    const name = `${f} ${last[(i * 5) % last.length]}`;
    const coached = i % 5 === 3 ? null : addDays(t0, -((i * 7) % 45));
    return { id: `demo-academy-${i}`, name, email: i % 9 === 8 ? null : `${f.toLowerCase()}.${last[(i * 5) % last.length].toLowerCase()}@example.com`,
      phone: i % 9 === 8 ? null : `+63 9${String(10 + i).padStart(2, '0')} 555 ${String(1000 + i * 37).slice(-4)}`,
      last_coaching: coached, next_topic: ACADEMY_TOPICS[(i * 3) % ACADEMY_TOPICS.length], notes: notes[i % notes.length], url: null, created_at: at(addDays(t0, -60 + i * 2), 9) };
  });
}
type Db = Omit<Store, 'me'>;

const uid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
/** ISO timestamp for a Manila day at hh:mm local time. */
const at = (day: string, hh: number, mm = 0) => new Date(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+08:00`).toISOString();

function sampleData(): Db {
  const t0 = today();
  // Role names Kern can rename or add to in People & setup; each grants full or own-department access.
  const roleNames: RoleName[] = [
    { id: uid(), name: 'Admin', access: 'admin', sort_order: 1 },
    { id: uid(), name: 'Department head', access: 'head', sort_order: 2 },
    { id: uid(), name: 'Marketing Head', access: 'head', sort_order: 3 },
    { id: uid(), name: 'Academy Coach', access: 'head', sort_order: 4 },
    { id: uid(), name: 'Lead Generation Specialist', access: 'head', sort_order: 5 },
  ];
  const P = (full_name: string, email: string, roleName: string): Profile => {
    const rn = roleNames.find((x) => x.name === roleName)!;
    return { id: uid(), full_name, email, role: rn.access, active: true, created_at: now(), role_name_id: rn.id };
  };
  const kern = P('Kern Muñoz', 'kern@demo.local', 'Admin');
  const kai = P('Kai Ann Calantog', 'kai@demo.local', 'Marketing Head');
  const carol = P('Carol De Jesus', 'carol@demo.local', 'Academy Coach');
  const mark = P('Mark Garcia', 'mark@demo.local', 'Lead Generation Specialist');
  const people = [kern, kai, carol, mark];
  const D = (name: string, slug: string, sort_order: number): Department => ({ id: uid(), name, slug, sort_order });
  const mkt = D('Marketing', 'marketing', 1), aca = D('Academy', 'academy-coaching', 2);
  const lg = D('Lead Generation', 'lead-generation', 3); // includes email outreach
  const heads = [{ department_id: mkt.id, user_id: kai.id }, { department_id: aca.id, user_id: carol.id }, { department_id: lg.id, user_id: mark.id }];

  const metrics: Metric[] = [];
  const M = (d: Department, name: string, unit: string, period: Metric['period'], aggregation: Metric['aggregation'] = 'sum', higher_is_better = true) => {
    const m: Metric = { id: uid(), department_id: d.id, name, unit, period, aggregation, higher_is_better, active: true, sort_order: metrics.length };
    metrics.push(m); return m;
  };
  const content = M(mkt, 'Content published', 'posts', 'weekly');
  const deadlines = M(mkt, 'Deadlines met on time', '%', 'weekly', 'average');
  const scheduled = M(mkt, 'Posts scheduled for next week', 'posts', 'weekly', 'latest');
  const slack = M(aca, 'Slack response time', 'min', 'daily', 'average', false);
  const sessions = M(aca, 'Confirmed coaching sessions', 'sessions', 'weekly');
  const members = M(aca, 'New VA Academy members', 'members', 'weekly');
  const leads = M(lg, 'New leads added', 'leads', 'weekly');
  const moved = M(lg, 'Leads moved to next stage', 'leads', 'weekly');
  const tracker = M(lg, 'Lead tracker complete', '%', 'weekly', 'latest');
  const sent = M(lg, 'Emails sent', 'emails', 'weekly');
  const reply = M(lg, 'Reply rate', '%', 'weekly', 'average');
  const calls = M(lg, 'Calls booked', 'calls', 'weekly');
  const qualified = M(lg, 'Leads qualified', 'leads', 'weekly');

  const ws = weekStart(t0);
  const targets: Target[] = ([[content, 3], [deadlines, 90], [scheduled, 3], [slack, 30], [sessions, 8], [members, 5], [leads, 15], [moved, 10], [tracker, 100], [sent, 250], [reply, 8], [calls, 3], [qualified, 10]] as [Metric, number][])
    .map(([m, v]) => ({ id: uid(), metric_id: m.id, period_start: addDays(ws, -28), period_end: null, target_value: v, set_by: kern.id, created_at: now() }));

  const actuals: MetricActual[] = [];
  const A = (m: Metric, date: string, value: number, by: Profile) => { if (date <= t0) actuals.push({ id: uid(), metric_id: m.id, date, value, entered_by: by.id, task_id: null, created_at: at(date, 18) }); };
  for (let i = 0; i < 21; i++) {
    const d = addDays(t0, -i); const dow = dayOfWeek(d);
    if (dow === 0 || dow === 6) continue;
    A(reply, d, 6 + ((i * 3) % 5), mark);
    A(slack, d, 18 + ((i * 11) % 25), carol);
    if (dow === 2 || dow === 4) { A(sessions, d, 2, carol); }
    if (dow === 3) { A(calls, d, 1, mark); A(members, d, 2, carol); }
    if (dow === 5) { A(deadlines, d, 85 + (i % 3) * 5, kai); A(tracker, d, 92, mark); A(scheduled, d, 2, kai); A(calls, d, 1, mark); }
  }

  const templates: TaskTemplate[] = [];
  const T = (d: Department, title: string, who: Profile, recurrence: TaskTemplate['recurrence'] = 'weekdays', days_of_week: number[] = [], kpi?: [Metric, number | null, boolean?]) => {
    const t: TaskTemplate = { id: uid(), department_id: d.id, title, notes: null, default_assignee: who.id, recurrence, days_of_week, active: true, sort_order: templates.length, metric_id: kpi?.[0].id ?? null, metric_value: kpi?.[1] ?? null, metric_ask: !!kpi?.[2], linked_template_id: null };
    templates.push(t); return t;
  };
  const pairT = (a: TaskTemplate, b: TaskTemplate) => { a.linked_template_id = b.id; b.linked_template_id = a.id; };
  T(mkt, 'Reply to comments and DMs', kai); T(mkt, 'Publish this week’s content piece', kai, 'specific_days', [2, 4], [content, 1]); T(mkt, 'Schedule next week’s posts', kai, 'specific_days', [5]);
  T(aca, 'Check Slack and answer member questions', carol, 'daily'); T(aca, 'Confirm tomorrow’s coaching sessions', carol); T(aca, 'Update VA Academy Members Notion tab', carol);
  T(lg, 'Add 15 new leads', mark, 'specific_days', [1], [leads, 15]); T(lg, 'Move qualified leads to next stage', mark, 'weekdays', [], [moved, 2]); T(lg, 'Update the lead tracker', mark);
  T(lg, 'Send outreach batch', mark, 'weekdays', [], [sent, 45, true]); T(lg, 'Send follow-ups due today', mark); T(lg, 'Log replies and book calls', mark);
  T(lg, 'Qualify new leads', mark, 'weekdays', [], [qualified, 3]);
  // A hand-off pair: Kai films the weekly reel on Thursday → Kern approves it the same day.
  pairT(T(mkt, 'Film raw footage for this week’s reel', kai, 'specific_days', [4]), T(mkt, 'Approve this week’s reel before posting', kern, 'specific_days', [4]));

  const tasks: Task[] = [];
  const mk = (p: Partial<Task> & Pick<Task, 'department_id' | 'title'>): Task => {
    const t: Task = { id: uid(), notes: null, assigned_to: null, created_by: kern.id, due_date: null, started_at: null, completed_at: null, completed_by: null, status: 'todo', template_id: null, for_date: null, duration_seconds: null, created_at: now(), updated_at: now(), metric_id: null, metric_value: null, metric_ask: false, metric_reported: null, linked_task_id: null, source_label: null, calendar_event_id: null, ...p };
    if (t.status === 'done' && t.metric_ask) t.metric_reported = Math.max(0, (t.metric_value ?? 40) + ((t.title.length * 7 + (t.due_date ?? '').length) % 15) - 7);
    t.duration_seconds = t.started_at && t.completed_at ? Math.round((+new Date(t.completed_at) - +new Date(t.started_at)) / 1000) : null;
    if (t.status === 'done' && t.metric_id) actuals.push({ id: uid(), metric_id: t.metric_id, date: manilaDay(t.completed_at!), value: (t.metric_ask ? t.metric_reported : t.metric_value)!, entered_by: t.completed_by, task_id: t.id, created_at: t.completed_at! });
    tasks.push(t); return t;
  };
  // History: template instances for the past 10 days, mostly done.
  for (let i = 10; i >= 1; i--) {
    const d = addDays(t0, -i);
    for (const tpl of templates) {
      if (!matches(tpl, d)) continue;
      const by = tpl.default_assignee!;
      const skip = (i + tpl.sort_order) % 9 === 0;
      const start = 9 + (tpl.sort_order % 6); const len = 20 + ((i * 13 + tpl.sort_order * 7) % 70);
      mk({ department_id: tpl.department_id, title: tpl.title, assigned_to: by, due_date: d, template_id: tpl.id, for_date: d, created_by: null, created_at: at(d, 5), metric_id: tpl.metric_id, metric_value: tpl.metric_value, metric_ask: tpl.metric_ask,
        ...(skip ? {} : { status: 'done' as TaskStatus, started_at: at(d, start), completed_at: new Date(+new Date(at(d, start)) + len * 60000).toISOString(), completed_by: by }) });
    }
  }
  linkPairs(tasks, templates);
  // One-off tasks.
  mk({ department_id: mkt.id, title: 'Draft December newsletter', assigned_to: kai.id, due_date: addDays(t0, 2) });
  mk({ department_id: mkt.id, title: 'Refresh website testimonials', assigned_to: kai.id, due_date: addDays(t0, -2), status: 'in_progress', started_at: at(addDays(t0, -2), 14) });
  mk({ department_id: aca.id, title: 'Prepare onboarding slides for new cohort', assigned_to: carol.id, due_date: addDays(t0, 4) });
  mk({ department_id: lg.id, title: 'Clean duplicate leads in tracker', assigned_to: mark.id, due_date: addDays(t0, -1) });
  mk({ department_id: lg.id, title: 'Write new cold email variant B', assigned_to: mark.id, due_date: addDays(t0, 1), status: 'in_progress', started_at: at(addDays(t0, -1), 15, 30) });
  mk({ department_id: lg.id, title: 'Warm up new sending domain', assigned_to: mark.id, due_date: addDays(t0, -3), status: 'done', started_at: at(addDays(t0, -4), 10), completed_at: at(addDays(t0, -4), 11, 10), completed_by: mark.id });
  mk({ department_id: aca.id, title: '[Carol] Mock interview batch 3', assigned_to: carol.id, due_date: addDays(t0, 2), source_label: 'Calendar · Academy – Carol' });
  mk({ department_id: lg.id, title: 'Reply to warm lead from Acme (hello@)', assigned_to: mark.id, due_date: t0, source_label: 'hello@ · Staff-MG' });

  // Shared inbox counts by Gmail label (would come from Gmail once connected).
  const inbox: InboxActivity[] = [];
  const I = (date: string, mailbox: 'hello' | 'support', label: string, item_count: number, owner: Profile | null, department_id: string | null) =>
    inbox.push({ id: uid(), date, mailbox, label, item_count, owner_id: owner?.id ?? null, department_id, note: null, entered_by: kern.id, created_at: at(date, 19) });
  for (let i = 1; i <= 10; i++) {
    const d = addDays(t0, -i); if ([0, 6].includes(dayOfWeek(d))) continue;
    I(d, 'hello', 'Staff-MG', 8 + (i * 5) % 7, mark, lg.id);
    I(d, 'support', 'Assigned/Carol', 4 + (i * 3) % 4, carol, aca.id);
    I(d, 'support', 'Assigned/Kai', 2 + (i * 5) % 4, kai, mkt.id);
  }

  const reports: Report[] = [];
  for (let i = 1; i <= 8; i++) {
    const d = addDays(t0, -i); if ([0, 6].includes(dayOfWeek(d))) continue;
    for (const [dept, who, done] of [[mkt, kai, 'Published 1 reel, replied to all comments, touched base on 3 applications.'], [aca, carol, 'Ran 2 coaching sessions, updated the Members tab, answered Slack within 20 min.'], [lg, mark, 'Added 4 leads, moved 2 to discovery call stage. Sent 45 emails, 3 replies, booked 1 call.']] as [Department, Profile, string][]) {
      if ((i + dept.sort_order) % 5 === 0) continue;
      reports.push({ id: uid(), department_id: dept.id, author_id: who.id, type: 'daily', report_date: d, done_today: done, blockers: i % 3 === 0 ? 'Waiting on design assets.' : '', next_steps: 'Continue daily tasks; follow up on open items.', created_at: at(d, 18, 30), updated_at: at(d, 18, 30) });
    }
  }
  const activity: Activity[] = tasks.filter((t) => t.completed_at).sort((a, b) => a.completed_at!.localeCompare(b.completed_at!)).slice(-40)
    .map((t, i) => ({ id: i + 1, user_id: t.completed_by, department_id: t.department_id, action: 'completed', entity: 'task', entity_id: t.id, summary: t.title, created_at: t.completed_at! })).reverse();
  return { profiles: people, departments: [mkt, aca, lg], heads, tasks, templates, metrics, targets, actuals, reports, activity, inbox, roleNames, calendarConnections: [], calendarEvents: [], social: sampleSocial(t0) };
}

/**
 * Sample Social Analytics showing each state: Facebook connected (daily API numbers), Instagram in
 * manual mode (weekly numbers), LinkedIn waiting for approval (CSV uploads), TikTok waiting with no data yet.
 */
function sampleSocial(t0: string): SocialData {
  const A = (platform: SocialPlatform, display_name: string, handle: string | null, sort_order: number, patch: Partial<SocialAccount>): SocialAccount =>
    ({ id: uid(), platform, handle, display_name, external_id: null, mode: 'manual', status: 'not_connected', last_synced_at: null, last_error: null, sort_order, ...patch });
  const fb = A('facebook', 'Facebook', 'Remote Army', 1, { mode: 'api', status: 'connected', last_synced_at: at(t0, 6, 2) });
  const ig = A('instagram', 'Instagram', '@remotearmyph', 2, {});
  const li = A('linkedin', 'LinkedIn', 'Remote Army', 3, { status: 'pending_approval' });
  const tt = A('tiktok', 'TikTok', '@remotearmyph', 4, { status: 'pending_approval' });
  const wave = (i: number, lo: number, hi: number) => Math.round(lo + (hi - lo) * (0.5 + 0.5 * Math.sin(i * 1.7) * Math.cos(i * 0.6)));
  const daily: SocialDaily[] = [];
  const row = (account_id: string, date: string, source: SocialDaily['source'], v: Partial<SocialDaily>): SocialDaily =>
    ({ id: uid(), account_id, date, followers: null, follower_change: null, reach: null, views: null, engagements: null, profile_views: null, link_clicks: null, comments: null, dms_received: null, source, entered_by: null, superseded: false, created_at: at(date, 22), ...v });
  // Facebook: daily API rows for 90 days (up to yesterday).
  let f = 1120;
  for (let i = 90; i >= 1; i--) {
    const d = addDays(t0, -i); const ch = (i % 4 === 0 ? 0 : 1) + (i % 9 === 0 ? 2 : 0) - (i % 13 === 0 ? 1 : 0); f += ch;
    daily.push(row(fb.id, d, 'api', { followers: f, follower_change: ch, reach: wave(i, 180, 460), views: wave(i + 3, 420, 1050), engagements: wave(i + 5, 14, 62), profile_views: wave(i + 1, 6, 28), comments: wave(i + 2, 1, 9) }));
  }
  // Instagram: weekly manual numbers, stored on each Sunday.
  let g = 2210;
  for (let w = 12; w >= 1; w--) {
    const sun = addDays(weekStart(t0), -7 * w + 6); const ch = 9 + (w * 7) % 15; g += ch;
    daily.push(row(ig.id, sun, 'manual', { followers: g, follower_change: ch, reach: wave(w, 2900, 5200), views: wave(w + 2, 7600, 12800), engagements: wave(w + 4, 380, 720), profile_views: wave(w, 140, 260), link_clicks: wave(w + 1, 14, 42), comments: wave(w + 3, 35, 84), dms_received: wave(w + 2, 8, 22) }));
  }
  // LinkedIn: weekly rows from the page's CSV export.
  let l = 760;
  for (let w = 10; w >= 1; w--) {
    const sun = addDays(weekStart(t0), -7 * w + 6); const ch = 3 + (w * 5) % 7; l += ch;
    daily.push(row(li.id, sun, 'csv', { followers: l, follower_change: ch, reach: wave(w, 900, 1700), views: wave(w + 1, 1500, 2900), engagements: wave(w + 2, 45, 120), profile_views: wave(w, 60, 130), link_clicks: wave(w, 8, 25), comments: wave(w, 3, 12) }));
  }
  // Posts: about three a week across Facebook, Instagram and LinkedIn.
  const owners = ['Kai', 'Sierra', 'Alec', 'Kern'];
  const captions = ['Now hiring: remote executive assistants', 'A day in the life of a Remote Army VA', 'Client win: 40 hours saved every week', '3 tasks to hand off to a VA first',
    'Meet the team behind your next hire', 'How we vet every assistant', 'Behind the scenes at VA Academy', 'Tips for your first week with a VA', 'Why Filipino VAs?', 'Q&A: what does a VA cost?'];
  const posts: SocialPost[] = []; const postMetrics: SocialPostMetric[] = [];
  for (let i = 0; i < 26; i++) {
    const daysAgo = 1 + Math.floor(i * 2.3); const acc = [fb, ig, li][i % 3];
    const p: SocialPost = { id: uid(), account_id: acc.id, external_post_id: acc.mode === 'api' ? `fb_${i}` : null, posted_at: at(addDays(t0, -daysAgo), 10 + (i % 7)),
      post_type: acc === ig ? (i % 2 ? 'reel' : 'post') : acc === li && i % 4 === 0 ? 'article' : 'post', caption_excerpt: captions[i % captions.length],
      permalink: acc === fb ? 'https://www.facebook.com/' : acc === ig ? 'https://www.instagram.com/' : 'https://www.linkedin.com/', owner: owners[(i * 3) % 4], task_id: null, source: acc.mode === 'api' ? 'api' : 'manual' };
    posts.push(p);
    const base = acc === ig ? 1800 : acc === fb ? 700 : 500;
    postMetrics.push({ id: uid(), post_id: p.id, date: t0, views: wave(i, base, base * 3), reach: wave(i + 1, base * 0.6, base * 1.8), likes_reactions: wave(i + 2, 12, 160), comments: wave(i + 3, 0, 18), shares: wave(i, 0, 14), saves: acc === ig ? wave(i, 3, 40) : null, clicks: acc === ig ? null : wave(i, 2, 30), source: p.source });
  }
  const responses = Array.from({ length: 28 }, (_, i) => {
    const received = new Date(`${addDays(t0, -1 - Math.floor(i * 1.2))}T${String(8 + (i % 10)).padStart(2, '0')}:15:00+08:00`);
    const hours = [0.5, 2, 4, 6, 1.5, 9, 14, 3, 22, 5][i % 10];
    return { id: uid(), account_id: [ig, fb, ig, li][i % 4].id, channel: (i % 3 ? 'dm' : 'comment') as 'dm' | 'comment', received_at: received.toISOString(),
      first_reply_at: new Date(received.getTime() + hours * 3600e3).toISOString(), replied_by: i % 2 ? 'Kai' : 'Sierra', source: 'manual' as const, entered_by: null };
  });
  const leads = [
    ['linkedin_kern_personal', 'Brightline Dental (US)', 'Asked for 2 EAs after Kern’s post'], ['instagram', 'Coastal Realty', 'DM from reel'], ['facebook', 'J. Morales Consulting', 'Messenger inquiry'],
    ['linkedin_kern_personal', 'Northstar Logistics', 'Comment on hiring post'], ['linkedin_company', 'Vela Health', 'Page follow then inquiry'], ['instagram', 'Studio Ana', 'Link in bio'],
  ].map(([platform, name, notes], i) => ({ id: uid(), date: addDays(t0, -2 - i * 5), platform: platform as SocialData['leads'][number]['platform'], lead_name_or_company: name, notes, utm_source: platform.startsWith('linkedin') ? 'linkedin' : platform, entered_by: null, created_at: at(addDays(t0, -2 - i * 5), 15) }));
  const runs = Array.from({ length: 5 }, (_, i) => ({ id: uid(), platform: 'facebook', started_at: at(addDays(t0, -i), 6), finished_at: at(addDays(t0, -i), 6, 1), status: 'ok' as const, rows_written: 19, error_message: null }));
  return { accounts: [fb, ig, li, tt], daily, posts, postMetrics, responses, leads, runs };
}

/**
 * Starting roster: only the admin (Kern). The sample work is kept so the pages have something
 * to show, but it is no longer assigned to anyone; people are added again from People & setup.
 */
function seed(): Db {
  const db = sampleData();
  const keep = new Set(db.profiles.filter((p) => p.role === 'admin').map((p) => p.id));
  const k = (id: string | null) => (id && keep.has(id) ? id : null);
  db.profiles = db.profiles.filter((p) => keep.has(p.id));
  db.heads = [];
  db.tasks = db.tasks.map((t) => ({ ...t, assigned_to: k(t.assigned_to), completed_by: k(t.completed_by), created_by: k(t.created_by) }));
  db.templates = db.templates.map((t) => ({ ...t, default_assignee: k(t.default_assignee) }));
  db.actuals = db.actuals.map((a) => ({ ...a, entered_by: k(a.entered_by) }));
  db.inbox = db.inbox.map((i) => ({ ...i, owner_id: k(i.owner_id) }));
  db.reports = db.reports.filter((r) => keep.has(r.author_id)); // daily reports were written by the removed heads
  db.activity = db.activity.filter((a) => !a.user_id || keep.has(a.user_id));
  return db;
}

/** Link same-day instances of linked templates (both ways), like the database generator. */
function linkPairs(tasks: Task[], templates: TaskTemplate[]) {
  for (const a of tasks) {
    if (a.linked_task_id || !a.template_id || !a.for_date) continue;
    const ta = templates.find((x) => x.id === a.template_id);
    const b = tasks.find((x) => x !== a && x.for_date === a.for_date && x.template_id && !x.linked_task_id
      && (ta?.linked_template_id === x.template_id || templates.find((y) => y.id === x.template_id)?.linked_template_id === a.template_id));
    if (b) { a.linked_task_id = b.id; b.linked_task_id = a.id; }
  }
}

function matches(t: TaskTemplate, day: string) {
  const dow = dayOfWeek(day);
  return t.active && (t.recurrence === 'daily' || (t.recurrence === 'weekdays' && dow >= 1 && dow <= 5) || (t.recurrence === 'specific_days' && t.days_of_week.includes(dow)));
}

export function createDemoBackend(): Backend {
  let db: Db = (() => { try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s) as Db; } catch { /* reseed */ } return seed(); })();
  let userId: string | null = localStorage.getItem(USER_KEY);
  const listeners = new Set<() => void>();
  const authListeners = new Set<() => void>();
  const save = () => { localStorage.setItem(KEY, JSON.stringify(db)); listeners.forEach((l) => l()); };
  const me = () => db.profiles.find((p) => p.id === userId && p.active);
  const isAdmin = () => me()?.role === 'admin';
  // Mirrors the database: heads need a connected Google Calendar to reach department data.
  const calendarOk = (id: string | null) => db.calendarConnections.some((c) => c.user_id === id && c.status === 'connected');
  const canAccess = (deptId: string) => !!me() && (isAdmin() || (calendarOk(userId) && db.heads.some((h) => h.user_id === userId && h.department_id === deptId)));
  const deny = (): never => { throw new Error('You do not have access to do that.'); };
  // Leads, with the rules of 0011_leads.sql.
  const leadsDb = (): { leads: Lead[]; events: LeadEvent[] } => {
    const d = db.departments.find((x) => x.slug === 'lead-generation');
    if (!d || !canAccess(d.id)) throw new Error('You don’t have access to the leads.');
    const raw = localStorage.getItem(LEADS_KEY); if (raw) return JSON.parse(raw);
    const first = { leads: sampleLeads(db.heads.find((h) => h.department_id === d.id)?.user_id ?? null), events: [] };
    localStorage.setItem(LEADS_KEY, JSON.stringify(first)); return first;
  };
  const leadMatch = (q: LeadQuery) => (l: Lead) => matchesLead(l, q, today(), addDays(today(), 7));
  const leadName = (l: Lead) => l.name + (l.company ? ` · ${l.company}` : '');
  const newLead = (l: LeadFields): Lead => ({ ...l, id: uid(), created_by: userId, created_at: now(), updated_at: now() });
  const changeLead = (events: LeadEvent[], l: Lead, p: Partial<LeadFields>) => {
    if (p.status && p.status !== l.status) {
      events.push({ id: uid(), lead_id: l.id, activity: 'status', body: null, from_status: l.status, to_status: p.status, user_id: userId, created_at: now() });
      if (p.status.startsWith('Contacted') && !p.first_contact && !l.first_contact) p = { ...p, first_contact: today() };
    }
    Object.assign(l, p, { updated_at: now() });
  };
  const saveLeads = (t: { leads: Lead[]; events: LeadEvent[] }, action: string, logged: Lead[], summary: string) => {
    localStorage.setItem(LEADS_KEY, JSON.stringify(t));
    if (logged.length) log(action, logged.length === 1 ? 'a lead' : 'leads', db.departments.find((x) => x.slug === 'lead-generation')!.id, summary);
    save();
  };
  const marketingId = () => db.departments.find((d) => d.slug === 'marketing')?.id ?? null;
  /** Mirrors can_see_social(): Kern, or the Marketing head (with a connected calendar). */
  const canSocial = () => !!db.social && (isAdmin() || (!!marketingId() && canAccess(marketingId()!)));
  const log = (action: string, entity: string, department_id: string | null, summary: string, entity_id: string | null = null) =>
    db.activity.unshift({ id: Date.now() + Math.random(), user_id: userId, department_id, action, entity, entity_id, summary, created_at: now() });
  /** Owner tag "[Carol] …" picks the owner when none is set (mirrors the database). */
  const ownerFromTag = (title: string, deptId: string) => {
    const tag = /^\s*\[([^\]]+)\]/.exec(title)?.[1]?.trim().toLowerCase();
    if (!tag) return null;
    return db.profiles.find((p) => p.active && (p.full_name || p.email).split(' ')[0].toLowerCase() === tag
      && (p.role === 'admin' || db.heads.some((h) => h.user_id === p.id && h.department_id === deptId)))?.id ?? null;
  };
  /** Mirrors the database: someone active must keep full access, and some role must grant it. */
  const checkAdmins = () => {
    if (!db.profiles.some((p) => p.role === 'admin' && p.active)) throw new Error('At least one active person must keep full access.');
    if (!db.roleNames.some((r) => r.access === 'admin')) throw new Error('Keep at least one role with full access.');
  };
  const defaultRole = (access: 'admin' | 'head') => [...db.roleNames].sort((a, b) => a.sort_order - b.sort_order).find((x) => x.access === access)?.id ?? null;
  const metricDept = (id: string) => db.metrics.find((m) => m.id === id)?.department_id ?? '';
  // Mirrors the database trigger: a finished KPI-linked task contributes its amount to the KPI.
  const syncKpi = (t: Task) => {
    const prev = db.actuals.find((a) => a.task_id === t.id);
    db.actuals = db.actuals.filter((a) => a.task_id !== t.id);
    const amount = t.metric_ask ? t.metric_reported : t.metric_value;
    if (t.status !== 'done' || !t.metric_id || amount == null) return;
    db.actuals.push({ id: prev?.id ?? uid(), metric_id: t.metric_id, date: manilaDay(t.completed_at!), value: amount, entered_by: t.completed_by, task_id: t.id, created_at: prev?.created_at ?? now() });
    if (!prev || prev.value !== amount || prev.metric_id !== t.metric_id) {
      const m = db.metrics.find((x) => x.id === t.metric_id);
      log('entered', 'actual', t.department_id, `${m?.name}: +${amount} from task “${t.title}”`);
    }
  };

  // --- pretend Google Calendar ---------------------------------------------
  const DEMO_CALENDARS = (email: string) => [
    { id: 'primary', name: email, primary: true },
    { id: 'support-academy', name: 'Academy – Carol (support@)', primary: false },
    { id: 'support-marketing', name: 'Marketing – Kai (support@)', primary: false },
  ];
  /** Sample events for the next week, shaped like each person's work. Tagged ones become tasks. */
  function demoEvents(u: string): Omit<CalendarEvent, 'id' | 'user_id' | 'task_id'>[] {
    const p = db.profiles.find((x) => x.id === u);
    const first = (p?.full_name ?? '').split(' ')[0];
    const plan: Record<string, [number, number | null, string, boolean?][]> = {
      Mark: [[0, 9, 'Lead Generation weekly sync'], [0, 14, 'Discovery call — Acme Corp'], [1, null, `[Mark] Follow up with Brightline Media`], [2, 16, 'Dentist', true], [3, 11, 'Discovery call — Northwind'], [4, null, `[Mark] Clean up lead list before Monday`]],
      Carol: [[0, 10, '[Carol] Mock interview batch 4'], [0, 15, 'VA Academy live coaching'], [1, 9, 'Student check-ins'], [2, null, '[Carol] Collect student wins for content'], [3, 15, 'VA Academy live coaching'], [4, 12, 'Lunch', true]],
      Kai: [[0, 11, 'Content review with Kern'], [1, 14, '[Kai] Live session setup'], [2, 10, 'Shoot raw footage for reel'], [3, null, '[Kai] Send weekly performance note'], [4, 9, 'Gym', true]],
    };
    const items = plan[first] ?? [[0, 9, 'Team sync']];
    const t0 = today();
    let day = t0, i = 0;
    const out: Omit<CalendarEvent, 'id' | 'user_id' | 'task_id'>[] = [];
    // spread over the next weekdays
    const weekdays: string[] = [];
    while (weekdays.length < 5) { if (![0, 6].includes(dayOfWeek(day))) weekdays.push(day); day = addDays(day, 1); }
    for (const [d, hh, title, priv] of items) {
      const date = weekdays[d];
      out.push({
        google_event_id: `${u.slice(0, 8)}-${date}-${i++}`, title: priv ? 'Busy' : title, all_day: hh == null,
        starts_at: hh == null ? null : at(date, hh), ends_at: hh == null ? null : at(date, hh + 1), start_date: date,
        location: null, html_link: null, is_private: !!priv,
      });
    }
    return out;
  }
  function demoSync(u: string) {
    const conn = db.calendarConnections.find((c) => c.user_id === u);
    if (!conn || conn.status !== 'connected') return;
    const evs = demoEvents(u).map((e) => ({ ...e, id: uid(), user_id: u, task_id: null as string | null }));
    for (const e of evs) {
      if (e.is_private || !/^\s*\[[^\]]+\]/.test(e.title)) continue;
      let task = db.tasks.find((t) => t.calendar_event_id === e.google_event_id);
      if (!task) {
        const tag = /^\s*\[([^\]]+)\]/.exec(e.title)![1].trim().toLowerCase();
        const owner = db.profiles.find((p) => (p.full_name || p.email).split(' ')[0].toLowerCase() === tag);
        const dept = db.heads.find((h) => h.user_id === owner?.id)?.department_id ?? db.heads.find((h) => h.user_id === u)?.department_id;
        if (!dept) continue;
        task = { id: uid(), department_id: dept, title: e.title, notes: null, assigned_to: owner?.id ?? null, created_by: null, due_date: e.start_date,
          started_at: null, completed_at: null, completed_by: null, status: 'todo', template_id: null, for_date: null, duration_seconds: null,
          created_at: now(), updated_at: now(), metric_id: null, metric_value: null, metric_ask: false, metric_reported: null,
          linked_task_id: null, source_label: `Calendar · ${conn.calendar_name}`, calendar_event_id: e.google_event_id };
        db.tasks.push(task);
        db.activity.unshift({ id: Date.now() + Math.random(), user_id: null, department_id: dept, action: 'created', entity: 'task', entity_id: task.id, summary: `${task.title} (from calendar)`, created_at: now() });
      }
      e.task_id = task.id;
    }
    db.calendarEvents = db.calendarEvents.filter((x) => x.user_id !== u).concat(evs);
    conn.last_synced_at = now(); conn.last_error = null;
  }

  function generateToday() {
    const d = today(); let n = 0;
    for (const t of db.templates) {
      if (!matches(t, d) || db.tasks.some((x) => x.template_id === t.id && x.for_date === d)) continue;
      db.tasks.push({ id: uid(), department_id: t.department_id, title: t.title, notes: t.notes, assigned_to: t.default_assignee, created_by: null, due_date: d, started_at: null, completed_at: null, completed_by: null, status: 'todo', template_id: t.id, for_date: d, duration_seconds: null, created_at: now(), updated_at: now(), metric_id: t.metric_id, metric_value: t.metric_value, metric_ask: t.metric_ask, metric_reported: null, linked_task_id: null, source_label: null, calendar_event_id: null });
      n++;
    }
    if (n) linkPairs(db.tasks, db.templates);
    if (n) save();
  }

  return {
    mode: 'demo',
    async currentUserId() { return me() ? userId : null; },
    onAuthChange(cb) { authListeners.add(cb); return () => authListeners.delete(cb); },
    async signInWithEmail() { throw new Error('Demo mode: pick a person below to view the dashboard as them.'); },
    async signInWithGoogle() { throw new Error('Demo mode: pick a person below.'); },
    async signOut() { userId = null; localStorage.removeItem(USER_KEY); authListeners.forEach((l) => l()); },
    demoUsers: () => db.profiles.filter((p) => p.active),
    demoRoleName: (p) => db.roleNames.find((r) => r.id === p.role_name_id)?.name ?? p.role,
    async demoSignIn(id) { userId = id; localStorage.setItem(USER_KEY, id); authListeners.forEach((l) => l()); },

    async load() {
      const m = me(); if (!m) return null;
      generateToday();
      const depts = db.departments.filter((d) => canAccess(d.id));
      const ok = new Set(depts.map((d) => d.id));
      const visibleHeads = db.heads.filter((h) => ok.has(h.department_id));
      const visibleUsers = new Set([m.id, ...visibleHeads.map((h) => h.user_id), ...db.profiles.filter((p) => p.role === 'admin').map((p) => p.id)]);
      const mOk = new Set(db.metrics.filter((x) => ok.has(x.department_id)).map((x) => x.id));
      return structuredClone({
        me: m,
        profiles: isAdmin() ? db.profiles : db.profiles.filter((p) => visibleUsers.has(p.id)),
        departments: [...depts].sort((a, b) => a.sort_order - b.sort_order),
        heads: visibleHeads,
        tasks: db.tasks.filter((t) => ok.has(t.department_id)),
        templates: db.templates.filter((t) => ok.has(t.department_id)),
        metrics: db.metrics.filter((x) => ok.has(x.department_id)),
        targets: db.targets.filter((t) => mOk.has(t.metric_id)),
        actuals: db.actuals.filter((a) => mOk.has(a.metric_id)),
        reports: db.reports.filter((r) => ok.has(r.department_id)),
        activity: db.activity.filter((a) => isAdmin() || (a.department_id && ok.has(a.department_id))).slice(0, 300),
        inbox: db.inbox.filter((r) => isAdmin() || (r.department_id && ok.has(r.department_id))),
        roleNames: [...db.roleNames].sort((a, b) => a.sort_order - b.sort_order),
        calendarConnections: db.calendarConnections.filter((c) => isAdmin() || c.user_id === m.id),
        calendarEvents: db.calendarEvents.filter((e) => (isAdmin() || e.user_id === m.id) && e.start_date >= addDays(today(), -1)),
        social: canSocial() ? db.social : null,
      });
    },
    subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb); },

    async createTask(t) {
      if (!canAccess(t.department_id)) deny();
      const kpi = isAdmin() && t.metric_id && (t.metric_value != null || t.metric_ask) ? { metric_id: t.metric_id, metric_value: t.metric_value ?? null, metric_ask: !!t.metric_ask } : { metric_id: null, metric_value: null, metric_ask: false };
      const task: Task = { id: uid(), notes: null, assigned_to: null, due_date: null, source_label: null, calendar_event_id: null, ...t, ...kpi, linked_task_id: null, created_by: userId, started_at: null, completed_at: null, completed_by: null, status: 'todo', template_id: null, for_date: null, duration_seconds: null, created_at: now(), updated_at: now(), metric_reported: null };
      if (!task.assigned_to) task.assigned_to = ownerFromTag(task.title, task.department_id);
      db.tasks.push(task);
      if (isAdmin() && t.linked_task_id) { // hand-off pair: link both ways
        const other = db.tasks.find((x) => x.id === t.linked_task_id);
        if (other) { task.linked_task_id = other.id; other.linked_task_id = task.id; }
      }
      log('created', 'task', t.department_id, t.title, task.id); save();
      return task.id;
    },
    async updateTask(id, patch) {
      const t = db.tasks.find((x) => x.id === id); if (!t || !canAccess(t.department_id)) return deny();
      const reassigned = 'assigned_to' in patch && patch.assigned_to !== t.assigned_to;
      const { metric_id, metric_value, metric_ask, metric_reported, ...rest } = patch;
      Object.assign(t, rest, { updated_at: now() });
      if (isAdmin() && ('metric_id' in patch || 'metric_value' in patch || 'metric_ask' in patch)) {
        t.metric_id = metric_id ?? null;
        t.metric_ask = !!t.metric_id && !!metric_ask;
        t.metric_value = t.metric_id ? (metric_value ?? null) : null;
        if (t.metric_id && t.metric_value == null && !t.metric_ask) t.metric_id = null;
      }
      if (isAdmin() && metric_reported != null && t.status === 'done' && t.metric_ask) t.metric_reported = metric_reported;
      log(reassigned ? 'reassigned' : 'edited', 'task', t.department_id, t.title, t.id); syncKpi(t); save();
    },
    async setTaskStatus(id, status, reported) {
      const t = db.tasks.find((x) => x.id === id); if (!t || !canAccess(t.department_id)) return deny();
      if (t.status === status) return;
      if (status === 'done' && t.metric_ask) {
        const n = reported ?? t.metric_value;
        if (n == null || n < 0) throw new Error(`Enter how many before marking “${t.title}” done.`);
        t.metric_reported = n;
      } else if (status !== 'done') t.metric_reported = null;
      const prev = t.status;
      if (status === 'todo') Object.assign(t, { started_at: null, completed_at: null, completed_by: null });
      else if (status === 'in_progress') Object.assign(t, { started_at: prev === 'done' && t.started_at ? t.started_at : now(), completed_at: null, completed_by: null });
      else Object.assign(t, { completed_at: now(), completed_by: userId });
      t.status = status; t.updated_at = now();
      t.duration_seconds = t.started_at && t.completed_at ? Math.round((+new Date(t.completed_at) - +new Date(t.started_at)) / 1000) : null;
      syncKpi(t);
      log(status === 'done' ? 'completed' : status === 'in_progress' ? (prev === 'done' ? 'reopened' : 'started') : 'reset', 'task', t.department_id, t.title, t.id); save();
    },
    async deleteTask(id) {
      if (!isAdmin()) deny();
      const t = db.tasks.find((x) => x.id === id); db.tasks = db.tasks.filter((x) => x.id !== id);
      db.actuals = db.actuals.filter((a) => a.task_id !== id);
      if (t) log('deleted', 'task', t.department_id, t.title, t.id); save();
    },
    async saveActual(metricId, date, value) {
      if (!isAdmin()) deny();
      const dept = metricDept(metricId);
      const ex = db.actuals.find((a) => a.metric_id === metricId && a.date === date && !a.task_id);
      if (ex) Object.assign(ex, { value, entered_by: userId }); else db.actuals.push({ id: uid(), metric_id: metricId, date, value, entered_by: userId, task_id: null, created_at: now() });
      log('entered', 'actual', dept, `${db.metrics.find((m) => m.id === metricId)?.name}: ${value}`); save();
    },
    async deleteActual(id) { if (!isAdmin()) deny(); db.actuals = db.actuals.filter((a) => a.id !== id); save(); },
    async saveReport(r) {
      if (!canAccess(r.department_id)) deny();
      const ex = db.reports.find((x) => x.department_id === r.department_id && x.author_id === userId && x.type === r.type && x.report_date === r.report_date);
      if (ex) Object.assign(ex, r, { updated_at: now() }); else db.reports.unshift({ id: uid(), ...r, author_id: userId!, created_at: now(), updated_at: now() });
      log(ex ? 'updated' : 'submitted', `${r.type} report`, r.department_id, r.report_date); save();
    },
    async saveMetric({ id, ...m }) {
      if (!isAdmin()) deny();
      if (id) Object.assign(db.metrics.find((x) => x.id === id)!, m); else db.metrics.push({ id: uid(), ...m });
      log(id ? 'update' : 'insert', 'metrics', m.department_id, m.name); save();
    },
    async saveTarget(metric_id, period_start, period_end, target_value) {
      if (!isAdmin()) deny();
      db.targets.push({ id: uid(), metric_id, period_start, period_end, target_value, set_by: userId, created_at: now() });
      log('insert', 'targets', metricDept(metric_id), `${db.metrics.find((m) => m.id === metric_id)?.name} → ${target_value}`); save();
    },
    async deleteTarget(id) { if (!isAdmin()) deny(); db.targets = db.targets.filter((t) => t.id !== id); save(); },
    async saveTemplate({ id, ...t }) {
      if (!isAdmin()) deny();
      if (id) Object.assign(db.templates.find((x) => x.id === id)!, t); else db.templates.push({ id: uid(), ...t });
      log(id ? 'update' : 'insert', 'task_templates', t.department_id, t.title); save();
    },
    async deleteTemplate(id) {
      if (!isAdmin()) deny();
      db.templates = db.templates.filter((t) => t.id !== id);
      db.tasks.forEach((t) => { if (t.template_id === id) t.template_id = null; }); save();
    },
    async saveDepartment({ id, ...d }) {
      if (!isAdmin()) deny();
      if (db.departments.some((x) => x.slug === d.slug && x.id !== id)) throw new Error('That short name is already used.');
      if (id) Object.assign(db.departments.find((x) => x.id === id)!, d); else db.departments.push({ id: uid(), ...d });
      save();
    },
    async inviteUser(email, full_name, departmentIds, roleNameId) {
      if (!isAdmin()) deny();
      email = email.trim().toLowerCase();
      const rn = db.roleNames.find((x) => x.id === roleNameId) ?? db.roleNames.find((x) => x.id === defaultRole('head'))!;
      let p = db.profiles.find((x) => x.email === email);
      if (!p) { p = { id: uid(), email, full_name: full_name || email.split('@')[0], role: rn.access, active: true, created_at: now(), role_name_id: rn.id }; db.profiles.push(p); }
      else Object.assign(p, { full_name: full_name || p.full_name, active: true, ...(roleNameId ? { role: rn.access, role_name_id: rn.id } : {}) });
      db.heads = db.heads.filter((h) => h.user_id !== p!.id).concat(departmentIds.map((department_id) => ({ department_id, user_id: p!.id })));
      log('invited', 'user', null, p.full_name); save();
    },
    // --- Social Analytics (mirrors the database rules in 0008) ---
    async saveSocialDaily(rows) {
      if (!canSocial()) deny();
      const S = db.social!;
      for (const r of rows) {
        if (r.source === 'api') deny();
        const api = S.daily.some((x) => x.account_id === r.account_id && x.date === r.date && x.source === 'api');
        const existing = S.daily.find((x) => x.account_id === r.account_id && x.date === r.date && x.source === r.source);
        if (existing) Object.assign(existing, r, { entered_by: userId, superseded: api });
        else S.daily.push({ ...r, id: uid(), entered_by: userId, superseded: api, created_at: now() });
        const acc = S.accounts.find((a) => a.id === r.account_id);
        log('entered', 'social', marketingId(), `${acc?.display_name} numbers for ${r.date}${r.source === 'csv' ? ' (CSV)' : ''}`);
      }
      S.daily.sort((a, b) => a.date.localeCompare(b.date));
      save();
    },
    async deleteSocialDaily(id) {
      if (!canSocial()) deny();
      const r = db.social!.daily.find((x) => x.id === id);
      if (!r || r.source === 'api') deny();
      db.social!.daily = db.social!.daily.filter((x) => x.id !== id); save();
    },
    async saveSocialPost({ id, metrics, ...p }) {
      if (!canSocial()) deny();
      const S = db.social!;
      let post = id ? S.posts.find((x) => x.id === id) : undefined;
      if (post) { if (post.source === 'api') post.owner = p.owner; else Object.assign(post, p); }
      else {
        post = { ...p, id: uid(), external_post_id: null, task_id: null, source: 'manual' };
        S.posts.unshift(post);
        const acc = S.accounts.find((a) => a.id === p.account_id);
        log('created', 'post', marketingId(), `${acc?.display_name}${p.caption_excerpt ? ` · ${p.caption_excerpt.slice(0, 60)}` : ''}`, post.id);
      }
      if (metrics && post.source !== 'api') {
        const m = S.postMetrics.find((x) => x.post_id === post!.id && x.date === today() && x.source === 'manual');
        const vals = { views: null, reach: null, likes_reactions: null, comments: null, shares: null, saves: null, clicks: null, ...metrics };
        if (m) Object.assign(m, vals); else S.postMetrics.push({ id: uid(), post_id: post.id, date: today(), source: 'manual', ...vals });
      }
      save();
    },
    async setPostOwner(id, owner) {
      if (!canSocial()) deny();
      const p = db.social!.posts.find((x) => x.id === id); if (!p) deny();
      p!.owner = owner; save();
    },
    async deleteSocialPost(id) {
      if (!canSocial()) deny();
      const p = db.social!.posts.find((x) => x.id === id);
      if (!p || p.source === 'api') deny();
      db.social!.posts = db.social!.posts.filter((x) => x.id !== id);
      db.social!.postMetrics = db.social!.postMetrics.filter((x) => x.post_id !== id); save();
    },
    async saveSocialResponse(r) {
      if (!canSocial()) deny();
      if (r.first_reply_at && r.first_reply_at < r.received_at) throw new Error('The reply can’t be before the message arrived.');
      db.social!.responses.unshift({ ...r, id: uid(), source: 'manual', entered_by: userId }); save();
    },
    async deleteSocialResponse(id) {
      if (!canSocial()) deny();
      db.social!.responses = db.social!.responses.filter((x) => !(x.id === id && x.source === 'manual')); save();
    },
    async saveSocialLead(l) {
      if (!canSocial()) deny();
      const lead = { ...l, id: uid(), entered_by: userId, created_at: now() };
      db.social!.leads.unshift(lead);
      db.social!.leads.sort((a, b) => b.date.localeCompare(a.date));
      log('created', 'lead', marketingId(), l.lead_name_or_company, lead.id); save();
    },
    async deleteSocialLead(id) {
      if (!canSocial()) deny();
      db.social!.leads = db.social!.leads.filter((x) => x.id !== id); save();
    },
    async socialRefresh() {
      if (!isAdmin()) throw new Error('Only Kern can refresh or connect social accounts.');
      const S = db.social!;
      const last = S.runs[0]?.started_at;
      const mins = last ? (Date.now() - new Date(last).getTime()) / 60_000 : Infinity;
      if (mins < 15) throw new Error(`Refreshed ${Math.floor(mins)} min ago. You can refresh again in ${Math.ceil(15 - mins)} min.`);
      for (const a of S.accounts) {
        const connected = a.mode === 'api' && a.status === 'connected';
        S.runs.unshift({ id: uid(), platform: a.platform, started_at: now(), finished_at: now(), status: connected ? 'ok' : 'skipped', rows_written: connected ? 7 : 0, error_message: null });
        if (connected) a.last_synced_at = now();
      }
      S.runs = S.runs.slice(0, 20); save();
    },
    async socialConnect(platform) {
      if (!isAdmin()) throw new Error('Only Kern can refresh or connect social accounts.');
      if (platform === 'facebook' || platform === 'instagram') throw new Error('Facebook and Instagram connect with a Page access token saved as a secret (see README). Demo mode can’t do that.');
      // Demo: pretend the platform approved and connected, and add a week of "API" numbers.
      const S = db.social!; const a = S.accounts.find((x) => x.platform === platform)!;
      Object.assign(a, { mode: 'api', status: 'connected', last_synced_at: now(), last_error: null });
      const prev = [...S.daily].filter((x) => x.account_id === a.id && x.followers != null).pop()?.followers ?? 300;
      for (let i = 7; i >= 1; i--) {
        const d = addDays(today(), -i);
        S.daily.filter((x) => x.account_id === a.id && x.date === d && x.source !== 'api').forEach((x) => (x.superseded = true));
        S.daily.push({ id: uid(), account_id: a.id, date: d, followers: prev + (8 - i), follower_change: 1, reach: 150 + i * 13, views: 300 + i * 41, engagements: 12 + i * 3, profile_views: 9 + i, link_clicks: platform === 'linkedin' ? 2 : null, comments: 2 + (i % 3), dms_received: null, source: 'api', entered_by: null, superseded: false, created_at: now() });
      }
      S.daily.sort((x, y) => x.date.localeCompare(y.date));
      save(); return null;
    },
    async socialDisconnect(platform) {
      if (!isAdmin()) throw new Error('Only Kern can refresh or connect social accounts.');
      const a = db.social!.accounts.find((x) => x.platform === platform)!;
      Object.assign(a, { mode: 'manual', status: platform === 'linkedin' || platform === 'tiktok' ? 'pending_approval' : 'not_connected', last_error: null });
      save();
    },
    async academyMembers() {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) throw new Error('You don’t have access to the Academy members list.');
      const raw = localStorage.getItem(ACADEMY_KEY);
      const members: AcademyMember[] = raw ? JSON.parse(raw) : sampleAcademy(today());
      if (!raw) localStorage.setItem(ACADEMY_KEY, JSON.stringify(members));
      return { members: [...members].sort((a, b) => a.name.localeCompare(b.name)), topics: ACADEMY_TOPICS };
    },
    async addAcademyMember(m) {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) deny();
      const name = m.name.trim();
      if (!name) throw new Error('Enter a name.');
      if (m.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) throw new Error('That email address doesn’t look right.');
      const { members } = await this.academyMembers();
      const added: AcademyMember = { ...m, name, id: uid(), url: null, created_at: now() };
      localStorage.setItem(ACADEMY_KEY, JSON.stringify([...members, added]));
      log('created', 'academy member', d!.id, name); save();
      return added;
    },
    async academyEnrollees() {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) throw new Error('You don’t have access to the Academy pages.');
      const raw = localStorage.getItem(ENROLLEES_KEY);
      const sheet: EnrolleeSheet = raw ? JSON.parse(raw) : sampleEnrollees();
      if (!raw) localStorage.setItem(ENROLLEES_KEY, JSON.stringify(sheet));
      return { ...sheet, fetched_at: now() };
    },
    async leads(q, page, size = LEADS_PER_PAGE) {
      const rows = leadsDb().leads.filter(leadMatch(q)).sort(compareLeads(q.sort));
      const pages = Math.max(1, Math.ceil(rows.length / size)), at = page > pages ? 1 : page;
      return { rows: rows.slice((at - 1) * size, at * size), total: rows.length, page: at, pages };
    },
    ...demoCampaigns({ load: leadsDb, save: saveLeads, change: changeLead, match: leadMatch, user: () => userId }),
    async leadCounts() {
      const { leads } = leadsDb(), due = (d: LeadQuery['due']) => leads.filter(leadMatch({ ...ANY_LEAD, due: d })).length;
      return { statuses: Object.fromEntries(LEAD_STATUSES.map((s) => [s, leads.filter((l) => l.status === s).length])), missing: leads.filter(contactMissing).length, overdue: due('overdue'), today: due('today'), week: due('week'), owners: [...new Set(leads.flatMap((l) => l.owner ?? []))] };
    },
    async lead(id) { const { leads, events } = leadsDb(), l = leads.find((x) => x.id === id); return l ? { lead: l, events: events.filter((e) => e.lead_id === id).reverse() } : null; },
    async leadWithEmail(email) { return leadsDb().leads.find((l) => l.email === email.trim().toLowerCase()) ?? null; },
    async addLead(l) { const t = leadsDb(), row = newLead(cleanLead(l)); t.leads.push(row); saveLeads(t, 'insert', [row], leadName(row)); return row; },
    async updateLeads(which, patch) {
      const t = leadsDb(), p = cleanLead(patch), hit = t.leads.filter(Array.isArray(which) ? (l) => which.includes(l.id) : leadMatch(which));
      if (!hit.length) throw new Error('Nothing was changed. The lead may have been deleted.');
      const said = new Set<string>();
      for (const l of hit) {
        if (p.status && p.status !== l.status) said.add(`status ${p.status}`);
        if ('owner' in p && p.owner !== l.owner) said.add(p.owner ? `assigned to ${db.profiles.find((x) => x.id === p.owner)?.full_name}` : 'no longer assigned');
        changeLead(t.events, l, p);
      }
      saveLeads(t, 'update', said.size ? hit : [], [hit.length === 1 ? leadName(hit[0]) : `${hit.length} leads`, ...said].join(', '));
      return hit.length;
    },
    async deleteLead(id) { const t = leadsDb(), gone = t.leads.filter((l) => l.id === id); saveLeads({ leads: t.leads.filter((l) => l.id !== id), events: t.events.filter((e) => e.lead_id !== id) }, 'delete', gone, gone[0] ? leadName(gone[0]) : ''); },
    async logLead(id, e) {
      const t = leadsDb(), l = t.leads.find((x) => x.id === id); if (!l) throw new Error('This lead is no longer there.');
      if (l.status !== e.seen.status || l.next_follow_up !== e.seen.next_follow_up) throw new Error(LEAD_CHANGED);
      const moved = l.status !== e.status;
      t.events.push({ id: uid(), lead_id: id, activity: e.activity, body: e.body.trim() || null, from_status: null, to_status: null, user_id: userId, created_at: now() });
      changeLead(t.events, l, { status: e.status, next_follow_up: e.next_follow_up || null, ...(e.activity === 'note' || e.activity === 'reply' ? {} : { first_contact: l.first_contact ?? today() }) });
      saveLeads(t, 'update', moved ? [l] : [], `${leadName(l)}, status ${e.status}`);
    },
    async deleteLeadEvent(id) { const t = leadsDb(); saveLeads({ ...t, events: t.events.filter((e) => e.id !== id || e.activity === 'status' || (e.user_id !== userId && !isAdmin())) }, 'delete', [], ''); },
    async exportLeads(q) { return leadsDb().leads.filter(leadMatch(q)).sort(compareLeads(q.sort)); },
    async leadKeysTaken(keys) { const have = new Set(leadsDb().leads.map(leadKey)); return keys.filter((k) => have.has(k)); },
    async notionLeads() { throw new Error('Demo mode isn’t connected to Notion. Use a CSV file.'); },
    async importLeads(rows, progress) { const t = leadsDb(), add = rows.map((r) => ({ ...newLead(r), created_at: r.created_at ?? now() })); t.leads.push(...add); saveLeads(t, 'insert', add, add.length === 1 ? leadName(add[0]) : `${add.length} leads`); progress(add.length); },
    async lessonPlan() {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) throw new Error('You don’t have access to the Academy pages.');
      return JSON.parse(localStorage.getItem(LESSONS_KEY) ?? '[]') as LessonRecord[];
    },
    async saveLesson(lessonId, patch) {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) deny();
      const p = validatePatch(patch);
      const rows = await this.lessonPlan();
      let r = rows.find((x) => x.lesson_id === lessonId);
      const before = r ? { ...r } : null;
      if (!r) { r = { lesson_id: lessonId, status: 'Not Started', owner: 'Carol', notes: null, asset_url: null, custom: null }; rows.push(r); }
      Object.assign(r, p, { updated_at: now() });
      localStorage.setItem(LESSONS_KEY, JSON.stringify(rows));
      const what = [p.status !== undefined && p.status !== before?.status ? `status ${p.status.toLowerCase()}` : '', p.owner !== undefined && p.owner !== (before?.owner ?? 'Carol') ? `owner ${p.owner}` : '',
        'notes' in p && p.notes !== (before?.notes ?? null) ? 'notes' : '', 'asset_url' in p && p.asset_url !== (before?.asset_url ?? null) ? 'asset link' : '',
        'content' in p && JSON.stringify(p.content) !== JSON.stringify(before?.content ?? null) ? (p.content ? 'content edited' : 'content restored') : ''].filter(Boolean).join(', ');
      if (what) { log('update', 'lesson', d!.id, `${lessonId}: ${what}`); save(); }
      return { ...r };
    },
    async addLesson(lessonId, custom) {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) deny();
      const rows = await this.lessonPlan();
      if (rows.some((x) => x.lesson_id === lessonId)) throw new Error(`${lessonId} was just taken. Try again.`);
      const r: LessonRecord = { lesson_id: lessonId, status: 'Not Started', owner: 'Carol', notes: null, asset_url: null, custom, updated_at: now() };
      localStorage.setItem(LESSONS_KEY, JSON.stringify([...rows, r]));
      log('created', 'lesson', d!.id, `${lessonId} · ${custom.title}`); save();
      return { ...r };
    },
    async hiring<T>(r: HiringRequest | FormData) {
      if (!isAdmin()) throw new Error('Only an admin can see the Applications pages.');
      return demoHiring(r, me()!) as T;
    },
    async hiringFile(r) {
      if (!isAdmin()) throw new Error('Only an admin can see the Applications pages.');
      return new Blob([r.path === 'export' ? demoCsv() : 'Demo file: no real document here.'], { type: 'text/plain' });
    },
    async birthdays() {
      if (!isAdmin()) throw new Error('Only an admin can see the Human Resource pages.');
      const raw = localStorage.getItem(BIRTHDAYS_KEY);
      const list: Birthday[] = raw ? JSON.parse(raw) : sampleBirthdays();
      if (!raw) localStorage.setItem(BIRTHDAYS_KEY, JSON.stringify(list));
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    },
    async addBirthday(b) {
      if (!isAdmin()) deny();
      const v = validateBirthday(b) as BirthdayInput;
      const added: Birthday = { id: uid(), name: v.name, date: v.date, notes: v.notes ?? null, url: null, created_at: now() };
      localStorage.setItem(BIRTHDAYS_KEY, JSON.stringify([...(await this.birthdays()), added]));
      log('created', 'birthday', null, v.name); save();
      return added;
    },
    async updateBirthday(id, patch) {
      if (!isAdmin()) deny();
      const v = validateBirthday(patch, true);
      const list = await this.birthdays();
      const b = list.find((x) => x.id === id);
      if (!b) throw new Error('That entry isn’t in the Birthdays list any more. Press Refresh.');
      Object.assign(b, v);
      b.notes ??= null;
      localStorage.setItem(BIRTHDAYS_KEY, JSON.stringify(list));
      log('update', 'birthday', null, `${b.name}: ${Object.keys(v).join(', ')}`); save();
      return { ...b };
    },
    async directory(which) {
      if (!isAdmin()) throw new Error('Only an admin can see the Human Resource pages.');
      const key = DIRECTORY_KEYS[which];
      const raw = localStorage.getItem(key);
      const sheet: ClientSheet = raw ? JSON.parse(raw) : which === 'clients' ? sampleClients() : sampleEmployees();
      if (!raw) localStorage.setItem(key, JSON.stringify(sheet));
      return { ...sheet, fetched_at: now() };
    },
    async updateDirectoryCell(which, rowNumber, col, value, expect, header) {
      if (!isAdmin()) deny();
      const sheet = await this.directory(which);
      const row = sheet.rows[sheet.row_numbers.indexOf(rowNumber)];
      if (!row || row.some((c, i) => c !== (expect[i] ?? ''))) throw new Error('The sheet changed since this page loaded. Press Refresh and try again.');
      if (col < 0 || col >= sheet.headers.length) throw new Error('Unknown column. Press Refresh.');
      row[col] = cleanCell(sheet.headers[col], value);
      localStorage.setItem(DIRECTORY_KEYS[which], JSON.stringify(sheet));
      log('update', which.slice(0, -1), null, `${rowLabel(sheet.headers, row)}: ${header}`); save();
      return { row: [...row], row_number: rowNumber };
    },
    async addDirectoryRow(which, values) {
      if (!isAdmin()) deny();
      const sheet = await this.directory(which);
      const row = cleanClient(sheet.headers, values, which.slice(0, -1));
      const row_number = Math.max(1, ...sheet.row_numbers) + 1;
      sheet.rows.push(row); sheet.row_numbers.push(row_number);
      localStorage.setItem(DIRECTORY_KEYS[which], JSON.stringify(sheet));
      log('created', which.slice(0, -1), null, rowLabel(sheet.headers, row)); save();
      return { row, row_number };
    },
    async addDirectoryField(which, name) {
      if (!isAdmin()) deny();
      const sheet = await this.directory(which);
      const header = cleanFieldName(name, sheet.headers);
      if (sheet.headers.length >= 26) throw new Error('The sheet has no free column left in A–Z.');
      sheet.headers.push(header); sheet.rows.forEach((r) => r.push(''));
      localStorage.setItem(DIRECTORY_KEYS[which], JSON.stringify(sheet));
      log('update', which.slice(0, -1), null, `New field “${header}”`); save();
      const column = String.fromCharCode(64 + sheet.headers.length);
      return { header, column };
    },
    async addEnrollee(values) {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) deny();
      const row = cleanEnrollee(values);
      const sheet = await this.academyEnrollees();
      const dup = duplicateRow(row, sheet);
      if (dup) throw new Error(`${row[3]} is already in the sheet (row ${dup}). Use that entry, or mark it Duplicate.`);
      const row_number = Math.max(1, ...sheet.row_numbers) + 1;
      sheet.rows.push(row); sheet.row_numbers.push(row_number);
      localStorage.setItem(ENROLLEES_KEY, JSON.stringify(sheet));
      log('created', 'enrollee', d!.id, `${row[4] || row[3]}${row[0] ? ` (${row[0].toLowerCase()})` : ''}`);
      const member: EnrolleeStatusResult['member'] = { added: null, existing: false };
      if (row[0] === 'APPROVED') {
        const m = enrolleeToMember(row);
        const { members } = await this.academyMembers();
        if (alreadyMember(m, members)) member.existing = true;
        else member.added = await this.addAcademyMember(m);
      }
      save();
      return { row: [...row], row_number, member };
    },
    async setEnrolleeStatus(rowNumber, status, expect) {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) deny();
      if (!['APPROVED', 'DECLINED', 'DUPLICATE'].includes(status)) throw new Error('Pick Approved, Declined or Duplicate.');
      const sheet = await this.academyEnrollees();
      const i = sheet.row_numbers.indexOf(rowNumber);
      const row = sheet.rows[i];
      if (!row || row[3].toLowerCase() !== expect.email.trim().toLowerCase() || row[4].toLowerCase() !== expect.name.trim().toLowerCase()) throw new Error('The sheet changed since this page loaded. Press Refresh and try again.');
      row[0] = status;
      localStorage.setItem(ENROLLEES_KEY, JSON.stringify(sheet));
      log('update', 'enrollee', d!.id, `${row[4] || row[3]}: status ${status.toLowerCase()}`);
      const member: EnrolleeStatusResult['member'] = { added: null, existing: false };
      if (status === 'APPROVED') {
        const m = enrolleeToMember(row);
        const { members } = await this.academyMembers();
        if (alreadyMember(m, members)) member.existing = true;
        else member.added = await this.addAcademyMember(m);
      }
      save();
      return { row: [...row], member };
    },
    async updateAcademyMember(id, patch) {
      const d = db.departments.find((x) => x.slug === 'academy-coaching');
      if (!d || !canAccess(d.id)) deny();
      const clean = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, typeof v === 'string' ? (v.trim() || null) : v ?? null])) as Partial<AcademyMember>;
      if ('name' in clean && !clean.name) throw new Error('Enter a name.');
      if (clean.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) throw new Error('That email address doesn’t look right.');
      if (clean.phone && !/^[+\d][\d\s()./-]{5,}$/.test(clean.phone)) throw new Error('That phone number doesn’t look right.');
      const { members } = await this.academyMembers();
      const m = members.find((x) => x.id === id);
      if (!m) throw new Error('That member isn’t in the list any more.');
      Object.assign(m, clean);
      localStorage.setItem(ACADEMY_KEY, JSON.stringify(members));
      log('update', 'academy member', d!.id, `${m.name}: ${Object.keys(clean).map((k) => k.replace('_', ' ')).join(', ')}`); save();
      return { ...m };
    },
    async updateSocialAccount(id, patch) {
      if (!isAdmin()) deny();
      Object.assign(db.social!.accounts.find((x) => x.id === id)!, patch); save();
    },

    async setUserActive(id, active) {
      if (!isAdmin()) deny(); if (id === userId && !active) throw new Error('You cannot deactivate yourself.');
      const p = db.profiles.find((x) => x.id === id)!; p.active = active;
      try { checkAdmins(); } catch (e) { p.active = !active; throw e; }
      log(active ? 'reactivated' : 'deactivated', 'user', null, p.full_name); save();
    },
    async setUserDepartments(id, departmentIds) {
      if (!isAdmin()) deny();
      db.heads = db.heads.filter((h) => h.user_id !== id).concat(departmentIds.map((department_id) => ({ department_id, user_id: id }))); save();
    },
    async saveInbox(rows: InboxInput[]) {
      if (!isAdmin()) deny();
      for (const r of rows) {
        const label = r.label.trim();
        const p = resolveLabel(label, db.profiles);
        const dept = r.department_id ?? (p ? db.heads.find((h) => h.user_id === p.id)?.department_id ?? null : null);
        const ex = db.inbox.find((x) => x.date === r.date && x.mailbox === r.mailbox && x.label.toLowerCase() === label.toLowerCase());
        const row = { date: r.date, mailbox: r.mailbox, label, item_count: r.item_count, note: r.note ?? null, owner_id: p?.id ?? null, department_id: dept, entered_by: userId };
        if (ex) Object.assign(ex, row); else db.inbox.unshift({ id: uid(), created_at: now(), ...row });
      }
      log('entered', 'inbox counts', null, `${rows.length} row${rows.length === 1 ? '' : 's'}`); save();
    },
    async deleteInbox(id) { if (!isAdmin()) deny(); db.inbox = db.inbox.filter((x) => x.id !== id); save(); },
    async calendarConnect() {
      const m = me(); if (!m) return deny();
      const ex = db.calendarConnections.find((c) => c.user_id === m.id);
      const conn: CalendarConnection = { user_id: m.id, google_email: m.email.replace('@demo.local', '@gmail.com'), calendar_id: ex?.calendar_id ?? 'primary',
        calendar_name: ex?.calendar_name ?? m.email.replace('@demo.local', '@gmail.com'), calendar_confirmed: ex?.calendar_confirmed ?? false,
        status: 'connected', connected_at: now(), last_synced_at: null, last_error: null };
      db.calendarConnections = db.calendarConnections.filter((c) => c.user_id !== m.id).concat(conn);
      log(ex ? 'reconnected' : 'connected', 'calendar', null, m.full_name);
      demoSync(m.id); save();
      return null; // demo: no Google sign-in page
    },
    async calendarFinish() { /* demo: calendarConnect connects instantly */ },
    async calendarList() { const m = me()!; return DEMO_CALENDARS(m.email.replace('@demo.local', '@gmail.com')); },
    async calendarChoose(calendarId) {
      const m = me()!; const c = db.calendarConnections.find((x) => x.user_id === m.id); if (!c) return deny();
      const choice = DEMO_CALENDARS(c.google_email ?? '').find((x) => x.id === calendarId); if (!choice) throw new Error('That calendar isn’t available.');
      Object.assign(c, { calendar_id: choice.id, calendar_name: choice.name, calendar_confirmed: true });
      demoSync(m.id); save();
    },
    async calendarSync(target) {
      if (target === 'all') { if (!isAdmin()) deny(); db.calendarConnections.forEach((c) => demoSync(c.user_id)); }
      else { if (target && target !== userId && !isAdmin()) deny(); demoSync(target ?? userId!); }
      save();
    },
    async calendarDisconnect(target) {
      const t = target ?? userId; if (t !== userId && !isAdmin()) deny();
      db.calendarConnections = db.calendarConnections.filter((c) => c.user_id !== t);
      db.calendarEvents = db.calendarEvents.filter((e) => e.user_id !== t);
      log('disconnected', 'calendar', null, db.profiles.find((p) => p.id === t)?.full_name ?? ''); save();
    },
    async saveRoleName({ id, ...r }) {
      if (!isAdmin()) deny();
      const name = r.name.trim();
      if (!name) throw new Error('Give the role a name.');
      if (db.roleNames.some((x) => x.id !== id && x.name.trim().toLowerCase() === name.toLowerCase())) throw new Error('There is already a role with that name.');
      const snapshot = structuredClone({ roleNames: db.roleNames, profiles: db.profiles });
      if (id) {
        Object.assign(db.roleNames.find((x) => x.id === id)!, { ...r, name });
        db.profiles.forEach((p) => { if (p.role_name_id === id) p.role = r.access; });
      } else db.roleNames.push({ id: uid(), ...r, name });
      try { checkAdmins(); } catch (e) { Object.assign(db, snapshot); throw e; }
      log(id ? 'update' : 'insert', 'role_names', null, name); save();
    },
    async deleteRoleName(id) {
      if (!isAdmin()) deny();
      if (db.profiles.some((p) => p.role_name_id === id)) throw new Error('Someone still has this role. Give them another role first.');
      const before = db.roleNames;
      db.roleNames = db.roleNames.filter((x) => x.id !== id);
      try { checkAdmins(); } catch (e) { db.roleNames = before; throw e; }
      save();
    },
    async updateProfile(id, patch) {
      if (!isAdmin()) deny();
      const p = db.profiles.find((x) => x.id === id)!;
      const before = { ...p };
      Object.assign(p, patch);
      if (patch.role_name_id) p.role = db.roleNames.find((x) => x.id === patch.role_name_id)?.access ?? p.role; // access follows the role
      else if (patch.role) p.role_name_id = defaultRole(patch.role);
      try { checkAdmins(); } catch (e) { Object.assign(p, before); throw e; }
      save();
    },
  };
}

/** Gmail label → person: Staff-MG (initials) or Assigned/Carol (first name). */
export function resolveLabel(label: string, profiles: Profile[]): Profile | undefined {
  const l = label.trim();
  const initials = (n: string, all: boolean) => { const w = n.trim().split(/\s+/); return (all ? w : [w[0], w[w.length - 1]]).map((x) => x[0] ?? '').join('').toUpperCase(); };
  const first = (p: Profile) => (p.full_name || p.email).split(' ')[0].toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /^staff-(.+)$/i.exec(l))) return profiles.find((p) => [initials(p.full_name, false), initials(p.full_name, true)].includes(m![1].toUpperCase()));
  if ((m = /^assigned\/(.+)$/i.exec(l))) return profiles.find((p) => first(p) === m![1].toLowerCase());
  return undefined;
}

export function resetDemo() { localStorage.removeItem(KEY); localStorage.removeItem(USER_KEY); localStorage.removeItem(ACADEMY_KEY); localStorage.removeItem(ENROLLEES_KEY); localStorage.removeItem(LESSONS_KEY); localStorage.removeItem(LEADS_KEY); localStorage.removeItem(CAMPAIGNS_KEY); localStorage.removeItem(BIRTHDAYS_KEY); localStorage.removeItem(CLIENTS_KEY); localStorage.removeItem(EMPLOYEES_KEY); }
