<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $definition = collect(config('applicant_statuses'))->firstWhere('key', 'offer_sent');
        DB::transaction(function () use ($definition): void {
            $updated = DB::table('applicant_status_definitions')->where('key', 'offer_sent')->update([
                'tone' => $definition['tone'],
                'email_heading' => $definition['email_heading'],
                'email_footer' => $definition['email_footer'],
                'subject_template' => $definition['subject_template'],
                'message_template' => $definition['message_template'],
                'updated_by' => null,
                'updated_at' => now(),
            ]);
            if ($updated) {
                app(\App\Services\ActivityLogger::class)->log(
                    \App\Enums\ActivityEvent::STATUS_SETTINGS_UPDATED,
                    null,
                    \App\Models\ApplicantStatusDefinition::where('key', 'offer_sent')->first(),
                    'Applied the supplied Offer Sent job offer email as the default.',
                    ['status' => 'offer_sent', 'source' => 'default_template_update']
                );
            }
        });
    }

    public function down(): void
    {
        // Keep message content and subsequent administrator edits when rolling back.
    }
};
