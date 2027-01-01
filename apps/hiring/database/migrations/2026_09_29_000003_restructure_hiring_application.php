<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->string('current_work')->nullable()->change();
            $table->text('reason_for_joining')->nullable()->change();
            $table->text('area_of_expertise')->change();
            $table->text('job_preferences')->nullable();
            $table->string('expected_hourly_rate', 120)->nullable();
            $table->text('current_employment')->nullable();
            $table->text('software_tools')->nullable();
            $table->text('happiest_memory')->nullable();
            $table->json('attachments')->nullable();
        });
    }

    public function down(): void
    {
        // Keep relaxed legacy columns to avoid truncating answers or invalidating existing rows.
        Schema::table('applicants', function (Blueprint $table) {
            $table->dropColumn(['job_preferences', 'expected_hourly_rate', 'current_employment', 'software_tools', 'happiest_memory', 'attachments']);
        });
    }
};
