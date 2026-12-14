# Remote Army Internal Team

The internal team dashboard, hosted at dashboard.remotearmyph.com.

A dashboard where the admin (Kern) sees every Remote Army department's tasks, KPIs and daily reports in one place, and each department head signs in to manage only the departments they head.

- **Frontend:** React + Vite, built as a static site (free on Cloudflare Pages).
- **Backend:** Supabase (free tier): Postgres, sign-in (email magic link + Google), row-level security, a daily cron job, and one Edge Function for invites.
- **Access is enforced in the database**, not just hidden in the UI. A head's browser can only read or write the rows of departments they head.

## Try it now (demo mode)

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no Supabase keys set, the app runs in **demo mode** with sample data saved in your browser. Pick Kern, Kai, Carol or Mark to see what each person sees.

---

## Setup (about 30 minutes)

### 1. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com) and create a free project. Pick the **Southeast Asia (Singapore)** region.
2. Open **SQL Editor** and run each file in `supabase/migrations/` in order, pasting each file's contents:
   1. `0001_schema.sql`: tables, access rules, triggers.
   2. `0002_supabase_cron_realtime.sql`: the 5:00 AM Manila daily-task job and live updates.
   3. `0003_seed.sql`: the three departments (Marketing, Academy, Lead Generation — which includes email outreach) and editable starter KPIs.
   4. `0004_handoffs_inbox_owner_tags.sql`: hand-off tasks, shared-inbox counts by Gmail label, and owner tags (additive).
   5. `0005_addon_seed.sql`: suggested staff KPIs and starter recurring tasks (added paused, only where nothing matching exists).
   6. `0006_role_names.sql`: role names you create in the dashboard (starts with "Admin" and "Department head").
   7. `0007_calendar_sync.sql`: mandatory Google Calendar sync for department heads.
3. Go to **Project Settings → API**. Copy the **Project URL** and the **anon public** key. Never copy the `service_role` key into this repo or the hosting settings.

### 2. Sign-in settings

In **Authentication → Sign In / Providers** (names may differ slightly):

- **Allow new users to sign up: OFF.** Only people you invite can get in.
- **Email:** on (this sends the magic links).
- **Google** (optional): create an OAuth client in Google Cloud Console (APIs & Services → Credentials → OAuth client ID → Web application). Add the redirect URI that Supabase shows (`https://<project>.supabase.co/auth/v1/callback`), then paste the client ID and secret into Supabase.

In **Authentication → URL Configuration**:

- **Site URL:** `https://dashboard.remotearmyph.com`
- **Redirect URLs:** add `https://dashboard.remotearmyph.com`, your `https://<name>.pages.dev` URL and `http://localhost:5173`.

> Supabase's built-in email sender only allows a few emails per hour. For day-to-day sign-ins, set up custom SMTP under **Authentication → Emails → SMTP** using a free sender such as Brevo or Resend, with a `remotearmyph.com` address.

### 3. Deploy the invite function

This function invites and deactivates users. It holds the service key on Supabase's servers, so the key never reaches the browser.

```bash
npx supabase login
npx supabase functions deploy admin-users --project-ref <your-project-ref>
```

(The project ref is the `xxxx` in `https://xxxx.supabase.co`. Supabase supplies the function's keys automatically, so you don't set any.)

### 3b. Set up Google Calendar sync (required for department heads)

Heads can't use the dashboard until they connect a Google Calendar, so do this before inviting them.

