<?php

namespace Database\Factories;

use App\Enums\ApplicantStatus;
use Illuminate\Database\Eloquent\Factories\Factory;

class ApplicantFactory extends Factory
{
    public function definition(): array
    {
        return [
            'reference_number' => sprintf('RA-%d-%05d', now()->year, fake()->unique()->numberBetween(1, 99999)),
            'full_name' => fake()->name(),
            'email' => fake()->unique()->safeEmail(),
            'mobile_number' => '+63 917 '.fake()->numerify('### ####'),
            'city' => fake()->city(),
            'province' => 'Metro Manila',
            'region' => 'ncr',
            'country' => 'Philippines',
            'outside_location' => null,
            'preferred_contact_method' => 'email',
            'desired_position' => 'general_va',
            'resume_url' => 'https://example.com/resume.pdf',
            'portfolio_url' => null,
            'start_availability' => 'immediately',
            'weekly_availability' => '40_hours',
            'current_work' => fake()->jobTitle(),
            'company_organization' => fake()->company(),
            'professional_category' => 'employee_professional',
            'professional_category_other' => null,
            'years_experience' => '4_6',
            'area_of_expertise' => fake()->words(2, true),
            'linkedin_url' => 'https://linkedin.com/in/'.fake()->userName(),
            'computer_access' => 'own',
            'primary_device' => 'windows',
            'internet_reliability' => 'reliable_broadband',
            'internet_type' => 'fiber',
            'backup_internet' => 'yes',
            'suitable_learning_environment' => 'yes',
            'ai_experience_level' => 'regular',
            'ai_tools' => ['chatgpt'],
            'ai_tools_other' => null,
            'current_ai_usage' => fake()->sentence(),
            'reason_for_joining' => fake()->paragraph(),
            'referral_source' => 'search_website',
            'referral_source_other' => null,
            'privacy_consent' => true,
            'privacy_consent_at' => now(),
            'marketing_consent' => false,
            'marketing_consent_at' => null,
            'privacy_notice_version' => config('privacy.version'),
            'status' => ApplicantStatus::REVIEWING->value,
        ];
    }
}
