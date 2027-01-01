<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applicant_status_definitions', function (Blueprint $table): void {
            $table->id();
            $table->string('key', 40)->unique();
            $table->string('label', 80)->unique();
            $table->string('tone', 12);
            $table->unsignedInteger('sort_order')->default(10);
            $table->boolean('enabled')->default(true);
            $table->boolean('is_default')->default(false);
            $table->string('email_heading', 120);
            $table->text('email_footer')->nullable();
            $table->string('subject_template', 160);
            $table->text('message_template');
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
        foreach (config('applicant_statuses') as $definition) {
            DB::table('applicant_status_definitions')->insert([...$definition, 'created_at' => now(), 'updated_at' => now()]);
        }
        Schema::table('applicant_status_changes', function (Blueprint $table): void {
            $table->json('presentation')->nullable();
        });
        // Messages saved before customizable designs keep the original appearance.
        $labels = \App\Enums\ApplicantStatus::labels();
        DB::table('applicant_status_changes')->orderBy('id')->chunkById(200, function ($changes) use ($labels): void {
            foreach ($changes as $change) {
                DB::table('applicant_status_changes')->where('id', $change->id)->update([
                    'presentation' => json_encode(['label' => $labels[$change->to_status] ?? $change->to_status,
                        'tone' => 'olive', 'heading' => 'Remote Army PH', 'footer' => '']),
                ]);
            }
        });
    }

    public function down(): void
    {
        Schema::table('applicant_status_changes', fn (Blueprint $table) => $table->dropColumn('presentation'));
        Schema::dropIfExists('applicant_status_definitions');
    }
};
