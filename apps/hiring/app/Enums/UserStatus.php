<?php

namespace App\Enums;

enum UserStatus: string
{
    case ACTIVE = 'active';
    case INACTIVE = 'inactive';
    case DISABLED = 'disabled';

    public function label(): string
    {
        return match ($this) {
            self::ACTIVE => 'Active',
            self::INACTIVE => 'Inactive',
            self::DISABLED => 'Disabled',
        };
    }

    public static function values(): array
    {
        return array_map(fn (self $status): string => $status->value, self::cases());
    }

    public static function labels(): array
    {
        return array_combine(self::values(), array_map(
            fn (self $status): string => $status->label(),
            self::cases()
        ));
    }
}
