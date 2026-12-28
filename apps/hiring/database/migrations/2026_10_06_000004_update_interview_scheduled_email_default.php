<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $definition = collect(config('applicant_statuses'))->firstWhere('key', 'interview_scheduled');
        DB::transaction(function () use ($definition): void {
            $updated = DB::table('applicant_status_definitions')->where('key', 'interview_scheduled')->update([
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
                    \App\Models\ApplicantStatusDefinition::where('key', 'interview_scheduled')->first(),
                    'Applied the supplied Interview Scheduled invitation email as the default.',
                    ['status' => 'interview_scheduled', 'source' => 'default_template_update']
                );
            }
        });
    }

    public function down(): void
    {
        // Keep message content and subsequent administrator edits when rolling back.
    }
};
