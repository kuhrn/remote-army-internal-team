<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Applicant extends Model
{
    use HasFactory;

    protected $fillable = [
        'desired_position',
        'resume_url',
        'portfolio_url',
        'intro_video_url',
        'start_availability',
        'weekly_availability',
        'job_preferences',
        'expected_hourly_rate',
        'current_employment',
        'software_tools',
        'happiest_memory',
        'attachments',
        'reference_number',
        'full_name',
        'email',
        'mobile_number',
        'city',
        'province',
        'region',
        'country',
        'preferred_contact_method',
        'outside_location',
        'work_experience',
        'current_work',
        'company_organization',
        'professional_category',
        'professional_category_other',
        'years_experience',
        'area_of_expertise',
        'linkedin_url',
        'computer_access',
        'primary_device',
        'internet_reliability',
        'internet_type',
        'backup_internet',
        'suitable_learning_environment',
        'ai_experience_level',
        'ai_tools',
        'ai_tools_other',
        'current_ai_usage',
        'six_week_commitment',
        'live_session_availability',
        'weekly_time_commitment',
        'participation_readiness',
        'participation_style',
        'reason_for_joining',
        'practical_ai_goal',
        'contribution_expectation',
        'program_expectation',
        'core_pioneer_interest',
        'feedback_willingness',
        'referral_source',
        'referral_source_other',
        'privacy_consent',
        'privacy_consent_at',
        'marketing_consent',
        'marketing_consent_at',
        'privacy_notice_version',
        'status',
    ];

    protected function casts(): array
    {
        return [
            'privacy_consent' => 'boolean',
            'privacy_consent_at' => 'datetime',
            'marketing_consent' => 'boolean',
            'marketing_consent_at' => 'datetime',
            'ai_tools' => 'array',
            'attachments' => 'array',
        ];
    }

    public function statusChanges(): HasMany
    {
        return $this->hasMany(ApplicantStatusChange::class)->latest('id');
    }

    public function notes(): HasMany
    {
        return $this->hasMany(ApplicantNote::class)->latest()->latest('id');
    }
}
