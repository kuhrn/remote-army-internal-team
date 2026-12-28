# Remote Army PH Hiring deployment guide

This is a Laravel 12 application prepared for a Dokploy deployment on the Hostinger VPS. Dokploy builds the repository's `main` branch with the included multi-stage `Dockerfile`; the application container listens on HTTP port `8080`. Laravel's public document root is `/var/www/html/public`.

Set the production URL before deployment; the placeholder is `https://your-hiring-domain.example`. This guide does not change DNS, create a VPS service, or add production secrets.

## Docker architecture

The image has three stages:

1. `frontend`: Node 22 installs the locked npm dependencies with `npm ci` and builds Vite assets.
2. `vendor`: Composer installs the locked production PHP dependencies with `--no-dev` and an optimized autoloader.
3. `runtime`: PHP 8.4 Apache on Debian Bookworm enables `mbstring`, `pdo_mysql`, `dom`, and OPcache, serves Laravel from `public/`, and exposes only port `8080`.

The runtime image does not contain `.env`, `node_modules`, development dependencies, tests, local SQLite files, logs, or the optional demo applicant fixture. `docker/entrypoint.sh` requires `APP_KEY` from Dokploy and creates the config, route, and view caches after Dokploy has injected the runtime environment. It deliberately does not run migrations.

`package.json` does not declare a Node engine requirement. The Docker build standardizes Node 22, which is compatible with the current Vite 6 dependency range. Composer requires PHP `^8.2`; PHP 8.4 is therefore used for the production image.

The health check calls Laravel's existing `/up` endpoint. The container is healthy only after the HTTP process can answer that endpoint.

## Required Dokploy setup

Use these values when creating the initial deployment:

1. Create a Dokploy project, for example `Remote Army PH`.
2. Add a separate MySQL service with a persistent volume. MySQL must not run inside the Laravel application container. Use the internal Dokploy service hostname as `DB_HOST`; do not use `localhost` or `127.0.0.1`.
3. Add a GitHub application using the private repository `markjandoc05/RA-Hiring-Dashboard`, branch `main`, and Dockerfile deployment.
4. Set the application container port to `8080`. Do not configure a second web server inside the image.
5. Configure the application health check as `GET /up` on port `8080` (or rely on the Dockerfile health check if Dokploy uses it automatically).
6. Configure the domain target as `your-hiring-domain.example` in Dokploy. TLS should be enabled by Dokploy once the DNS record points to the VPS.

The application and MySQL services must be on the same Dokploy network. The exact internal MySQL hostname is deployment-specific and must be copied from the created service rather than guessed.

## Production environment variables

Add the following in Dokploy's runtime environment configuration. Values shown blank are secrets or deployment-specific values and must be filled in by the deployment owner:

```dotenv
APP_NAME="Remote Army PH"
APP_ENV=production
APP_KEY=
APP_DEBUG=false
APP_URL=https://your-hiring-domain.example
FRONTEND_URL=https://your-hiring-domain.example
APP_TIMEZONE=Asia/Manila
TRUSTED_PROXIES=REMOTE_ADDR
PRIVACY_NOTICE_VERSION=2026-12-application-v3

LOG_CHANNEL=stderr
LOG_LEVEL=warning

DB_CONNECTION=mysql
DB_HOST=
DB_PORT=3306
DB_DATABASE=
DB_USERNAME=
DB_PASSWORD=
DB_TIMEZONE=+08:00
DB_CHARSET=utf8mb4
DB_COLLATION=utf8mb4_unicode_ci

SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=false
SESSION_SECURE_COOKIE=true
SESSION_HTTP_ONLY=true
SESSION_SAME_SITE=lax

ADMIN_NAME=
ADMIN_EMAIL=
ADMIN_PASSWORD=
ADMIN_ROLE=developer
INITIAL_DEVELOPER_EMAIL=markjandoc@gmail.com

BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
QUEUE_CONNECTION=sync
CACHE_STORE=database
```

Generate an application key once, outside the image, with `php artisan key:generate --show`, then store the result as the Dokploy `APP_KEY` secret. Do not regenerate it during a rebuild or after encrypted data exists.

