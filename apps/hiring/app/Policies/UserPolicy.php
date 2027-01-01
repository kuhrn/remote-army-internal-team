<?php

namespace App\Policies;

use App\Models\User;
use App\Services\UserVisibilityService;

class UserPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->canManageUsers();
    }

    public function view(User $user, User $target): bool
    {
        return app(UserVisibilityService::class)->canViewTarget($user, $target);
    }
}
