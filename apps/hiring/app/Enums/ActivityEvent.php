<?php

namespace App\Enums;

enum ActivityEvent: string
{
    case USER_LOGIN = 'user.login';
    case USER_LOGOUT = 'user.logout';
    case USER_CREATED = 'user.created';
    case USER_UPDATED = 'user.updated';
    case USER_ROLE_CHANGED = 'user.role_changed';
    case USER_STATUS_CHANGED = 'user.status_changed';
    case USER_PASSWORD_CHANGED = 'user.password_changed';
    case USER_DELETED = 'user.deleted';
    case APPLICANT_UPDATED = 'applicant.updated';
    case APPLICANT_EMAIL_SENT = 'applicant.email_sent';
    case APPLICANT_EMAIL_FAILED = 'applicant.email_failed';
    case APPLICATION_RECEIPT_FAILED = 'applicant.receipt_failed';
    case EMAIL_SETTINGS_UPDATED = 'email_settings.updated';
    case EMAIL_TEST_SENT = 'email_settings.test_sent';
    case STATUS_SETTINGS_UPDATED = 'status_settings.updated';
    case STATUS_TEST_SENT = 'status_settings.test_sent';
    case STATUS_TEST_FAILED = 'status_settings.test_failed';
    case APPLICANT_STATUS_CHANGED = 'applicant.status_changed';
    case APPLICANT_NOTE_ADDED = 'applicant.note_added';
    case APPLICANT_DELETED = 'applicant.deleted';
    case APPLICANT_CSV_EXPORTED = 'applicant.csv_exported';

    public function label(): string
    {
        return match ($this) {
            self::USER_LOGIN => 'User logged in',
            self::USER_LOGOUT => 'User logged out',
            self::USER_CREATED => 'User created',
            self::USER_UPDATED => 'User updated',
            self::USER_ROLE_CHANGED => 'User role changed',
            self::USER_STATUS_CHANGED => 'User status changed',
            self::USER_PASSWORD_CHANGED => 'User password changed',
            self::USER_DELETED => 'User deleted',
            self::APPLICANT_UPDATED => 'Applicant updated',
            self::APPLICANT_EMAIL_SENT => 'Applicant status email sent',
            self::APPLICANT_EMAIL_FAILED => 'Applicant status email failed',
            self::APPLICATION_RECEIPT_FAILED => 'Application received email failed',
            self::EMAIL_SETTINGS_UPDATED => 'Email settings updated',
            self::EMAIL_TEST_SENT => 'Test email sent',
            self::STATUS_SETTINGS_UPDATED => 'Status settings updated',
            self::STATUS_TEST_SENT => 'Status test email sent',
            self::STATUS_TEST_FAILED => 'Status test email failed',
            self::APPLICANT_STATUS_CHANGED => 'Applicant status changed',
            self::APPLICANT_NOTE_ADDED => 'Applicant note added',
            self::APPLICANT_DELETED => 'Applicant deleted',
            self::APPLICANT_CSV_EXPORTED => 'Applicant CSV exported',
        };
    }

    public static function values(): array
    {
        return array_map(fn (self $event): string => $event->value, self::cases());
    }

    public static function labels(): array
    {
        return array_combine(self::values(), array_map(
            fn (self $event): string => $event->label(),
            self::cases()
        ));
    }
}
