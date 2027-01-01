# CLAUDE.md

Remote Army PH Hiring: Laravel 12 + Blade + Tailwind 4 (Vite) recruitment app.
Receives applications from the public careers pages (`../../src/careers`, through
`routes/form.php`); internal admin workspace at `/admin`
for reviewing applicants, statuses, notes, email notifications, and CSV export.

Read before larger changes: `PRODUCT.md` (scope and open decisions),
`DESIGN.md` (visual rules), `README.md` (features), `DEPLOYMENT.md` (Hostinger),
`USER_MANAGEMENT.md` (roles).

## Commands

- Serve locally: `sh scripts/serve-local.sh` (sets the 10 MB / 35 MB upload
  limits; `php artisan serve` does not). Port via `PORT=`, default 8000.
- Tests: `php artisan test` (runs on in-memory SQLite per `phpunit.xml`; safe
  to run anytime, never touches `database/database.sqlite`).
- Assets: `npm run build`, or `npm run dev` while editing views.
- Dependencies: `composer install`, `npm ci`.

## Local environment

- Project lives at `~/Code/ra-hiring-dashboard` (moved out of iCloud on
  2026-12-11; do not put it back in an iCloud-synced folder).
- Local DB is SQLite at an absolute path in `.env` (`DB_DATABASE`).
  Production uses MySQL.
- `database/database.sqlite`, `storage/app/private/` (applicant uploads) and
  `.env` hold real applicant data and secrets. They are git-ignored and must
  stay that way; back up the DB and private uploads together.
- `config/applicants.php` (demo fixture) is intentionally not in git.

## Rules

- Ask before running `php artisan migrate` or any seeder against the real
  local DB; never run anything against production.
- Preserve existing applicant records, consent history and status history.
  Migrations must be additive; don't rewrite consent records.
- Don't invent the items listed under "Open decisions" in `PRODUCT.md`
  (domain, privacy contact, retention, compensation, interview stages, etc.).
- Application questions live once in `config/recruitment.php`; positions in
  `config/application.php`. Change them there, not in views.
- Enforce permissions server-side (policies in `app/Policies`); roles are
  Developer, Super Admin, Manager.
- Status changes that email applicants must keep the confirm-before-send flow.
- Keep `APP_KEY` stable: SMTP passwords are encrypted with it.
- `support@remotearmyph.com` is the only sender: SMTP login, From and
  Reply-to (Gmail SMTP with that account's App Password). Do not reintroduce
  `hello@remotearmyph.com`. The live sender is set in Admin → Email Settings
  (stored in the DB, per environment); `.env` `MAIL_*` is only a fallback.
- Add or update feature tests in `tests/Feature` with behavior changes, and run
  the full suite before committing.
