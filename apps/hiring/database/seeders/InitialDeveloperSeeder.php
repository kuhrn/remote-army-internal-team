<?php

namespace Database\Seeders;

use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

class InitialDeveloperSeeder extends Seeder
{
    public function run(): void
    {
        $email = strtolower(trim((string) config('application.initial_developer_email')));

        if ($email === '') {
            throw new RuntimeException('INITIAL_DEVELOPER_EMAIL must be set before assigning the initial Developer.');
        }

        $user = User::query()->where('email', $email)->first();

        if ($user) {
            $user->forceFill([
                'role' => UserRole::DEVELOPER,
                'status' => UserStatus::ACTIVE,
            ])->save();

            return;
        }

        $adminEmail = strtolower(trim((string) env('ADMIN_EMAIL')));
        $name = trim((string) env('ADMIN_NAME'));
        $password = (string) env('ADMIN_PASSWORD');

        if ($adminEmail !== $email || $name === '' || $password === '') {
            throw new RuntimeException('The initial Developer does not exist. Set ADMIN_EMAIL to INITIAL_DEVELOPER_EMAIL and provide ADMIN_NAME and ADMIN_PASSWORD for controlled creation.');
        }

        User::create([
            'name' => $name,
            'email' => $email,
            'password' => Hash::make($password),
            'role' => UserRole::DEVELOPER,
            'status' => UserStatus::ACTIVE,
            'must_change_password' => true,
        ]);
    }
}
