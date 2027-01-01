<?php

namespace App\Enums;

enum ApplicantStatus: string
{
    case NEW = 'new';
    case REVIEWING = 'reviewing';
    case SHORTLISTED = 'shortlisted';
    case INTERVIEW_SCHEDULED = 'interview_scheduled';
    case OFFER_SENT = 'offer_sent';
    case HIRED = 'hired';
    case ONBOARDED = 'onboarded';
    case SELECTED = 'selected';
    case WAITLISTED = 'waitlisted';
    case DECLINED = 'declined';

    public function label(): string
    {
        return match ($this) {
            self::NEW => 'New',
            self::REVIEWING => 'Under Review',
            self::SHORTLISTED => 'Shortlisted',
            self::INTERVIEW_SCHEDULED => 'Interview Scheduled',
            self::OFFER_SENT => 'Offer Sent',
            self::HIRED => 'Hired',
            self::ONBOARDED => 'Onboarded',
            self::SELECTED => 'Selected',
            self::WAITLISTED => 'Waitlisted',
            self::DECLINED => 'Declined',
        };
    }

    public static function values(): array
    {
        return [self::REVIEWING->value, self::DECLINED->value, self::INTERVIEW_SCHEDULED->value, self::HIRED->value, self::OFFER_SENT->value, self::ONBOARDED->value];
    }

    public static function labels(): array
    {
        return array_combine(array_map(fn (self $status): string => $status->value, self::cases()), array_map(
            fn (self $status): string => $status->label(),
            self::cases()
        ));
    }
}
