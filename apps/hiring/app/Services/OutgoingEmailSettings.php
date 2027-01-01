<?php

namespace App\Services;

use App\Models\EmailSetting;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Schema;

class OutgoingEmailSettings
{
    public function apply(): void
    {
        if (! Schema::hasTable('email_settings')) {
            return;
        }
        $settings = EmailSetting::find(1);
        if (! $settings) {
            return;
        }
        // A disabled saved configuration must not fall through to another mailer.
        config(['mail.default' => $settings->enabled ? 'hiring_smtp' : 'log']);
        if (! $settings->enabled) {
            return;
        }
        config([
            'mail.mailers.hiring_smtp' => [
                'transport' => 'smtp', 'host' => $settings->host, 'port' => $settings->port,
                'scheme' => $settings->encryption === 'ssl' ? 'smtps' : 'smtp',
                'require_tls' => $settings->encryption === 'tls',
                'auto_tls' => $settings->encryption !== 'none',
                'username' => $settings->username, 'password' => $settings->password,
                'timeout' => 15,
            ],
            'mail.from.address' => $settings->from_address,
            'mail.from.name' => $settings->from_name,
            'mail.reply_to' => filled($settings->reply_to) ? ['address' => $settings->reply_to, 'name' => $settings->from_name] : null,
        ]);
        Mail::purge('hiring_smtp');
    }
}
