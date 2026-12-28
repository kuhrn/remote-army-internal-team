<?php

namespace App\Services;

use App\Enums\UserRole;
use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

class UserVisibilityService
{
    public const PROTECTED_ACTOR_LABEL = 'System Administrator';

    public function visibleUsersQuery(User $viewer): Builder
    {
        return User::query()->when(
            $viewer->isSuperAdmin(),
            fn (Builder $query): Builder => $query->where('role', '!=', UserRole::DEVELOPER->value)
        );
    }

    public function visibleRoleOptionsFor(User $viewer): array
    {
        return $viewer->isDeveloper()
            ? UserRole::values()
            : [UserRole::SUPER_ADMIN->value, UserRole::MANAGER->value];
    }

    public function manageableRoleOptionsFor(User $viewer): array
    {
        return $viewer->isDeveloper()
            ? UserRole::values()
            : [UserRole::MANAGER->value];
    }

    public function canViewTarget(User $viewer, User $target): bool
    {
        return $viewer->canManageUsers()
            && ! ($viewer->isSuperAdmin() && $target->isDeveloper());
    }

    public function canFilterActivityByUser(User $viewer, int $userId): bool
    {
        return $this->visibleUsersQuery($viewer)->whereKey($userId)->exists();
    }

    public function actorNameFor(User $viewer, ActivityLog $log): string
    {
        if ($viewer->isSuperAdmin() && $this->isDeveloperActor($log)) {
            return self::PROTECTED_ACTOR_LABEL;
        }

        return $log->actor_name ?? $log->actor?->name ?? 'System';
    }

    public function targetNameFor(User $viewer, ActivityLog $log): string
    {
        if ($viewer->isSuperAdmin() && $this->isDeveloperTarget($log)) {
            return 'System';
        }

        return $log->subject?->name
            ?? $log->subject?->reference_number
            ?? data_get($log->metadata, 'target_name', 'System');
    }

    public function metadataFor(User $viewer, ActivityLog $log): array
    {
        $metadata = $log->metadata ?? [];

        if (! $viewer->isSuperAdmin()) {
            return $metadata;
        }

        if ($this->isDeveloperActor($log) || $this->isDeveloperTarget($log)) {
            return [];
        }

        return $metadata;
    }

    public function descriptionFor(User $viewer, ActivityLog $log): string
    {
        if ($viewer->isSuperAdmin() && ($this->isDeveloperActor($log) || $this->isDeveloperTarget($log))) {
            return 'Protected administrator activity.';
        }

        return $log->description ?? '—';
    }

    private function isDeveloperActor(ActivityLog $log): bool
    {
        return $log->actor?->isDeveloper()
            || data_get($log->metadata, 'actor_role') === UserRole::DEVELOPER->value
            || data_get($log->metadata, 'protected_actor') === true;
    }

    private function isDeveloperTarget(ActivityLog $log): bool
    {
        return ($log->subject instanceof User && $log->subject->isDeveloper())
            || data_get($log->metadata, 'target_role') === UserRole::DEVELOPER->value
            || data_get($log->metadata, 'protected_target') === true
            || ($log->event === \App\Enums\ActivityEvent::USER_ROLE_CHANGED->value && data_get($log->metadata, 'from') === UserRole::DEVELOPER->value);
    }
}
