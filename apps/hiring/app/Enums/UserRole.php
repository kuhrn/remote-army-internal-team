<?php

namespace App\Enums;

enum UserRole: string
{
    case DEVELOPER = 'developer';
    case SUPER_ADMIN = 'super_admin';
    case MANAGER = 'manager';

    public function label(): string
    {
        return match ($this) {
            self::DEVELOPER => 'Developer',
            self::SUPER_ADMIN => 'Super Admin',
            self::MANAGER => 'Manager',
        };
    }

    public static function values(): array
    {
        return array_map(fn (self $role): string => $role->value, self::cases());
    }

    public static function labels(): array
    {
        return array_combine(self::values(), array_map(
            fn (self $role): string => $role->label(),
            self::cases()
        ));
    }
}
