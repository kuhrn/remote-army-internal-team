<?php

namespace App\Providers;

use App\Models\Applicant;
use App\Models\User;
use App\Policies\ApplicantPolicy;
use App\Policies\UserPolicy;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(\App\Services\ApplicantStatusCatalog::class);
    }

    public function boot(): void
    {
        Gate::policy(Applicant::class, ApplicantPolicy::class);
        Gate::policy(User::class, UserPolicy::class);
        Gate::define('manage-statuses', fn (User $user) => $user->isActive() && $user->canManageUsers());
        Gate::define('edit-status-messages', fn (User $user) => $user->isActive() && ($user->canManageUsers() || $user->isManager()));
    }
}
