import type { CustomLesson, LessonPatch, LessonRecord } from './lessonPlan';
import type { Lead, LeadCounts, LeadEvent, LeadFields, LeadImport, LeadList, LeadLog, LeadQuery } from './leads';
import type { CampaignsApi } from './campaigns';
import type { Birthday, BirthdayInput } from '../../supabase/functions/hr/birthdays';
import type { ClientSheet } from '../../supabase/functions/hr/clientFields';
export type { Birthday, BirthdayInput, ClientSheet };
export type DirectoryName = 'clients' | 'employees';
export type Role = 'admin' | 'head';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type Period = 'daily' | 'weekly' | 'monthly';
export type Aggregation = 'sum' | 'average' | 'latest';
export type Recurrence = 'daily' | 'weekdays' | 'specific_days';

/** role = access level ('admin' full access, 'head' own departments); role_name_id = the name Kern gave the role. */
export interface Profile { id: string; full_name: string; email: string; role: Role; active: boolean; created_at: string; role_name_id: string | null }
/** A role name Kern creates, e.g. "Team Lead", with the access it grants. */
export interface RoleName { id: string; name: string; access: Role; sort_order: number }
export type RoleNameInput = Omit<RoleName, 'id'> & { id?: string };
export interface Department { id: string; name: string; slug: string; sort_order: number }
export interface DepartmentHead { department_id: string; user_id: string }
export interface Task {
  id: string; department_id: string; title: string; notes: string | null;
  assigned_to: string | null; created_by: string | null; due_date: string | null;
  started_at: string | null; completed_at: string | null; completed_by: string | null;
  status: TaskStatus; template_id: string | null; for_date: string | null;
  duration_seconds: number | null; created_at: string; updated_at: string;
  /** KPI this task counts toward when finished (set by the admin only). */
  metric_id: string | null; metric_value: number | null;
  /** true = ask "how many?" when ticked (metric_value is then only a suggestion). */
  metric_ask: boolean; metric_reported: number | null;
  /** Hand-off partner task, and where the task came from (inbox label / calendar). */
  linked_task_id: string | null; source_label: string | null;
  /** Set when the task was created from a tagged Google Calendar event. */
  calendar_event_id: string | null;
}
export interface TaskTemplate {
  id: string; department_id: string; title: string; notes: string | null; default_assignee: string | null;
  recurrence: Recurrence; days_of_week: number[]; active: boolean; sort_order: number;
  metric_id: string | null; metric_value: number | null; metric_ask: boolean;
  linked_template_id: string | null;
}
export interface Metric {
  id: string; department_id: string; name: string; unit: string; period: Period;
  aggregation: Aggregation; higher_is_better: boolean; active: boolean; sort_order: number;
  /** Set when the database counts this KPI from Leads and Campaigns (migration 0015); empty = linked tasks or typed in. */
  auto?: string | null;
}
export interface Target { id: string; metric_id: string; period_start: string; period_end: string | null; target_value: number; set_by: string | null; created_at: string }
/** task_id is set when the value came from finishing a KPI-linked task; null = admin's manual entry. */
export interface MetricActual { id: string; metric_id: string; date: string; value: number; entered_by: string | null; task_id: string | null; created_at: string; /** written by the database for an automatic KPI */ auto?: boolean }
export interface Report {
  id: string; department_id: string; author_id: string; type: 'daily' | 'weekly'; report_date: string;
  done_today: string; blockers: string; next_steps: string; created_at: string; updated_at: string;
}
export interface Activity { id: number; user_id: string | null; department_id: string | null; action: string; entity: string; entity_id: string | null; summary: string; created_at: string }
/** Shared hello@/support@ inbox counts by Gmail label (manual/import until Gmail is connected). */
export interface InboxActivity {
  id: string; date: string; mailbox: 'hello' | 'support'; label: string; item_count: number;
  department_id: string | null; owner_id: string | null; note: string | null; entered_by: string | null; created_at: string;
}
/** A person's Google Calendar connection (mandatory for department heads). */
export interface CalendarConnection {
  user_id: string; google_email: string | null; calendar_id: string; calendar_name: string | null;
  calendar_confirmed: boolean; status: 'connected' | 'revoked'; connected_at: string; last_synced_at: string | null; last_error: string | null;
}
export interface CalendarEvent {
  id: string; user_id: string; google_event_id: string; title: string; all_day: boolean;
  starts_at: string | null; ends_at: string | null; start_date: string; location: string | null;
  html_link: string | null; is_private: boolean; task_id: string | null;
}
export interface CalendarChoice { id: string; name: string; primary: boolean }

