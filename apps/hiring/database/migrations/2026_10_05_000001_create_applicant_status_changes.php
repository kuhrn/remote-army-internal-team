<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applicant_status_changes', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('applicant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('actor_name', 120);
            $table->string('confirmation_key', 64)->unique();
            $table->string('from_status', 40);
            $table->string('to_status', 40);
            $table->string('recipient', 160);
            $table->string('subject');
            $table->text('message');
            $table->string('delivery_status', 20)->default('pending');
            $table->unsignedInteger('attempts')->default(0);
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
        });
        // Newly received applications now enter the six-stage workflow under review.
        DB::table('applicants')->where('status', 'new')->update(['status' => 'reviewing']);
    }

    public function down(): void
    {
        Schema::dropIfExists('applicant_status_changes');
    }
};
