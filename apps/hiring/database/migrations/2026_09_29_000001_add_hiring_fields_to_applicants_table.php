<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->string('desired_position', 120)->nullable()->index();
            $table->string('resume_url', 2048)->nullable();
            $table->string('portfolio_url', 2048)->nullable();
            $table->string('start_availability')->nullable();
            $table->string('weekly_availability')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->dropIndex(['desired_position']);
            $table->dropColumn(['desired_position', 'resume_url', 'portfolio_url', 'start_availability', 'weekly_availability']);
        });
    }
};
