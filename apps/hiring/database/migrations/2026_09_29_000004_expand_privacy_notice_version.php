<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('applicants', function (Blueprint $table): void {
            $table->string('privacy_notice_version', 120)->nullable()->change();
        });
    }

    public function down(): void
    {
        // Retain the wider column so historical consent versions cannot be truncated.
    }
};
