<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->string('author_name')->nullable();
        });

        $this->backfillAuthorNames();

        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->dropForeign(['user_id']);
        });

        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->unsignedBigInteger('user_id')->nullable()->change();
        });

        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('applicant_notes')->whereNull('user_id')->exists()) {
            throw new RuntimeException('Cannot restore a required applicant_notes.user_id after user deletion.');
        }

        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->dropForeign(['user_id']);
        });

        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->unsignedBigInteger('user_id')->nullable(false)->change();
        });

        Schema::table('applicant_notes', function (Blueprint $table): void {
            $table->foreign('user_id')->references('id')->on('users')->restrictOnDelete();
            $table->dropColumn('author_name');
        });
    }

    private function backfillAuthorNames(): void
    {
        DB::table('applicant_notes')
            ->whereNull('author_name')
            ->orderBy('id')
            ->get(['id', 'user_id'])
            ->each(function (object $note): void {
                if ($note->user_id === null) {
                    return;
                }

                $authorName = DB::table('users')->where('id', $note->user_id)->value('name');

                if ($authorName !== null) {
                    DB::table('applicant_notes')
                        ->where('id', $note->id)
                        ->update(['author_name' => $authorName]);
                }
            });
    }
};
