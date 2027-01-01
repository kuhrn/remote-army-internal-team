<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('email_settings', function (Blueprint $table): void {
            $table->id();
            $table->boolean('enabled')->default(false);
            $table->string('host');
            $table->unsignedInteger('port');
            $table->string('encryption', 10)->default('tls');
            $table->string('username')->nullable();
            $table->text('password')->nullable();
            $table->string('from_address', 160);
            $table->string('from_name', 120);
            $table->string('reply_to', 160)->nullable();
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('email_settings');
    }
};