// --- Social Analytics (Marketing tab) ---
export type SocialPlatform = 'facebook' | 'instagram' | 'linkedin' | 'tiktok';
export type SocialStatus = 'not_connected' | 'connected' | 'needs_reconnect' | 'error' | 'pending_approval';
export type SocialSource = 'api' | 'manual' | 'csv';
export interface SocialAccount {
  id: string; platform: SocialPlatform; handle: string | null; display_name: string; external_id: string | null;
  mode: 'manual' | 'api'; status: SocialStatus; last_synced_at: string | null; last_error: string | null; sort_order: number;
}
export interface SocialDaily {
  id: string; account_id: string; date: string; followers: number | null; follower_change: number | null;
  reach: number | null; views: number | null; engagements: number | null; profile_views: number | null;
  link_clicks: number | null; comments: number | null; dms_received: number | null;
  source: SocialSource; entered_by: string | null; superseded: boolean; created_at: string;
}
export type SocialPostType = 'post' | 'reel' | 'video' | 'story' | 'article';
export interface SocialPost {
  id: string; account_id: string; external_post_id: string | null; posted_at: string; post_type: SocialPostType;
  caption_excerpt: string | null; permalink: string | null; owner: string | null; task_id: string | null; source: SocialSource;
}
export interface SocialPostMetric {
  id: string; post_id: string; date: string; views: number | null; reach: number | null; likes_reactions: number | null;
  comments: number | null; shares: number | null; saves: number | null; clicks: number | null; source: SocialSource;
}
export interface SocialResponse {
  id: string; account_id: string; channel: 'comment' | 'dm'; received_at: string; first_reply_at: string | null;
  replied_by: string | null; source: 'api' | 'manual'; entered_by: string | null;
}
export type LeadPlatform = 'facebook' | 'instagram' | 'linkedin_company' | 'linkedin_kern_personal' | 'tiktok' | 'other';
export interface SocialLead {
  id: string; date: string; platform: LeadPlatform; lead_name_or_company: string; notes: string | null;
  utm_source: string | null; entered_by: string | null; created_at: string;
}
export interface SyncRun { id: string; platform: string; started_at: string; finished_at: string | null; status: 'running' | 'ok' | 'error' | 'skipped'; rows_written: number; error_message: string | null }
/** Everything on the Social Analytics section; null when the person can't see it. */
export interface SocialData {
  accounts: SocialAccount[]; daily: SocialDaily[]; posts: SocialPost[]; postMetrics: SocialPostMetric[];
  responses: SocialResponse[]; leads: SocialLead[]; runs: SyncRun[];
}
export type SocialDailyInput = Omit<SocialDaily, 'id' | 'entered_by' | 'superseded' | 'created_at'>;
export type SocialPostInput = Pick<SocialPost, 'account_id' | 'posted_at' | 'post_type' | 'caption_excerpt' | 'permalink' | 'owner'> & { id?: string }
  & { metrics?: Partial<Pick<SocialPostMetric, 'views' | 'reach' | 'likes_reactions' | 'comments' | 'shares' | 'saves' | 'clicks'>> };
export type SocialResponseInput = Pick<SocialResponse, 'account_id' | 'channel' | 'received_at' | 'first_reply_at' | 'replied_by'>;
export type SocialLeadInput = Pick<SocialLead, 'date' | 'platform' | 'lead_name_or_company' | 'notes' | 'utm_source'>;

// --- Academy members (live from the Notion database "VA Academy Members") ---
export interface AcademyMember {
  id: string; name: string; email: string | null; phone: string | null;
  last_coaching: string | null; next_topic: string | null; notes: string | null;
  url: string | null; created_at: string | null;
}
/** Academy enrollees: columns B–M of the application form responses sheet, as shown there. row_numbers[i] is rows[i]'s row in the sheet. */
export interface EnrolleeSheet { headers: string[]; rows: string[][]; row_numbers: number[]; fetched_at: string }
export type EnrolleeStatus = 'APPROVED' | 'DECLINED' | 'DUPLICATE';
/** What happened when a status was set: the updated row, and for Approved whether they were added to the Academy members. */
export interface EnrolleeStatusResult { row: string[]; row_number?: number; member: { added: AcademyMember | null; existing: boolean; error?: string } }
export type AcademyMemberInput = Omit<AcademyMember, 'id' | 'url' | 'created_at'>;

export type InboxInput = Pick<InboxActivity, 'date' | 'mailbox' | 'label' | 'item_count'> & { note?: string | null; department_id?: string | null };

