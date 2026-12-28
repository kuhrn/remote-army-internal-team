<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applicants', function (Blueprint $table) {
            $table->id();
            $table->string('full_name');
            $table->string('email')->index();
            $table->string('mobile_number');
            $table->string('location');
            $table->string('current_work');
            $table->string('area_of_expertise');
            $table->string('linkedin_url')->nullable();
            $table->text('ai_experience');
            $table->text('reason_for_joining');
            $table->text('hope_to_gain_or_contribute');
            $table->boolean('can_commit')->default(false);
            $table->boolean('consent')->default(false);
            $table->string('status')->default('new')->index();
            $table->json('internal_notes')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('applicants');
    }
};
