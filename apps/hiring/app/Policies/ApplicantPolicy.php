<?php

namespace App\Policies;

use App\Models\Applicant;
use App\Models\User;

class ApplicantPolicy
{
    public function viewAny(User $user): bool
    {
        return $this->canAccessApplications($user);
    }

    public function view(User $user, Applicant $applicant): bool
    {
        return $this->canAccessApplications($user);
    }

    public function update(User $user, Applicant $applicant): bool
    {
        return $this->canAccessApplications($user);
    }

    public function delete(User $user, Applicant $applicant): bool
    {
        return $user->isActive() && ($user->isDeveloper() || $user->isSuperAdmin());
    }

    private function canAccessApplications(User $user): bool
    {
        return $user->isActive() && ($user->isDeveloper() || $user->isSuperAdmin() || $user->isManager());
    }
}