export interface Store {
  me: Profile;
  profiles: Profile[];
  departments: Department[];
  heads: DepartmentHead[];
  tasks: Task[];
  templates: TaskTemplate[];
  metrics: Metric[];
  targets: Target[];
  actuals: MetricActual[];
  reports: Report[];
  activity: Activity[];
  inbox: InboxActivity[];
  roleNames: RoleName[];
  calendarConnections: CalendarConnection[];
  calendarEvents: CalendarEvent[];
  social: SocialData | null;
}

export type NewTask = Pick<Task, 'department_id' | 'title'> & Partial<Pick<Task, 'notes' | 'assigned_to' | 'due_date' | 'metric_id' | 'metric_value' | 'metric_ask' | 'linked_task_id' | 'source_label'>>;
export type TaskPatch = Partial<Pick<Task, 'title' | 'notes' | 'assigned_to' | 'due_date' | 'metric_id' | 'metric_value' | 'metric_ask' | 'metric_reported' | 'source_label'>>;
export type ReportInput = Pick<Report, 'department_id' | 'type' | 'report_date' | 'done_today' | 'blockers' | 'next_steps'>;
export type MetricInput = Omit<Metric, 'id'> & { id?: string };
export type TemplateInput = Omit<TaskTemplate, 'id'> & { id?: string };
export type DepartmentInput = Omit<Department, 'id'> & { id?: string };

export interface Backend extends CampaignsApi {
  mode: 'demo' | 'live';
  currentUserId(): Promise<string | null>;
  onAuthChange(cb: () => void): () => void;
  signInWithEmail(email: string): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
  demoUsers?(): Profile[];
  demoSignIn?(userId: string): Promise<void>;
  demoRoleName?(p: Profile): string;

  load(): Promise<Store | null>;
  subscribe(cb: () => void): () => void;

  /** Returns the new task's id. */
  createTask(t: NewTask): Promise<string>;
  updateTask(id: string, patch: TaskPatch): Promise<void>;
  /** reported = the "how many" answer when ticking an ask-task as done. */
  setTaskStatus(id: string, status: TaskStatus, reported?: number): Promise<void>;
  deleteTask(id: string): Promise<void>;

  /** Admin only: set the manual value for a KPI on a day (on top of task contributions). */
  saveActual(metricId: string, date: string, value: number): Promise<void>;
  deleteActual(id: string): Promise<void>;
  saveReport(r: ReportInput): Promise<void>;

  saveMetric(m: MetricInput): Promise<void>;
  saveTarget(metricId: string, periodStart: string, periodEnd: string | null, value: number): Promise<void>;
  deleteTarget(id: string): Promise<void>;
  saveTemplate(t: TemplateInput): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
  saveDepartment(d: DepartmentInput): Promise<void>;

