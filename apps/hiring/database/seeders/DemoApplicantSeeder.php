<?php

namespace Database\Seeders;

use App\Enums\ApplicantStatus;
use App\Models\Applicant;
use App\Models\ApplicantNote;
use App\Models\User;
use App\Services\ReferenceNumberGenerator;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DemoApplicantSeeder extends Seeder
{
    public function run(): void
    {
        $admin = User::query()->firstOrFail();
        $generator = app(ReferenceNumberGenerator::class);

        foreach (config('applicants.records', []) as $record) {
            $email = strtolower(trim((string) $record['email']));

            if (Applicant::query()->where('email', $email)->exists()) {
                continue;
            }

            DB::transaction(function () use ($record, $email, $admin, $generator): void {
                $applicant = Applicant::create([
                    'reference_number' => $generator->next(),
                    'full_name' => $record['full_name'],
                    'email' => $email,
                    'mobile_number' => $record['mobile_number'],
                    'city' => $record['city'] ?? null,
                    'province' => $record['province'] ?? null,
                    'region' => $record['region'] ?? null,
                    'country' => $record['country'] ?? 'Philippines',
                    'outside_location' => $record['outside_location'] ?? null,
                    'preferred_contact_method' => $record['preferred_contact_method'] ?? 'email',
                    'current_work' => $record['current_work'],
                    'company_organization' => $record['company_organization'] ?? null,
                    'professional_category' => $record['professional_category'] ?? null,
                    'professional_category_other' => $record['professional_category_other'] ?? null,
                    'years_experience' => $record['years_experience'] ?? null,
                    'area_of_expertise' => $record['area_of_expertise'],
                    'linkedin_url' => $record['linkedin_url'] ?? null,
                    'computer_access' => $record['computer_access'] ?? null,
                    'primary_device' => $record['primary_device'] ?? null,
                    'internet_reliability' => $record['internet_reliability'] ?? null,
                    'internet_type' => $record['internet_type'] ?? null,
                    'backup_internet' => $record['backup_internet'] ?? null,
                    'suitable_learning_environment' => $record['suitable_learning_environment'] ?? null,
                    'ai_experience_level' => $record['ai_experience_level'] ?? null,
                    'ai_tools' => $record['ai_tools'] ?? [],
                    'ai_tools_other' => $record['ai_tools_other'] ?? null,
                    'current_ai_usage' => $record['current_ai_usage'] ?? null,
                    'six_week_commitment' => $record['six_week_commitment'] ?? null,
                    'live_session_availability' => $record['live_session_availability'] ?? null,
                    'weekly_time_commitment' => $record['weekly_time_commitment'] ?? null,
                    'participation_readiness' => $record['participation_readiness'] ?? null,
                    'participation_style' => $record['participation_style'] ?? null,
                    'reason_for_joining' => $record['reason_for_joining'],
                    'practical_ai_goal' => $record['practical_ai_goal'] ?? null,
                    'contribution_expectation' => $record['contribution_expectation'] ?? null,
                    'program_expectation' => $record['program_expectation'] ?? null,
                    'core_pioneer_interest' => $record['core_pioneer_interest'] ?? null,
                    'feedback_willingness' => $record['feedback_willingness'] ?? null,
                    'referral_source' => $record['referral_source'] ?? null,
                    'referral_source_other' => $record['referral_source_other'] ?? null,
                    'privacy_consent' => true,
                    'privacy_consent_at' => now(),
                    'marketing_consent' => false,
                    'marketing_consent_at' => null,
                    'privacy_notice_version' => config('privacy.version'),
                    'status' => $this->status($record['status'] ?? null),
                ]);

                foreach ($record['notes'] ?? [] as $note) {
                    ApplicantNote::create([
                        'applicant_id' => $applicant->id,
                        'user_id' => $admin->id,
                        'note' => $note['body'],
                    ]);
                }
            });
        }
    }

    private function status(?string $status): string
    {
        return match ($status) {
            'Reviewing' => ApplicantStatus::REVIEWING->value,
            'Shortlisted' => ApplicantStatus::SHORTLISTED->value,
            'Accepted' => ApplicantStatus::SELECTED->value,
            'Declined' => ApplicantStatus::DECLINED->value,
            default => ApplicantStatus::NEW->value,
        };
    }
}
