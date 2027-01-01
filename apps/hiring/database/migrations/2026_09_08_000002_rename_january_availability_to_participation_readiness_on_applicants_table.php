<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('applicants', 'january_availability') && ! Schema::hasColumn('applicants', 'participation_readiness')) {
            Schema::table('applicants', function (Blueprint $table) {
                $table->renameColumn('january_availability', 'participation_readiness');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('applicants', 'participation_readiness') && ! Schema::hasColumn('applicants', 'january_availability')) {
            Schema::table('applicants', function (Blueprint $table) {
                $table->renameColumn('participation_readiness', 'january_availability');
            });
        }
    }
};
