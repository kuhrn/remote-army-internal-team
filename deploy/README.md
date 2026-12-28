# Running the dashboard and the hiring app together

One server runs both apps. A web server (Caddy) is the only part open to the internet; it handles HTTPS by itself.

| Address | What it is | Data |
|---|---|---|
| dashboard.remotearmyph.com | Internal team dashboard (this repo) | PostgreSQL, self-hosted Supabase |
| hiring.remotearmyph.com | Careers page, application form and privacy notice (`src/careers`), with the hiring app behind them (`apps/hiring`) | MySQL, plus applicants' uploads |

The dashboard's **Applications** tab (admins only) is the whole hiring workspace: applicants, stages and emails, email settings, team and activity. The two apps talk inside the server with a shared token. The hiring app keeps the data and the rules; dashboard admins use it with their dashboard login and get a hiring account under the same email on their first visit. The separate hiring login still works.

`apps/hiring` is a copy of `markjandoc05/RA-Hiring-Dashboard` at commit `558684e` (17 December 2026), plus the private connection for the dashboard (`WorkspaceController`, `DashboardActor`). Its public pages were replaced by `src/careers`, which gets the questions and privacy notice from `/form-api/form` and sends applications to `/form-api/apply`. To change a question or the notice, edit `apps/hiring/config/`. To work on the pages, run `npm run dev` with the local setup running and open `/careers`. Changes made in one place don't reach the other by themselves.

## On your own computer

Needs Docker, Node 22+, and for the hiring tests PHP 8.2+ and Composer.

```bash
deploy/setup.sh local            # once: makes deploy/.env with fresh keys
deploy/up.sh                     # start or update
deploy/local/sample-data.sh      # made-up people, tasks and applicants
deploy/test.sh e2e               # every test, plus a check of the running system
```

Dashboard http://localhost:8080 (sign in as `kern@remotearmy.test`), hiring http://localhost:8081, and every email at http://localhost:8025. Nothing is sent to real people. For a hiring login: `deploy/make-hiring-admin.sh you@remotearmy.test "Your Name"`.

Stop with `docker compose -p remote-army-local stop`. For a quick look without Docker, `npm run dev` still runs the demo.

Google sign-in, Google Calendar, Notion, Google Sheets and the social platforms need real keys, so they are tried on Staging, not locally.

## On Hostinger

Do Staging first, then the same steps for Live. Each needs its own KVM 2 with Ubuntu 24.04. Don't use a server that already hosts something (for example Dokploy): both would want ports 80 and 443.

1. **DNS:** point both addresses at the server's IP (A records). Staging: `staging.remotearmyph.com` and `hiring-staging.remotearmyph.com`.
2. **Server:** add your SSH key in Hostinger, copy the project to `/opt/remote-army`, then as root:
   ```bash
   cd /opt/remote-army
   deploy/server-install.sh
   deploy/setup.sh server dashboard.remotearmyph.com hiring.remotearmyph.com
   ```
3. **Settings:** in `deploy/.env` fill in `SMTP_PASS` (Resend API key; verify the domain in Resend first), `HIRING_MAIL_PASSWORD` (Gmail app password of support@), and the Google values with `GOOGLE_SIGN_IN=true`. Google redirect addresses:
   - `https://<dashboard address>/auth/v1/callback`
   - `https://<dashboard address>/functions/v1/calendar`

   Put the Notion, Google Sheets and social keys in `deploy/connections.env`, using the names in the main README (sections 3c to 3g). On Staging use copies of the lists.
4. **Save a copy of `deploy/.env` in the password manager.** Backups can't be opened without it.
5. **Start and create the first logins:**
   ```bash
   deploy/up.sh
   deploy/make-admin.sh kern@remotearmyph.com "Kern Muñoz"
   deploy/make-hiring-admin.sh you@remotearmyph.com "Your Name"
   deploy/health.sh
   ```
6. **Backups and alerts:** set up an rclone remote (Cloudflare R2) and put it in `BACKUP_REMOTE`; put an UptimeRobot heartbeat address in `HEALTH_PING_URL`. Also add an ordinary UptimeRobot check on both websites.
7. **Before going live:** restore a Live backup onto Staging with `BACKUP_PASSPHRASE=<Live's> deploy/restore.sh <file>` and look around.

**Updating:** take a backup (`deploy/backup.sh`), get the new code, run `deploy/up.sh`. New files in `supabase/migrations` and the hiring app's migrations are applied automatically, once each. Try it on Staging first.

## Moving the existing applicants in

The copy starts empty. Real applicants stay where they are until someone deliberately moves them: database, uploads and `APP_KEY` together, after a backup.

## Which script does what

| Script | Does |
|---|---|
| `server-install.sh` | Prepares a new server: Docker, firewall, security updates, nightly backup, health check |
| `setup.sh` | Makes the settings file with fresh keys; never overwrites one |
| `up.sh` | Builds, starts or updates everything |
| `backup.sh` | One encrypted file with both databases and the uploads; keeps 30 days |
| `restore.sh` | Replaces all data with a backup, after you type RESTORE |
| `health.sh` | Lists what works and what doesn't |
| `make-admin.sh`, `make-hiring-admin.sh` | First logins |
| `test.sh` | Every test for both apps |