  inviteUser(email: string, fullName: string, departmentIds: string[], roleNameId?: string | null): Promise<void>;
  saveRoleName(r: RoleNameInput): Promise<void>;
  /** Google Calendar: returns the Google sign-in URL (demo mode connects instantly and returns null). */
  calendarConnect(returnTo: string): Promise<string | null>;
  /** Back from Google: saves the connection, only if the signed-in person started it. */
  calendarFinish(code: string, state: string): Promise<void>;
  calendarList(): Promise<CalendarChoice[]>;
  calendarChoose(calendarId: string): Promise<void>;
  /** Sync now: yourself, someone else (admin), or 'all' (admin). */
  calendarSync(userId?: string): Promise<void>;
  calendarDisconnect(userId?: string): Promise<void>;
  deleteRoleName(id: string): Promise<void>;
  saveInbox(rows: InboxInput[]): Promise<void>;
  deleteInbox(id: string): Promise<void>;
  setUserActive(userId: string, active: boolean): Promise<void>;
  /** Social Analytics: manual/CSV numbers (upsert by account, date and source), posts, response times, leads. */
  saveSocialDaily(rows: SocialDailyInput[]): Promise<void>;
  deleteSocialDaily(id: string): Promise<void>;
  saveSocialPost(p: SocialPostInput): Promise<void>;
  setPostOwner(postId: string, owner: string | null): Promise<void>;
  deleteSocialPost(id: string): Promise<void>;
  saveSocialResponse(r: SocialResponseInput): Promise<void>;
  deleteSocialResponse(id: string): Promise<void>;
  saveSocialLead(l: SocialLeadInput): Promise<void>;
  deleteSocialLead(id: string): Promise<void>;
  /** Admin only: fetch now (limited to once every 15 minutes), connect (returns the platform's sign-in URL) or disconnect. */
  socialRefresh(): Promise<void>;
  socialConnect(platform: SocialPlatform, returnTo: string): Promise<string | null>;
  socialDisconnect(platform: SocialPlatform): Promise<void>;
  updateSocialAccount(id: string, patch: Partial<Pick<SocialAccount, 'handle' | 'display_name'>>): Promise<void>;
  /** Lead Generation → Leads (Kern and the Lead Generation head only). `size` rows a page. */
  leads(q: LeadQuery, page: number, size?: number): Promise<LeadList>;
  leadCounts(): Promise<LeadCounts>;
  lead(id: string): Promise<{ lead: Lead; events: LeadEvent[] } | null>;
  leadWithEmail(email: string): Promise<Lead | null>;
  addLead(l: LeadFields): Promise<Lead>;
  /** Changes the leads with these ids, or every lead that matches a filter. Returns how many. */
  updateLeads(which: string[] | LeadQuery, patch: Partial<LeadFields>): Promise<number>;
  deleteLead(id: string): Promise<void>;
  logLead(id: string, entry: LeadLog): Promise<void>;
  deleteLeadEvent(id: string): Promise<void>;
  /** Every lead that matches, for the CSV. */
  exportLeads(q: LeadQuery): Promise<Lead[]>;
  /** The keys (see leadKey) of leads that are already here. */
  leadKeysTaken(keys: string[]): Promise<string[]>;
  /** Every row of the Notion lead tracker, column names first. The key is used for this read only and never saved. */
  notionLeads(key: string, progress: (read: number) => void): Promise<string[][]>;
  importLeads(rows: LeadImport[], progress: (done: number) => void): Promise<void>;
  /** Academy members from Notion (Kern and the Academy head only), and adding one (written to Notion). */
  academyMembers(): Promise<{ members: AcademyMember[]; topics: string[] }>;
  addAcademyMember(m: AcademyMemberInput): Promise<AcademyMember>;
  /** Changes some fields of a member (written to Notion); returns the member as saved. */
  updateAcademyMember(id: string, patch: Partial<AcademyMemberInput>): Promise<AcademyMember>;
  /** Academy enrollees from the Google Sheet (read only; Kern and the Academy head only). */
  academyEnrollees(): Promise<EnrolleeSheet>;
  /** Sets an enrollee's Status in the sheet (email and name must still match that row). Approved also adds them to the Academy members. */
  setEnrolleeStatus(rowNumber: number, status: EnrolleeStatus, expect: { email: string; name: string }): Promise<EnrolleeStatusResult>;
  /** Adds a new entry (columns B–M) below the last row of the enrollees sheet. Approved entries are also added to Members. */
  /** Human Resource → Birthdays, live from the Notion "Birthdays" database. Admins only. */
  birthdays(): Promise<Birthday[]>;
  addBirthday(b: BirthdayInput): Promise<Birthday>;
  updateBirthday(id: string, patch: Partial<BirthdayInput>): Promise<Birthday>;
  /**
   * Human Resource → Client Directory / Employee Directory, live from their Google Sheets (columns from the header row).
   * Admins only. Money and government-ID columns are left out on the server.
   */
  directory(which: DirectoryName): Promise<ClientSheet>;
  /** Changes one cell; `expect` is the row as the page showed it (nothing is written if the sheet changed). */
  updateDirectoryCell(which: DirectoryName, rowNumber: number, col: number, value: string, expect: string[], header: string): Promise<{ row: string[]; row_number: number }>;
  addDirectoryRow(which: DirectoryName, values: string[]): Promise<{ row: string[]; row_number: number }>;
  /** Adds a new field: a new column at the end of the sheet, titled `name` (money and ID fields are refused). */
  addDirectoryField(which: DirectoryName, name: string): Promise<{ header: string; column: string }>;
  addEnrollee(values: string[]): Promise<EnrolleeStatusResult & { row_number: number }>;
  /** VA Academy Lesson Plan: Carol's saved changes (status, owner, notes, asset link, edited content) and the lessons she added. Academy access only. */
  lessonPlan(): Promise<LessonRecord[]>;
  saveLesson(lessonId: string, patch: LessonPatch): Promise<LessonRecord>;
  addLesson(lessonId: string, lesson: CustomLesson): Promise<LessonRecord>;
  /** Applications tab (admin only): reads or changes something in the hiring app; hiringFile returns a file. */
  hiring<T>(r: import('./hiring').HiringRequest | FormData): Promise<T>;
  hiringFile(r: import('./hiring').HiringRequest): Promise<Blob>;
  setUserDepartments(userId: string, departmentIds: string[]): Promise<void>;
  updateProfile(userId: string, patch: Partial<Pick<Profile, 'full_name' | 'role' | 'role_name_id'>>): Promise<void>;
}
