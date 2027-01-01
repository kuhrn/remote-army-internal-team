<?php

namespace App\Services;

use App\Enums\ActivityEvent;
use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class UserManagementService
{
    public function __construct(private readonly ActivityLogger $activityLogger)
    {
    }

    public function canManageTarget(User $actor, User $target): bool
    {
        if (! $actor->isActive() || ! $actor->canManageUsers()) {
            return false;
        }

        if ($actor->isSuperAdmin() && ! $target->isManager()) {
            return false;
        }

        return true;
    }

    public function assertCanCreate(User $actor, string $role): void
    {
        if (! $actor->isActive() || ! $actor->canManageUsers()) {
            throw new AuthorizationException('You are not authorized to manage users.');
        }

        if ($actor->isSuperAdmin() && $role !== UserRole::MANAGER->value) {
            throw new AuthorizationException('Super Admins may only manage Manager accounts.');
        }
    }

    public function canDeleteTarget(User $actor, User $target): bool
    {
        if (! $actor->isActive() || ! $actor->isDeveloper() || $actor->is($target)) {
            return false;
        }

        if ($target->isDeveloper() && $target->isActive()) {
            return User::query()
                ->where('role', UserRole::DEVELOPER->value)
                ->where('status', UserStatus::ACTIVE->value)
                ->whereKeyNot($target->getKey())
                ->exists();
        }

        return true;
    }

    public function assertCanDelete(User $actor, User $target): void
    {
        if (! $actor->exists || ! $actor->isActive() || ! $actor->isDeveloper()) {
            throw new AuthorizationException('You are not authorized to delete user accounts.');
        }

        if ($actor->is($target)) {
            throw new AuthorizationException('You cannot delete your own account.');
        }
    }

    public function delete(User $actor, User $target): void
    {
        $this->assertCanDelete($actor, $target);

        DB::transaction(function () use ($actor, $target): void {
            $activeDeveloperIds = User::query()
                ->where('role', UserRole::DEVELOPER->value)
                ->where('status', UserStatus::ACTIVE->value)
                ->orderBy('id')
                ->lockForUpdate()
                ->pluck('id');

            $lockedTarget = User::query()->lockForUpdate()->find($target->getKey());

            if (! $lockedTarget) {
                throw new AuthorizationException('This account is no longer available.');
            }

            $actor = User::query()->lockForUpdate()->findOrFail($actor->getKey());
            $this->assertCanDelete($actor, $lockedTarget);

            $targetRole = $this->roleValue($lockedTarget);
            $targetStatus = $this->statusValue($lockedTarget);

            if ($targetRole === UserRole::DEVELOPER->value && $targetStatus === UserStatus::ACTIVE->value) {
                $remainingActiveDevelopers = $activeDeveloperIds
                    ->reject(fn (mixed $id): bool => (int) $id === (int) $target->getKey())
                    ->count();

                if ($remainingActiveDevelopers < 1) {
                    throw new AuthorizationException('The system must always have one active Developer.');
                }
            }

            $this->activityLogger->log(
                ActivityEvent::USER_DELETED,
                $actor,
                $lockedTarget,
                'Permanently deleted a '.$targetRole.' account.',
                [
                    'target_user_id' => $lockedTarget->getKey(),
                    'target_name' => $lockedTarget->name,
                    'target_email' => $lockedTarget->email,
                    'target_role' => $targetRole,
                ]
            );

            // Preserve identities and role snapshots before foreign keys are cleared.
            \App\Models\ActivityLog::query()
                ->where(function ($query) use ($lockedTarget): void {
                    $query->where('actor_user_id', $lockedTarget->id)
                        ->orWhere(function ($query) use ($lockedTarget): void {
                            $query->where('subject_type', $lockedTarget->getMorphClass())
                                ->where('subject_id', $lockedTarget->id);
                        });
                })->each(function ($log) use ($lockedTarget, $targetRole): void {
                    $metadata = $log->metadata ?? [];
                    if ($log->actor_user_id === $lockedTarget->id) {
                        $log->actor_name ??= $lockedTarget->name;
                        $metadata['actor_role'] ??= $targetRole;
                        if ($lockedTarget->isDeveloper()) {
                            $metadata['protected_actor'] = true;
                        }
                    }
                    if ($log->subject_type === $lockedTarget->getMorphClass() && (int) $log->subject_id === $lockedTarget->id) {
                        $metadata['target_name'] ??= $lockedTarget->name;
                        $metadata['target_role'] ??= $targetRole;
                        if ($lockedTarget->isDeveloper()) {
                            $metadata['protected_target'] = true;
                        }
                        $metadata['target_user_id'] ??= $lockedTarget->id;
                    }
                    $log->metadata = $metadata;
                    $log->save();
                });
            $lockedTarget->notes()->whereNull('author_name')->update(['author_name' => $lockedTarget->name]);
            $this->revokeDatabaseSessions($lockedTarget->getKey());
            $lockedTarget->delete();
        });
    }

    private function revokeDatabaseSessions(int|string $userId): void
    {
        if (config('session.driver') !== 'database') {
            return;
        }

        DB::table((string) config('session.table', 'sessions'))
            ->where('user_id', $userId)
            ->delete();
    }

    public function assertCanUpdate(User $actor, User $target, string $role, string $status, string $email): void
    {
        if (! $this->canManageTarget($actor, $target)) {
            throw new AuthorizationException('You are not authorized to manage this account.');
        }

        if ($actor->isSuperAdmin() && $role !== UserRole::MANAGER->value) {
            throw new AuthorizationException('Super Admins may only manage Manager accounts.');
        }

        $currentRole = $this->roleValue($target);
        $currentStatus = $this->statusValue($target);

        if ($actor->is($target) && ($role !== $currentRole || $status !== $currentStatus || $email !== $target->email)) {
            throw new AuthorizationException('You cannot change your own role, status, or email here.');
        }

        $this->assertActiveDeveloperAvailability($target, $role, $status);
    }

    public function assertCanChangeStatus(User $actor, User $target, string $status): void
    {
        $this->assertCanUpdate(
            $actor,
            $target,
            $this->roleValue($target),
            $status,
            $target->email
        );
    }

    public function create(User $actor, array $data): User
    {
        $role = (string) $data['role'];
        $status = (string) $data['status'];
        $this->assertCanCreate($actor, $role);
        $this->assertActiveDeveloperAvailability(null, $role, $status);

        return DB::transaction(function () use ($actor, $data, $role, $status): User {
            $actor = User::query()->lockForUpdate()->findOrFail($actor->getKey());
            $this->assertCanCreate($actor, $role);
            $this->assertActiveDeveloperAvailability(null, $role, $status);

            $user = User::create([
                'name' => $data['name'],
                'email' => strtolower(trim($data['email'])),
                'password' => Hash::make($data['temporary_password']),
                'role' => $role,
                'status' => $status,
                'must_change_password' => filter_var($data['must_change_password'] ?? true, FILTER_VALIDATE_BOOLEAN),
                'created_by' => $actor->id,
            ]);

            $this->activityLogger->log(
                ActivityEvent::USER_CREATED,
                $actor,
                $user,
                'Created a '.$user->role->label().' account.',
                ['role' => $role, 'status' => $status]
            );

            return $user;
        });
    }

    public function update(User $actor, User $target, array $data): User
    {
        $role = (string) $data['role'];
        $status = (string) $data['status'];
        $email = strtolower(trim($data['email']));
        $this->assertCanUpdate($actor, $target, $role, $status, $email);

        $oldRole = $this->roleValue($target);
        $oldStatus = $this->statusValue($target);
        $changedFields = [];

        foreach (['name', 'email'] as $field) {
            $value = $field === 'email' ? $email : $data[$field];

            if ($target->{$field} !== $value) {
                $changedFields[] = $field;
            }
        }

        if ($oldRole !== $role) {
            $changedFields[] = 'role';
        }

        if ($oldStatus !== $status) {
            $changedFields[] = 'status';
        }

        return DB::transaction(function () use ($actor, $target, $data, $email, $role, $status, $oldRole, $oldStatus, $changedFields): User {
            $this->assertActiveDeveloperAvailability($target, $role, $status);
            $actor = User::query()->lockForUpdate()->findOrFail($actor->getKey());
            $target = User::query()->lockForUpdate()->findOrFail($target->getKey());
            $this->assertCanUpdate($actor, $target, $role, $status, $email);
            $oldRole = $this->roleValue($target);
            $oldStatus = $this->statusValue($target);

            $target->forceFill([
                'name' => $data['name'],
                'email' => $email,
                'role' => $role,
                'status' => $status,
            ])->save();

            if ($status !== UserStatus::ACTIVE->value) {
                $this->revokeDatabaseSessions($target->getKey());
                $target->forceFill(['remember_token' => null])->save();
            }

            $this->activityLogger->log(
                ActivityEvent::USER_UPDATED,
                $actor,
                $target,
                'Updated a user account.',
                ['changed_fields' => $changedFields]
            );

            if ($oldRole !== $role) {
                $this->activityLogger->log(
                    ActivityEvent::USER_ROLE_CHANGED,
                    $actor,
                    $target,
                    'Changed a user role.',
                    ['from' => $oldRole, 'to' => $role]
                );
            }

            if ($oldStatus !== $status) {
                $this->activityLogger->log(
                    ActivityEvent::USER_STATUS_CHANGED,
                    $actor,
                    $target,
                    'Changed a user status.',
                    ['from' => $oldStatus, 'to' => $status]
                );
            }

            return $target->fresh();
        });
    }

    public function updateStatus(User $actor, User $target, string $status): User
    {
        return $this->update($actor, $target, [
            'name' => $target->name,
            'email' => $target->email,
            'role' => $this->roleValue($target),
            'status' => $status,
        ]);
    }

    private function assertActiveDeveloperAvailability(?User $target, string $role, string $status): void
    {
        $activeDeveloperIds = User::query()
            ->where('role', UserRole::DEVELOPER->value)
            ->where('status', UserStatus::ACTIVE->value)
            ->orderBy('id')
            ->lockForUpdate()
            ->pluck('id');

        if ($target) {
            $activeDeveloperIds = $activeDeveloperIds->reject(
                fn (mixed $id): bool => (int) $id === (int) $target->getKey()
            );
        }

        $activeDevelopers = $activeDeveloperIds->count();

        $willBeActiveDeveloper = $role === UserRole::DEVELOPER->value && $status === UserStatus::ACTIVE->value;

        if ($activeDevelopers === 0 && ! $willBeActiveDeveloper) {
            throw new AuthorizationException('The system must always have one active Developer.');
        }
    }

    private function roleValue(User $user): string
    {
        return $user->role instanceof UserRole ? $user->role->value : (string) $user->role;
    }

    private function statusValue(User $user): string
    {
        return $user->status instanceof UserStatus ? $user->status->value : (string) $user->status;
    }
}
