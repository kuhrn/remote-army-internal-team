# Remote Army PH Hiring

Laravel / Blade / Tailwind application for Remote Army PH recruitment.

The public careers page, application form, thank-you page and privacy notice are in `src/careers` at the top of this repository; this app gives them their questions and receives the applications (`routes/form.php`). There are 13 configured position groups. The official Remote Army PH logo is stored at `public/images/remote-army-mark.png`. Positions and availability choices are maintained in `config/application.php`.

## Tech stack

- Laravel 12
- Blade
- Tailwind CSS
- MySQL
- Vite

## Run locally

1. Install PHP dependencies with `composer install`.
2. Install frontend dependencies with `npm install`.
3. Copy `.env.example` to `.env`, then run `php artisan key:generate`.
4. Configure the local database, then run `php artisan migrate`.
5. Set `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env`.
6. Run `php artisan db:seed --class=AdminUserSeeder` deliberately to create or update the administrator account.
7. Run `npm run build` for a production-style asset build, or `npm run dev` while developing.
8. Start Laravel with `sh scripts/serve-local.sh` and open `/` for the public site, or `/admin/login` for the internal workspace.

For Hostinger production setup, use [DEPLOYMENT.md](DEPLOYMENT.md) and `.env.production.example`. Do not use the local `.env.example` values for production.

Applicants, statuses, notes, users, and sessions are stored in the configured database. The application form captures contact details, desired position, work experience, expertise, job preferences, weekly hours, expected rate, employment details, private attachments, software knowledge, a personal reflection, and consent. Admin applicant detail pages present those answers in review-friendly sections without scoring or automated ranking.

## Optional demo data

`DemoApplicantSeeder` can load local-only synthetic records from `config/applicants.php` into the database after an administrator exists:

```bash
php artisan db:seed --class=DemoApplicantSeeder
```

The fixture is intentionally excluded from source control because it contains applicant-style personal data. It is not called by `DatabaseSeeder`, so demo applicants are never populated automatically. Tailwind/Vite is configured in `vite.config.js`; the current Blade layout also serves a small prebuilt CSS fallback before frontend assets are built.

## Primary flow

Landing → Apply → Confirmation → Admin Dashboard → Review Applicant → Update Status

## Hiring rebrand

Run `php artisan migrate` to add the hiring fields. Existing applications and their historical program answers are preserved in the database; new applications collect hiring information and receive `RA-YYYY-NNNNN` reference numbers. The privacy notice uses version `2026-09-application-v2` for new consent records. Existing consent records are not rewritten.

## Screenshot-aligned application form

The 15 source questions and the 2-minute video link question are defined once in `config/recruitment.php` and used by public entry, validation, admin editing, review, and CSV export. The two weekly choices are 20 and 40 hours. Required uploads: internet-speed image and PDF résumé; portfolio is optional. Each file is limited to 10 MB. Files live in `storage/app/private` and download routes require an active reviewer account. Back up this directory alongside the database.

Start locally with `sh scripts/serve-local.sh` to enable the upload limits (10 MB per file, 35 MB total request). Apply migrations before starting. Existing application data is preserved.

## Applicant status notifications and SMTP settings

Selectable statuses are Under Review, Declined, Interview Scheduled, Hired,
Offer Sent, and Onboarded. New applications enter Under Review. Older stage
names remain readable on historical records until a reviewer changes them.

From an applicant, choose a status and click **Review message**. The confirmation
page shows the recipient, subject, and exact email. Cancel makes no change.
Confirmation saves the status and outgoing message together, then attempts
sending. Repeated confirmation requests do not create duplicate messages.

Developers and Super Admins can open **Email Settings** to configure the SMTP
host, port, encryption, username, password, sender, and optional reply-to address.
The password is encrypted using the application's existing APP_KEY and is never
returned by the form. Leave the password blank when editing to retain it.
Keep APP_KEY stable and include it securely in deployment recovery procedures.
Save and enable the settings, then use **Send test email** and check the test
recipient's inbox. Accepted by SMTP does not guarantee inbox placement.

With no enabled mail transport, confirmations keep emails pending and show a
clear notice. Failed emails retain their saved message and status. Review the
notification history and confirm a retry after fixing the settings. Pending
messages are not automatically bulk-sent when SMTP is enabled. A sending record
is not automatically retried because an interrupted mail attempt may already
have been accepted by the server.

Apply the two 2026_10_05 migrations before running this feature. Existing
application and resource permissions apply to confirmation and retry endpoints.
Managers can review applicants but cannot access email settings or send test mail.


### Custom application statuses

Open **Status Settings** in the hiring workspace (`/admin/settings/statuses`). Developer and Super Admin accounts can create, rename, order, enable/disable statuses and choose the starting stage for new applications. Manager accounts can update badge colors, email headings, subjects, bodies, and footers; they cannot change stage structure. All permissions are enforced on the server.

Use `{{applicant_name}}`, `{{reference}}`, `{{status}}`, `{{position}}`, and `{{company}}` to personalize messages. The editor shows a live preview with sample data. Templates are plain text with preserved line breaks; their contents are escaped in HTML emails. Colors use readable presets. Saving settings never sends email. Applicant status changes continue to require recipient/message confirmation and use the SMTP account in Email Settings.

Status keys stay fixed when names change, and disabling a stage preserves existing applicants and filters. At least one enabled starting status is retained. New confirmations store the rendered subject, body, heading, footer, color, and status label so later template edits do not alter notification history or retry contents. Existing saved messages retain their original design. Apply `2026_10_05_000003_create_applicant_status_definitions` before serving the updated app.

Status test results appear inside the testing accordion as **Sent** or **Failed**, with the recipient, test time, and a safe result message. The accordion opens automatically after a test. Sent means the mail service accepted the message; check the recipient inbox or spam folder to confirm delivery.