`TRUSTED_PROXIES=REMOTE_ADDR` trusts the immediate reverse-proxy address used by the container. Do not put a guessed or hardcoded public proxy IP in source control. If the final Dokploy topology documents a different trusted-proxy requirement, set that runtime value deliberately.

## First deployment sequence

1. Create the MySQL service and persistent volume.
2. Add the Dokploy environment variables and secrets.
3. Deploy the image from `main` and wait for the `/up` health check to pass.
4. Open the Dokploy terminal for the running application container and run the migrations manually:

   ```bash
   php artisan migrate --force
   ```

5. Assign the initial Developer deliberately:

   ```bash
   php artisan db:seed --class=InitialDeveloperSeeder --force
   ```

   `InitialDeveloperSeeder` reads `INITIAL_DEVELOPER_EMAIL` and promotes an existing matching account without resetting its password. If the account does not exist, set `ADMIN_EMAIL` to the same email and provide `ADMIN_NAME` and `ADMIN_PASSWORD`; the seeder creates the Developer with `must_change_password=true`. Remove `ADMIN_PASSWORD` from the runtime environment after controlled provisioning if it is not needed again.

6. Confirm the public application, application submission, duplicate-email response, privacy consent, marketing consent, admin login, applicant search/filtering, status updates, notes, and logout.

## User management deployment

The user-management migrations add defaulted access fields to `users`, remove the legacy `deleted_at` column, and make user references in applicant notes and activity logs safe for permanent deletion. Existing applicant notes and audit records are preserved with author/actor name snapshots. Apply the migrations in the running application container after the new image is healthy:

```bash
cd /var/www/html
php artisan migrate --force
```

The initial Developer setup is idempotent and safe to repeat:

```bash
php artisan db:seed --class=InitialDeveloperSeeder --force
```

It uses `INITIAL_DEVELOPER_EMAIL` (default `markjandoc@gmail.com`). If that account exists, it only sets `role=developer` and `status=active`; it does not reset the password or create a duplicate. If it does not exist, `ADMIN_EMAIL` must match the configured initial Developer email and the controlled `ADMIN_NAME` and `ADMIN_PASSWORD` secrets must be present. Never put the password in source control or a command-line argument.

Confirm the account without printing credentials:

```bash
php artisan tinker --execute='dump(App\\Models\\User::where("email", config("application.initial_developer_email"))->first(["email", "role", "status", "must_change_password"])?->toArray());'
```

Then refresh production caches:

