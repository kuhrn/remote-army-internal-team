<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('users', 'deleted_at')) {
            return;
        }

        $legacyUsers = DB::table('users')
            ->whereNotNull('deleted_at')
            ->get(['id', 'name', 'email', 'role']);

        foreach ($legacyUsers as $legacyUser) {
            $this->snapshotLegacyUserInActivityLogs($legacyUser);
        }

        if (Schema::hasTable('sessions')) {
            DB::table('sessions')
                ->whereIn('user_id', $legacyUsers->pluck('id')->all())
                ->delete();
        }

        DB::table('users')->whereNotNull('deleted_at')->delete();

        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('deleted_at');
        });
    }

    public function down(): void
    {
        // This forward migration intentionally does not reintroduce soft deletion.
    }

    private function snapshotLegacyUserInActivityLogs(object $legacyUser): void
    {
        if (! Schema::hasTable('activity_logs')) {
            return;
        }

        DB::table('activity_logs')
            ->where('subject_type', 'App\\Models\\User')
            ->where('subject_id', $legacyUser->id)
            ->get(['id', 'metadata'])
            ->each(function (object $log) use ($legacyUser): void {
                $metadata = $log->metadata ? json_decode((string) $log->metadata, true) : [];
                $metadata = is_array($metadata) ? $metadata : [];
                $metadata['target_user_id'] ??= $legacyUser->id;
                $metadata['target_name'] ??= $legacyUser->name;
                $metadata['target_email'] ??= $legacyUser->email;
                $metadata['target_role'] ??= $legacyUser->role;

                DB::table('activity_logs')
                    ->where('id', $log->id)
                    ->update(['metadata' => json_encode($metadata, JSON_THROW_ON_ERROR)]);
            });
    }
};
