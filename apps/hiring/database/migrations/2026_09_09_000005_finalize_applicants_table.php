<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('applicants', 'reference_number')) {
            Schema::table('applicants', function (Blueprint $table) {
                $table->string('reference_number', 30)->nullable();
            });
        }

        $this->backfillReferenceNumbers();

        Schema::table('applicants', function (Blueprint $table) {
            $table->string('reference_number', 30)->nullable(false)->change();
        });

        DB::table('applicants')
            ->where('email', '<>', DB::raw('LOWER(TRIM(email))'))
            ->update(['email' => DB::raw('LOWER(TRIM(email))')]);

        DB::table('applicants')->where('status', 'New')->update(['status' => 'new']);
        DB::table('applicants')->where('status', 'Reviewing')->update(['status' => 'reviewing']);
        DB::table('applicants')->where('status', 'Shortlisted')->update(['status' => 'shortlisted']);
        DB::table('applicants')->where('status', 'Interview')->update(['status' => 'shortlisted']);
        DB::table('applicants')->where('status', 'Accepted')->update(['status' => 'selected']);
        DB::table('applicants')->where('status', 'Declined')->update(['status' => 'declined']);

        Schema::table('applicants', function (Blueprint $table) {
            $table->string('status')->default('new')->change();
            $table->dropIndex(['email']);
            $table->unique('email');
            $table->unique('reference_number');
            $table->index('region');
            $table->index('created_at');
        });

        $legacyColumns = array_values(array_filter([
            'location',
            'ai_experience',
            'hope_to_gain_or_contribute',
            'can_commit',
            'consent',
            'internal_notes',
            'applied_at',
            'january_availability',
        ], fn (string $column): bool => Schema::hasColumn('applicants', $column)));

        if ($legacyColumns !== []) {
            Schema::table('applicants', function (Blueprint $table) use ($legacyColumns) {
                $table->dropColumn($legacyColumns);
            });
        }
    }

    public function down(): void
    {
        Schema::table('applicants', function (Blueprint $table) {
            $table->dropUnique(['email']);
            $table->dropUnique(['reference_number']);
            $table->dropIndex(['region']);
            $table->dropIndex(['created_at']);
            $table->index('email');
            $table->dropColumn('reference_number');

            $table->string('location')->nullable();
            $table->text('ai_experience')->nullable();
            $table->text('hope_to_gain_or_contribute')->nullable();
            $table->boolean('can_commit')->default(false);
            $table->boolean('consent')->default(false);
            $table->json('internal_notes')->nullable();
            $table->timestamp('applied_at')->nullable();
        });
    }

    private function backfillReferenceNumbers(): void
    {
        DB::table('applicants')
            ->select(['id', 'created_at'])
            ->orderBy('id')
            ->get()
            ->each(function (object $applicant): void {
                $year = $applicant->created_at
                    ? (int) date('Y', strtotime((string) $applicant->created_at))
                    : (int) now()->format('Y');

                $sequence = DB::table('application_sequences')->where('year', $year)->first();
                $number = $sequence ? (int) $sequence->next_number : 1;

                if ($sequence) {
                    DB::table('application_sequences')->where('year', $year)->update([
                        'next_number' => $number + 1,
                        'updated_at' => now(),
                    ]);
                } else {
                    DB::table('application_sequences')->insert([
                        'year' => $year,
                        'next_number' => 2,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                DB::table('applicants')->where('id', $applicant->id)->update([
                    'reference_number' => sprintf('SOTG-%d-%05d', $year, $number),
                ]);
            });
    }
};