```bash
php artisan optimize:clear
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

Developer-only user deletion permanently removes one account at a time, while preserving operational history and making the deleted email reusable. Never run `migrate:fresh` or another destructive database command against production.

## Recruitment launch operations

- Applicant receipt email is implemented with Laravel Mail and is disabled by default with `APPLICATION_RECEIPT_EMAIL_ENABLED=false`. To enable it, configure `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SCHEME=tls`, `MAIL_FROM_ADDRESS`, and `MAIL_FROM_NAME` in Dokploy, verify delivery, then set the feature flag to `true` and redeploy. Mail delivery failures are logged without exposing applicant answers and do not roll back a saved application. The combined setup (`deploy/compose.yml`) turns it on.
- The authenticated Applications page provides search, status filtering, pagination, and a streamed CSV export. Exported data excludes passwords, sessions, and internal notes, and protects spreadsheet formula-like values. Treat downloaded exports as personal data and store or share them only through approved channels.
- Status history is not a separate table in this release; the current status is stored on `applicants` and internal notes provide review context. Add a history timeline only after the workflow and retention requirements are approved.
- There is no automatic applicant deletion. The retention schedule is still a business/legal decision; document the approved period and deletion process before implementing an automated retention job.

## Production smoke test

After each first deployment or migration, verify the following from the public URL and authenticated admin workspace:

1. `GET /up` returns HTTP 200 over HTTPS.
2. `/apply` loads at mobile and desktop widths, and a real test submission receives a reference number and appears in Applications.
3. Repeating the submission with the same normalized email gives a friendly duplicate message without revealing the existing application.
4. Admin login, database-backed sessions, dashboard counts, search, status update, internal notes, CSV export, and logout all work.
5. If receipt email is enabled, confirm one delivery and confirm a mail failure still leaves the applicant saved.

Do not use `migrate:fresh` or seed demo applicants against production. Before applying any future migration, take and verify a MySQL backup of the persistent database volume.

The entrypoint caches configuration, routes, and views on every container start after runtime variables are available. Do not run `config:cache` in the Docker build and do not place production values in the image.

Never run `php artisan migrate:fresh`, `migrate:refresh`, or any destructive database command against the production MySQL service. Migrations are intentionally not automatic so the first schema change can be reviewed and backed up.

## DNS to configure later

No DNS change has been made as part of this preparation. When the Dokploy service is ready, add the following record at the DNS provider:

| Type | Host/name | Value | TTL |
| --- | --- | --- | --- |
| A | `<hiring-subdomain>` | `<VPS_PUBLIC_IP>` | Automatic/default |

The expected hostname is `your-hiring-domain.example`. Replace `<VPS_PUBLIC_IP>` with the actual Hostinger VPS public IPv4 address. Do not use a private container address or the MySQL service address.

## Deployments, auto-deploy, and rollback

The intended deployment source is GitHub `main`. After the initial deployment is verified, enable Dokploy's GitHub webhook/integration for pushes to `main` so each approved push creates a new application revision. Do not bypass the repository branch or use a force push.

To roll back, select the previous known-good application revision in Dokploy and redeploy it. Keep the MySQL persistent volume. Application image rollback does not roll back database migrations; any migration reversal requires a separately reviewed, non-destructive recovery plan and a verified backup.

## Hostinger and runtime notes

- This deployment uses the VPS/Dokploy path. Do not configure the old Hostinger Web App deployment for this application.
- The container serves Laravel from `public/`; Dokploy routes the domain to port `8080`.
- `storage/` and `bootstrap/cache/` are created and made writable for `www-data` in the image. The image does not use `chmod 777`.
- Application uploads are private. Do not use `php artisan storage:link` for applicant files.
- HTTPS is terminated upstream by Dokploy; `APP_URL`, `FRONTEND_URL`, and secure cookies are configured for HTTPS.
- Database-backed sessions require the existing `sessions` migration to be applied before admin login is used.
- Use Hostinger/Dokploy MySQL backups or periodic exports, and verify a backup before significant schema changes.

## Local verification performed

The local environment has verified `composer validate --no-check-publish`, `composer check-platform-reqs --no-dev`, `npm run build`, route/view caching, the production-style configuration values, HTTP smoke routes, and the Laravel test suite (27 tests, 222 assertions). The local PHP runtime has `pdo_mysql` enabled.

The Docker client is not installed in the current local environment, so a local `docker build` could not be run here. Dokploy must perform the first image build. No production MySQL, VPS, Dokploy project, or DNS endpoint was contacted or modified during preparation.

## Privacy values requiring business confirmation

The technical consent fields are implemented, but the following values remain `REQUIRES BUSINESS CONFIRMATION` in `config/privacy.php` and must not be invented in deployment configuration:

- legal Personal Information Controller/business identity;
- privacy contact name or role;
- privacy email/contact method;
- final retention schedule;
- final service-provider/data-recipient categories;
- final published Privacy Notice URL;
- approved notice version.

## Remote Army PH hiring update

Apply the new hiring-fields migration before serving the rebranded app. Set `APP_NAME="Remote Army PH"` and `PRIVACY_NOTICE_VERSION=2026-12-application-v3`. Choose the hiring domain and set `APP_URL` and `FRONTEND_URL` to that URL. Historical reference numbers and consent records remain intact; new references use `RA-YYYY-NNNNN`.

## Hiring attachments

The container PHP configuration permits 10 MB per uploaded file and a 35 MB total request. Configure the reverse proxy request limit to at least 35 MB. Mount persistent storage at `/var/www/html/storage/app/private`; include it in backups with the database. This directory must not be publicly served or linked into `public/`. Downloads go through authenticated reviewer routes. Set `PRIVACY_NOTICE_VERSION=2026-12-application-v3` for the current questionnaire.
