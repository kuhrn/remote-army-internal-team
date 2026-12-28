<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->timestamp('applied_at')->nullable();
            $table->string('city')->nullable();
            $table->string('province')->nullable();
            $table->string('region')->nullable();
            $table->string('country')->nullable();
            $table->string('preferred_contact_method')->nullable();
            $table->string('outside_location')->nullable();

            $table->string('company_organization')->nullable();
            $table->string('professional_category')->nullable();
            $table->string('professional_category_other')->nullable();
            $table->string('years_experience')->nullable();

            $table->string('computer_access')->nullable();
            $table->string('primary_device')->nullable();
            $table->string('internet_reliability')->nullable();
            $table->string('internet_type')->nullable();
            $table->string('backup_internet')->nullable();
            $table->string('suitable_learning_environment')->nullable();

            $table->string('ai_experience_level')->nullable();
            $table->json('ai_tools')->nullable();
            $table->string('ai_tools_other')->nullable();
            $table->text('current_ai_usage')->nullable();

            $table->string('six_week_commitment')->nullable();
            $table->string('live_session_availability')->nullable();
            $table->string('weekly_time_commitment')->nullable();
            $table->string('january_availability')->nullable();
            $table->string('participation_style')->nullable();

            $table->text('practical_ai_goal')->nullable();
            $table->text('contribution_expectation')->nullable();
            $table->text('program_expectation')->nullable();
            $table->string('core_pioneer_interest')->nullable();
            $table->string('feedback_willingness')->nullable();
            $table->string('referral_source')->nullable();
            $table->string('referral_source_other')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->dropColumn([
                'applied_at',
                'city',
                'province',
                'region',
                'country',
                'preferred_contact_method',
                'outside_location',
                'company_organization',
                'professional_category',
                'professional_category_other',
                'years_experience',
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
                'january_availability',
                'participation_style',
                'practical_ai_goal',
                'contribution_expectation',
                'program_expectation',
                'core_pioneer_interest',
                'feedback_willingness',
                'referral_source',
                'referral_source_other',
            ]);
        });
    }
};
