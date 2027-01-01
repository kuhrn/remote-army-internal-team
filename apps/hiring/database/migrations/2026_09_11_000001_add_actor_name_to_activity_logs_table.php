<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('activity_logs', function (Blueprint $table): void {
            $table->string('actor_name')->nullable();
        });

        DB::table('activity_logs')
            ->whereNull('actor_name')
            ->orderBy('id')
            ->get(['id', 'actor_user_id'])
            ->each(function (object $log): void {
                if ($log->actor_user_id === null) {
                    return;
                }

                $actorName = DB::table('users')->where('id', $log->actor_user_id)->value('name');

                if ($actorName !== null) {
                    DB::table('activity_logs')
                        ->where('id', $log->id)
                        ->update(['actor_name' => $actorName]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('activity_logs', function (Blueprint $table): void {
            $table->dropColumn('actor_name');
        });
    }
};
