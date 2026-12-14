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
}
export interface Target { id: string; metric_id: string; period_start: string; period_end: string | null; target_value: number; set_by: string | null; created_at: string }
/** task_id is set when the value came from finishing a KPI-linked task; null = admin's manual entry. */
export interface MetricActual { id: string; metric_id: string; date: string; value: number; entered_by: string | null; task_id: string | null; created_at: string }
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
}

export type NewTask = Pick<Task, 'department_id' | 'title'> & Partial<Pick<Task, 'notes' | 'assigned_to' | 'due_date' | 'metric_id' | 'metric_value' | 'metric_ask' | 'linked_task_id' | 'source_label'>>;
export type TaskPatch = Partial<Pick<Task, 'title' | 'notes' | 'assigned_to' | 'due_date' | 'metric_id' | 'metric_value' | 'metric_ask' | 'metric_reported' | 'source_label'>>;
export type ReportInput = Pick<Report, 'department_id' | 'type' | 'report_date' | 'done_today' | 'blockers' | 'next_steps'>;
export type MetricInput = Omit<Metric, 'id'> & { id?: string };
export type TemplateInput = Omit<TaskTemplate, 'id'> & { id?: string };
export type DepartmentInput = Omit<Department, 'id'> & { id?: string };

export interface Backend {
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
  calendarList(): Promise<CalendarChoice[]>;
  calendarChoose(calendarId: string): Promise<void>;
  /** Sync now: yourself, someone else (admin), or 'all' (admin). */
  calendarSync(userId?: string): Promise<void>;
  calendarDisconnect(userId?: string): Promise<void>;
  deleteRoleName(id: string): Promise<void>;
  saveInbox(rows: InboxInput[]): Promise<void>;
  deleteInbox(id: string): Promise<void>;
  setUserActive(userId: string, active: boolean): Promise<void>;
  setUserDepartments(userId: string, departmentIds: string[]): Promise<void>;
  updateProfile(userId: string, patch: Partial<Pick<Profile, 'full_name' | 'role' | 'role_name_id'>>): Promise<void>;
}
