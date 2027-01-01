<?php

namespace App\Models;

use App\Enums\UserRole;
use App\Enums\UserStatus;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'status',
        'must_change_password',
        'last_login_at',
        'created_by',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'role' => UserRole::class,
            'status' => UserStatus::class,
            'must_change_password' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    public function setEmailAttribute(string $value): void
    {
        $this->attributes['email'] = strtolower(trim($value));
    }

    public function notes(): HasMany
    {
        return $this->hasMany(ApplicantNote::class);
    }

    public function activityLogs(): HasMany
    {
        return $this->hasMany(ActivityLog::class, 'actor_user_id');
    }

    public function createdUsers(): HasMany
    {
        return $this->hasMany(self::class, 'created_by');
    }

    public function hasRole(UserRole|string ...$roles): bool
    {
        $role = $this->role instanceof UserRole ? $this->role->value : (string) $this->role;

        return in_array($role, array_map(
            fn (UserRole|string $candidate): string => $candidate instanceof UserRole ? $candidate->value : $candidate,
            $roles
        ), true);
    }

    public function isDeveloper(): bool
    {
        return $this->hasRole(UserRole::DEVELOPER);
    }

    public function isSuperAdmin(): bool
    {
        return $this->hasRole(UserRole::SUPER_ADMIN);
    }

    public function isManager(): bool
    {
        return $this->hasRole(UserRole::MANAGER);
    }

    public function isActive(): bool
    {
        return $this->status === UserStatus::ACTIVE;
    }

    public function canManageUsers(): bool
    {
        return $this->isDeveloper() || $this->isSuperAdmin();
    }

    public function canViewActivityLogs(): bool
    {
        return $this->isDeveloper() || $this->isSuperAdmin();
    }

    public function canExportApplicants(): bool
    {
        return $this->isDeveloper() || $this->isSuperAdmin();
    }
}