1. In [Google Cloud Console](https://console.cloud.google.com/), use the same project as Google sign-in (or create one):
   - **APIs & Services → Library**: enable **Google Calendar API**.
   - **OAuth consent screen**: if everyone uses a `remotearmyph.com` Google Workspace account, choose **Internal**, which means no Google review and no warnings. Otherwise choose **External** and set the publishing status to **In production**. While an External app is still in *Testing*, Google cancels access every 7 days and everyone has to reconnect weekly.
   - Add the scopes `…/auth/calendar.events` and `…/auth/calendar.readonly`.
   - **Credentials → Create OAuth client ID → Web application.** Authorised redirect URI: `https://<project>.supabase.co/functions/v1/calendar`.
2. Store the secrets in Supabase and deploy the function. The two random values can be anything long, e.g. from `openssl rand -hex 32`:
   ```bash
   npx supabase secrets set --project-ref <ref> GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… CALENDAR_STATE_SECRET=<random> CRON_SECRET=<random> APP_URL=https://dashboard.remotearmyph.com
   npx supabase functions deploy calendar --project-ref <ref> --no-verify-jwt
   ```
   (`--no-verify-jwt` is needed because Google's redirect back has no dashboard login. The function checks the login itself for everything else.)
3. Sync everyone every 15 minutes. In the **SQL Editor**, enable `pg_net` (Database → Extensions), then run, with your values:
   ```sql
   select cron.schedule('calendar-sync', '*/15 * * * *', $$
     select net.http_post(
       url := 'https://<project>.supabase.co/functions/v1/calendar',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
       body := '{"action":"sync_all"}'::jsonb)
   $$);
   ```
   Each person's calendar also syncs when they open the dashboard, and there's a **Sync now** button.

### 3c. Social Analytics (Marketing tab)

The section works straight away in **manual mode**: Kern or the Marketing head types weekly numbers or uploads each platform's CSV export. Connect each platform's free official API when access is approved. API numbers then replace the hand-entered ones for the same days. Tokens are stored only as Supabase secrets or in a server-only table. They are never sent to the browser.

1. **Facebook + Instagram (Meta Graph API v27.0)**
   - At [developers.facebook.com](https://developers.facebook.com/) create a *Business* app. Add **Facebook Login for Business** and the **Instagram Graph API**.
   - Permissions: `pages_show_list`, `pages_read_engagement`, `read_insights`, `instagram_basic`, `instagram_manage_insights`, `business_management`.
   - In Graph API Explorer, generate a **long-lived Page access token** for the **Remote Army** Page only (not the GMC Back Office page). Page tokens from a long-lived user token don't expire. Note the Page ID and the linked Instagram business account ID (`GET /<page-id>?fields=instagram_business_account`).
2. **LinkedIn company page**: at [linkedin.com/developers](https://www.linkedin.com/developers/) create an app linked to the Remote Army page and request the **Community Management API** (approval can take weeks). Redirect URL: `https://<project>.supabase.co/functions/v1/social`. When it's approved, press **Connect** next to LinkedIn in People & setup.
3. **TikTok**: at [developers.tiktok.com](https://developers.tiktok.com/) create an app with **Login Kit** and the scopes `user.info.basic`, `user.info.stats`, `video.list`. Redirect URI: `https://<project>.supabase.co/functions/v1/social`. When it's approved, press **Connect**. This uses the free Display API: followers and per-video views, likes, comments and shares. Reach and profile views aren't available, so they show "—". The TikTok Business API names couldn't be checked against its docs, so it isn't used.
4. Set the secrets and deploy (`CRON_SECRET` and `APP_URL` are the same as for the calendar):
   ```bash
   npx supabase secrets set --project-ref <ref> SOCIAL_STATE_SECRET=<random> META_PAGE_ACCESS_TOKEN=… META_PAGE_ID=… META_IG_USER_ID=… LINKEDIN_CLIENT_ID=… LINKEDIN_CLIENT_SECRET=… LINKEDIN_ORG_ID=… TIKTOK_CLIENT_KEY=… TIKTOK_CLIENT_SECRET=…
   npx supabase functions deploy social --project-ref <ref> --no-verify-jwt
   ```
   Leave out any platform that isn't ready. It is skipped and stays in manual mode.
5. Sync daily at 6:00 AM Manila time (22:00 UTC). Each run re-reads the last 7 days, because platforms finalise numbers 24–48 hours late. In the **SQL Editor**:
   ```sql
   select cron.schedule('social-sync', '0 22 * * *', $$
     select net.http_post(
       url := 'https://<project>.supabase.co/functions/v1/social',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
       body := '{"action":"sync_all"}'::jsonb)
   $$);
   ```
   Kern also has a **Refresh now** button (at most once every 15 minutes).
6. **Leads from social**: use UTM links in bios and posts so website inquiries can be traced, e.g. `https://remotearmyph.com/?utm_source=linkedin&utm_medium=social&utm_campaign=kern_personal`. Kern's personal LinkedIn can't be read by any API, so leads from it are logged by hand as *LinkedIn (Kern's personal)*.

### 4. Make Kern the admin

1. In Supabase go to **Authentication → Users → Invite user** and enter Kern's email. Click the link in the email.
2. In **SQL Editor**, run:
   ```sql
   update public.profiles set role = 'admin', full_name = 'Kern Muñoz' where email = 'kern@your-domain';
   ```
3. From then on, invite everyone else from the dashboard's **People & setup** tab.

### 5. Host it and point the subdomain at it

1. Put this folder in a GitHub repository (`.env` files are already git-ignored).
2. In Cloudflare go to **Workers & Pages → Create → Pages → Connect to Git** and pick the repo.
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (from step 1.3).
3. After the first deploy, go to **Custom domains → Set up a domain** and enter `dashboard.remotearmyph.com`.
   - If remotearmyph.com's DNS is **not** on Cloudflare, add this record wherever the DNS is managed (e.g. your registrar or host's cPanel):

     | Type  | Name        | Value                    |
     |-------|-------------|--------------------------|
     | CNAME | `dashboard` | `<your-project>.pages.dev` |

   Cloudflare verifies the record and issues the HTTPS certificate automatically.

Netlify works the same way if you prefer it: same build command and output folder, and `public/_redirects` is already included.

For local development against the real backend, copy `.env.example` to `.env.local` and fill in the two values.

---

## Everyday use

| Task | Where |
|---|---|
| Invite someone | **People & setup → Invite someone.** Pick their role and department(s). One person can head several departments. |
| Create or rename roles | **People & setup → Roles.** Name roles however you like (e.g. Founder, Team Lead, Head Coach). Each role gives either **Full access** (every department, people and setup) or **Own departments only**. Everyone with a role gets its access. A role still assigned to someone can't be deleted, and the dashboard always keeps at least one active person with full access. |
| Change someone's role or departments, or deactivate them | **People & setup → Manage** next to the person. Deactivating signs them out and blocks sign-in. Their history stays. |
| Add or rename a department | **People & setup → Departments.** It appears as a new tab with no KPIs; add them from the tab. |
| Add or edit KPIs and targets | On a department tab, click **Edit KPIs & targets** (admin only). A target applies from its start date until you set a new one, so past weeks keep the target they had. |
| How KPIs update | **Heads never type KPI numbers.** Kern links a task or daily recurring task to a KPI with an amount (e.g. "Add 15 new leads" → **+15 New leads added**). When a head ticks that task, the amount is added; unticking removes it. Click **Details** on any KPI card to see each task that counted, who finished it and when. |
| Numbers that vary (e.g. emails sent) | When linking a task to a KPI, choose **Ask how many when ticked** instead of a fixed amount. The head types the number as they tick it (e.g. 47 emails). You can add a suggested amount. Heads can't change the number afterwards without unticking; you can correct it in the task's edit window. |
| Enter a KPI value yourself | Admin only: **Details · Enter** on a KPI card, for numbers that don't come from a task (e.g. reply rate). Each KPI's **Combine entries** setting decides how values roll up: add up (e.g. leads), average (e.g. reply rate) or latest (e.g. tracker % complete). |
| Daily recurring tasks | On a department tab, use **Daily recurring tasks → + Add** (admin only). Each runs every day, Mon–Fri, or on picked days, and is created at 5:00 AM Manila. Each template creates only one task per day. |
| Tasks | **Start** records the start time. Ticking the box records the finish time and who finished it. Duration is calculated automatically. Heads can add and edit tasks in their departments. Only the admin can delete them. |
| Reports | Heads submit the **Daily** report (done today / blockers / plan for tomorrow). The **Weekly** view is calculated from tasks and KPIs, with optional weekly notes. Use the date arrows or *Report history* to look back. |

All times are shown in Asia/Manila time and stored in UTC.

## Add-on (5 Dec 2026): hand-offs, shared inbox, owner tags

Scope: Marketing, Academy and Lead Generation (which includes email outreach), plus the shared hello@ and support@ inboxes. No finance, payroll, invoicing or accounting data is connected, and the accounting inbox is not used. (The AI-assistant features from the add-on brief were removed at Kern's request.)

- **Hand-offs.** When one person's work feeds another's, Kern can add two linked tasks with different owners (**+ Hand-off** when adding a task), or link two recurring tasks (*Hand-off with* in the recurring task editor). Each day both sides are created and linked, and each side is tracked separately. Each task shows its partner, e.g. "⇄ Kern: Approve this week's reel ✓".
- **Shared inbox counts.** Until Gmail is connected, Kern enters or imports counts by Gmail label (**Shared inbox → Enter counts**, or paste `date,mailbox,label,count[,department]`). `Staff-MG` (initials) and `Assigned/Carol` name the person who handled the mail.
- **Calendar owner tags.** A task whose title starts with an owner tag, e.g. `[Carol] Mock interview batch 3`, is assigned to that person automatically. A task's optional **Source** field records where it came from (e.g. `support@ · Assigned/Carol` or `Calendar · Academy – Carol`). Reading the support@ calendars and Gmail labels automatically needs a Google integration, which is not built yet.
- **Suggested KPIs and starter recurring tasks** from the brief were added where nothing similar existed. The tasks are paused and unassigned: give each one an owner, then tick *Active*.

Suggested support@ conventions (set up in Google, not in this app): secondary calendars *Academy – Carol* and *Marketing – Kai*, each with a fixed colour. Event titles start with the owner tag, and the owner's personal email is added as a guest. Gmail labels *Assigned/Carol* and *Assigned/Kai*, with filters for obvious routing.

## Google Calendar sync (mandatory for department heads)

- **Connecting is required.** After signing in, a department head sees only a "Connect your Google Calendar" screen. They sign in to Google, then choose which calendar is theirs. That can be a calendar inside the shared support@ account, e.g. "Academy – Carol", as long as they can add events to it. Admins (full access) are never blocked; connecting is optional for them.
- **The database enforces it.** Without a working connection, a head's login can't read or change any department data. If someone removes the dashboard's access in their Google account, or it expires, they're asked to reconnect.
- **Calendar → dashboard.** Events from yesterday to two weeks ahead are copied in and shown on the department tab ("Calendar · next 7 days"). An event titled with an owner tag, e.g. `[Carol] Mock interview batch 4`, becomes a task, once, assigned by the tag and due on the event's date. Moving the event moves the task's due date. Only events created on that calendar count: invites from other people's calendars are shown but never become tasks. A head's tags only create tasks in departments they head; an admin's tags can create them in any department.
- **Dashboard → calendar.** Each person's tasks with a due date appear on their chosen calendar as all-day items, "☐ Task title". Ticking the task changes the item to "✅ Task title". Deleting or reassigning a task removes it from their calendar. Items deleted in Google come back on the next sync.
- **Privacy.** Events marked private in Google show only as "Busy" and never become tasks. Only the person and admins can see someone's events. Google access tokens are stored where the app can't read them, not even admins.
- **Managing it.** The **Calendar** button in the header shows your connection, lets you change calendar, sync now or disconnect. In **People & setup**, Kern sees everyone's calendar status and can **Reset calendar** for a person to make them reconnect. The Overview flags departments whose head hasn't connected.

## How access works

- `profiles.role` is the access level, `admin` or `head`, and always follows the person's role name (`role_names.access`). `department_heads` lists who heads which department. A department can have several heads and a person can head several departments.
- Every table has row-level security. Heads can read and write only rows belonging to their departments. Only the admin can change KPIs, targets, KPI values, templates, departments and people.
- KPI values from tasks are written by a database trigger when a KPI-linked task is ticked (and removed when it's unticked), so heads can't inflate a KPI. They also can't link their own tasks to a KPI or change a task's amount.
- Database triggers fill in `created_by`, `started_at`, `completed_at`, `completed_by`, `entered_by` and `set_by` from the signed-in user. The browser cannot fake who did something or when.
- The **activity log** is written only by database triggers. Kern sees all of it. Heads see entries for their own departments.
- `npm test` runs both test suites. `npm run test:db` runs 103 checks against the real migrations in an in-memory Postgres. `npm run test:calendar` runs 24 checks of the calendar sync against a fake Google Calendar. They cover heads being unable to read other departments, forged completer values being ignored, and the daily job never duplicating tasks.

## Free-tier notes

- **Supabase** pauses free projects after a period of inactivity, so check their current terms. Normal daily use keeps it active. If the project was paused and missed the 5:00 AM job, the app creates today's recurring tasks the next time anyone opens it.
- **Appearance** (header button): each person can pick a background picture (e.g. their desktop wallpaper), a transparency level, and turn interface sounds on or off with a volume control (a soft click on buttons and tabs, a chime when a task is ticked off). It's saved only in their browser. Dark pictures are lightened automatically so text stays readable.
- **Cloudflare Pages** allows commercial use on its free plan. Vercel's free Hobby plan does not, which is why it isn't used here.
- The dashboard loads open tasks plus the last 180 days of completed tasks, KPI entries and reports. Older data stays in the database.

## Differences from the handoff spec

- `departments.head_user_id` became a `department_heads` table. This supports one person heading several departments and also several heads for one department.
- `targets.period_end` can be empty, meaning "until replaced", so a weekly target is set once instead of every week.
- `metrics.aggregation` (add up / average / latest) was added, so rate KPIs like reply rate aren't summed.
- Tasks and recurring templates have `metric_id`, `metric_value` and `metric_ask` (the KPI link; tasks also store `metric_reported`, the number given when ticked), and `metric_actuals.task_id` records which finished task each KPI value came from.
- Lead Generation and Email Outreach are one department, **Lead Generation** (headed by Mark), with the KPIs and tasks of both.
- Tasks have a `for_date` column. With a unique index on (template, day), each recurring task is created only once per day.

## Still needed from Kern (Social Analytics)

- Meta app with a Remote Army Page token; LinkedIn Community Management API approval; TikTok app approval.
- Whether to add a "How did you hear about us?" field to the inquiry form on remotearmyph.com. The website hasn't been touched.
- Response time comes only from the log of replies for now. The Meta inbox APIs need extra permissions.

## Still needed from Kern (add-on)

- Sign-in emails for staff.
- Targets for the new suggested KPIs, and owners for the paused starter recurring tasks.

## Still needed from Kern

- Sign-in emails for Kai Ann Calantog, Carol De Jesus and Mark Garcia (invite them from the app).
- Real targets for each KPI. Only "Content published: 3 per week" is pre-filled. The rest show "no target" until set.
- The daily recurring tasks for each head.
- Whether "15 new leads every Monday" still applies. If so, add it as a target on *New leads added*.
- Whether anyone else should be admin (People & setup → Manage → Role).

## Project layout

```
supabase/migrations/      database schema, access rules, cron, seed data
supabase/functions/       admin-users (invite / deactivate), calendar (Google sync), social (Social Analytics sync)
src/lib/                  data layer (supabaseBackend.ts, demoBackend.ts), KPI maths, Manila time helpers
src/components/           Overview, DepartmentView, Kpis, Tasks, Reports, Templates, Settings, Login
src/styles.css            brand colours and liquid-glass styles
tests/db.test.mjs         database access and trigger tests
tests/*-sync.test.ts      calendar and social sync tests with fake APIs
```
