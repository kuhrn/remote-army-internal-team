# User management

The Laravel user-management feature uses database users, enum roles/statuses,
request validation, route middleware, and service authorization for all mutations.

- Developer: manage and delete other accounts; full audit visibility.
- Super Admin: see non-Developer accounts; create and edit Managers only; no
  account deletion. Developer URLs return 404 and related audit identity,
  descriptions, and metadata are redacted.
- Manager: operational application access only. No user management or activity
  logs; existing export and application-deletion restrictions remain.
- Users cannot change their own email, role, or status through management.
- Account deletion cannot remove the actor or the last active Developer.
- Inactive and disabled accounts cannot authenticate. Database sessions are
  revoked on deactivation and deletion; middleware rejects unavailable accounts
  for other session drivers.
- Passwords are hashed. Account creation defaults to requiring a password
  change; the self-service form verifies the current password.
- Deletion preserves audit identities and note authors. Logs never include
  passwords. Developer role snapshots support redaction after deletion.

## Bootstrap

Local initial Developer: markjandoc@gmail.com. Its existing password is retained.
Configure ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_ROLE and
INITIAL_DEVELOPER_EMAIL privately in the deployment environment.
Run the existing DatabaseSeeder for initial setup. Existing credentials are
not overwritten. The initial Developer seeder assigns the configured account
the active Developer role; run it only for controlled setup, not on every request.

## Implementation locations

- app/Services/UserManagementService.php: mutation authorization, last-Developer
  guard, session revocation, deletion history.
- app/Services/UserVisibilityService.php: list visibility and audit redaction.
- app/Services/ActivityLogger.php: actor and target history snapshots.
- app/Models/User.php: stored identity, casts, email normalization.
- app/Http/Controllers/UserController.php and ActivityLogController.php: filtered
  paginated screens.
- app/Http/Middleware: active account, role, forced password-change checks.
- app/Http/Requests: validation and normalized user inputs.
- resources/views/admin/users, admin/account.blade.php and
  admin/activity/index.blade.php: management, password, and audit UI.
- database/seeders: idempotent credential setup.
- routes/web.php: protected endpoints.
- Existing user/access/audit/author migrations already supply the required
  database columns and nullable historical foreign keys; no new schema needed.
