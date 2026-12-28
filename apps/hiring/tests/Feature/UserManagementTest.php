<?php

namespace Tests\Feature;

use App\Enums\ActivityEvent;
use App\Enums\ApplicantStatus;
use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Models\ActivityLog;
use App\Models\Applicant;
use App\Models\ApplicantNote;
use App\Models\User;
use App\Services\ActivityLogger;
use App\Services\UserManagementService;
use Database\Seeders\InitialDeveloperSeeder;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class UserManagementTest extends TestCase
{
    use RefreshDatabase;

    public function test_initial_developer_seeder_promotes_existing_account_without_resetting_password(): void
    {
        config()->set('application.initial_developer_email', 'markjandoc@gmail.com');
        $user = $this->user(UserRole::MANAGER, UserStatus::INACTIVE, [
            'email' => 'markjandoc@gmail.com',
            'password' => 'OriginalPassword!123',
        ]);
        $originalHash = $user->getRawOriginal('password');

        $this->seed(InitialDeveloperSeeder::class);
        $this->seed(InitialDeveloperSeeder::class);

        $user->refresh();

        $this->assertSame(UserRole::DEVELOPER, $user->role);
        $this->assertSame(UserStatus::ACTIVE, $user->status);
        $this->assertSame($originalHash, $user->getRawOriginal('password'));
        $this->assertSame(1, User::query()->where('email', 'markjandoc@gmail.com')->count());
    }

    public function test_developer_can_manage_all_user_roles_and_activity_logs(): void
    {
        $developer = $this->user(UserRole::DEVELOPER);

        $this->actingAs($developer)
            ->get('/admin/users')
            ->assertOk()
            ->assertSee('User Management');

        $this->actingAs($developer)
            ->get('/admin/activity-logs')
            ->assertOk();

        foreach ([UserRole::MANAGER, UserRole::SUPER_ADMIN, UserRole::DEVELOPER] as $role) {
            $this->actingAs($developer)
                ->post('/admin/users', $this->userPayload($role))
                ->assertRedirect('/admin/users');
        }

        $this->assertDatabaseCount('users', 4);
        $this->assertDatabaseHas('users', ['role' => UserRole::DEVELOPER->value]);
        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::USER_CREATED->value]);
    }

    public function test_developer_can_edit_manager_super_admin_and_developer_accounts(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'primary@example.com']);
        $manager = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'managed-manager@example.com']);
        $superAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'managed-super@example.com']);
        $secondDeveloper = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'managed-developer@example.com']);

        foreach ([$manager, $superAdmin, $secondDeveloper] as $target) {
            $this->actingAs($developer)
                ->put('/admin/users/'.$target->id, $this->userUpdatePayload($target, ['name' => 'Updated '.$target->name]))
                ->assertRedirect('/admin/users');
        }

        $this->assertDatabaseHas('users', ['id' => $manager->id, 'name' => 'Updated '.$manager->name]);
        $this->assertDatabaseHas('users', ['id' => $superAdmin->id, 'name' => 'Updated '.$superAdmin->name]);
        $this->assertDatabaseHas('users', ['id' => $secondDeveloper->id, 'name' => 'Updated '.$secondDeveloper->name]);
    }

    public function test_super_admin_can_manage_managers_but_not_privileged_accounts(): void
    {
        $superAdmin = $this->user(UserRole::SUPER_ADMIN);
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'developer@example.com']);
        $otherSuperAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'other-super@example.com']);
        $manager = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'manager@example.com']);

        $this->actingAs($superAdmin)->get('/admin/users')->assertOk();
        $this->actingAs($superAdmin)
            ->post('/admin/users', $this->userPayload(UserRole::MANAGER))
            ->assertRedirect('/admin/users');

        $this->actingAs($superAdmin)
            ->post('/admin/users', $this->userPayload(UserRole::SUPER_ADMIN))
            ->assertForbidden();
        $this->actingAs($superAdmin)
            ->post('/admin/users', $this->userPayload(UserRole::DEVELOPER))
            ->assertForbidden();

        $this->actingAs($superAdmin)
            ->put('/admin/users/'.$superAdmin->id, $this->userUpdatePayload($superAdmin, ['role' => UserRole::MANAGER->value]))
            ->assertForbidden();

        $this->actingAs($superAdmin)->get('/admin/users/'.$developer->id.'/edit')->assertNotFound();
        $this->actingAs($superAdmin)->get('/admin/users/'.$otherSuperAdmin->id.'/edit')->assertForbidden();
        $this->actingAs($superAdmin)->put('/admin/users/'.$developer->id, $this->userUpdatePayload($developer))->assertNotFound();
        $this->actingAs($superAdmin)->patch('/admin/users/'.$developer->id.'/status', ['status' => UserStatus::DISABLED->value])->assertNotFound();
        $this->actingAs($superAdmin)->patch('/admin/users/'.$otherSuperAdmin->id.'/status', ['status' => UserStatus::DISABLED->value])->assertForbidden();

        $this->actingAs($superAdmin)
            ->put('/admin/users/'.$manager->id, $this->userUpdatePayload($manager, ['name' => 'Updated Manager']))
            ->assertRedirect('/admin/users');
        $this->actingAs($superAdmin)
            ->patch('/admin/users/'.$manager->id.'/status', ['status' => UserStatus::DISABLED->value])
            ->assertRedirect();
        $this->assertDatabaseHas('users', ['id' => $manager->id, 'status' => UserStatus::DISABLED->value]);
    }

    public function test_super_admin_cannot_see_developer_accounts_in_lists_search_or_role_filters(): void
    {
        $superAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'admin@example.com']);
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, [
            'name' => 'Mark Jandoc',
            'email' => 'markjandoc@gmail.com',
        ]);
        $manager = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'manager@example.com']);

        $this->actingAs($superAdmin)
            ->get('/admin/users')
            ->assertOk()
            ->assertSee($superAdmin->email)
            ->assertSee($manager->email)
            ->assertSee('Showing 2 users.')
            ->assertDontSee($developer->name)
            ->assertDontSee($developer->email)
            ->assertDontSee('value="developer"', false);

        foreach (['mark', 'markjandoc', $developer->email, 'developer'] as $search) {
            $this->actingAs($superAdmin)
                ->get('/admin/users?search='.urlencode($search))
                ->assertOk()
                ->assertDontSee($developer->name)
                ->assertDontSee('<span class="table-primary table-email">'.$developer->email.'</span>', false);
        }

        $this->actingAs($superAdmin)
            ->get('/admin/users?role=developer')
            ->assertOk()
            ->assertDontSee($developer->name)
            ->assertDontSee($developer->email)
            ->assertDontSee('value="developer"', false);

        $this->actingAs($superAdmin)
            ->get('/admin/users/create')
            ->assertOk()
            ->assertSee('value="manager"', false)
            ->assertDontSee('value="developer"', false)
            ->assertDontSee('value="super_admin"', false);
    }

    public function test_super_admin_gets_not_found_for_direct_developer_resource_routes(): void
    {
        $superAdmin = $this->user(UserRole::SUPER_ADMIN);
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, [
            'name' => 'Protected Developer',
            'email' => 'protected-developer@example.com',
        ]);

        $this->actingAs($superAdmin)->get('/admin/users/'.$developer->id.'/edit')->assertNotFound();
        $this->actingAs($superAdmin)->put('/admin/users/'.$developer->id, $this->userUpdatePayload($developer))->assertNotFound();
        $this->actingAs($superAdmin)->patch('/admin/users/'.$developer->id.'/status', ['status' => UserStatus::DISABLED->value])->assertNotFound();
        $this->actingAs($superAdmin)->get('/admin/users/'.$developer->id.'/delete')->assertNotFound();
        $this->actingAs($superAdmin)->delete('/admin/users/'.$developer->id)->assertNotFound();

        $this->assertDatabaseHas('users', [
            'id' => $developer->id,
            'name' => 'Protected Developer',
            'email' => 'protected-developer@example.com',
            'role' => UserRole::DEVELOPER->value,
            'status' => UserStatus::ACTIVE->value,
        ]);
    }

    public function test_developer_can_see_search_and_filter_all_user_roles(): void
    {
        $developer = $this->user(UserRole::DEVELOPER);
        $otherDeveloper = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'other-developer@example.com']);
        $superAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'visible-super@example.com']);
        $manager = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'visible-manager@example.com']);

        $this->actingAs($developer)
            ->get('/admin/users?search=other-developer@example.com&role=developer')
            ->assertOk()
            ->assertSee($otherDeveloper->email)
            ->assertDontSee($superAdmin->email)
            ->assertDontSee($manager->email)
            ->assertSee('value="developer"', false);
    }

    public function test_manager_cannot_access_user_management_activity_logs_or_csv_but_can_manage_applicants(): void
    {
        $manager = $this->user(UserRole::MANAGER);
        $applicant = Applicant::factory()->create();
        $otherUser = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'other-manager@example.com']);

        $this->actingAs($manager)->get('/admin/users')->assertForbidden();
        $this->actingAs($manager)->get('/admin/users/create')->assertForbidden();
        $this->actingAs($manager)->get('/admin/users/'.$otherUser->id.'/edit')->assertForbidden();
        $this->actingAs($manager)->post('/admin/users', $this->userPayload(UserRole::MANAGER))->assertForbidden();
        $this->actingAs($manager)->get('/admin/activity-logs')->assertForbidden();
        $this->actingAs($manager)->get('/admin/applications/export')->assertForbidden();
        $this->actingAs($manager)->get('/admin/applications')->assertOk()->assertDontSee('Export CSV');

        $this->actingAs($manager)->get('/admin/applications/'.$applicant->reference_number)->assertOk();
        $this->actingAs($manager);
        $this->confirmApplicantStatus($applicant, ApplicantStatus::REVIEWING->value);
        $this->actingAs($manager)
            ->post('/admin/applications/'.$applicant->reference_number.'/notes', ['note' => 'Manager review note.'])
            ->assertRedirect();

        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::APPLICANT_STATUS_CHANGED->value]);
        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::APPLICANT_NOTE_ADDED->value]);
    }

    public function test_developer_safety_rules_protect_self_and_last_active_developer(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'first-developer@example.com']);

        $this->actingAs($developer)
            ->patch('/admin/users/'.$developer->id.'/status', ['status' => UserStatus::INACTIVE->value])
            ->assertForbidden();
        $this->actingAs($developer)
            ->put('/admin/users/'.$developer->id, $this->userUpdatePayload($developer, ['role' => UserRole::MANAGER->value]))
            ->assertForbidden();

        $secondDeveloper = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'second-developer@example.com']);

        $this->actingAs($secondDeveloper)
            ->patch('/admin/users/'.$developer->id.'/status', ['status' => UserStatus::INACTIVE->value])
            ->assertRedirect();
        $this->actingAs($secondDeveloper)
            ->patch('/admin/users/'.$developer->id.'/status', ['status' => UserStatus::ACTIVE->value])
            ->assertRedirect();
        $this->actingAs($developer)
            ->patch('/admin/users/'.$secondDeveloper->id.'/status', ['status' => UserStatus::INACTIVE->value])
            ->assertRedirect();

        $this->expectException(AuthorizationException::class);
        app(UserManagementService::class)->updateStatus(
            User::make(['role' => UserRole::DEVELOPER, 'status' => UserStatus::ACTIVE]),
            $developer->fresh(),
            UserStatus::INACTIVE->value
        );
    }

    public function test_developer_can_modify_a_second_developer_when_another_active_developer_remains(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'primary-developer@example.com']);
        $secondDeveloper = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'secondary-developer@example.com']);

        $this->actingAs($developer)
            ->put('/admin/users/'.$secondDeveloper->id, $this->userUpdatePayload($secondDeveloper, ['role' => UserRole::MANAGER->value]))
            ->assertRedirect('/admin/users');
    }

    public function test_inactive_or_disabled_users_cannot_login_and_existing_sessions_are_terminated(): void
    {
        $inactive = $this->user(UserRole::MANAGER, UserStatus::INACTIVE, ['email' => 'inactive@example.com']);
        $disabled = $this->user(UserRole::MANAGER, UserStatus::DISABLED, ['email' => 'disabled@example.com']);

        foreach ([$inactive, $disabled] as $user) {
            $this->from('/admin/login')
                ->post('/admin/login', ['email' => $user->email, 'password' => 'password'])
                ->assertRedirect('/admin/login')
                ->assertSessionHasErrors('email');
        }

        $active = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'session-user@example.com']);
        $this->actingAs($active);
        $active->forceFill(['status' => UserStatus::DISABLED])->save();

        $this->get('/admin/dashboard')
            ->assertRedirect('/admin/login')
            ->assertSessionHasErrors('email');
        $this->assertGuest();
    }

    public function test_forced_password_change_blocks_admin_pages_until_password_is_changed(): void
    {
        $user = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, [
            'email' => 'forced@example.com',
            'password' => 'TemporaryPassword!123',
            'must_change_password' => true,
        ]);

        $this->post('/admin/login', [
            'email' => $user->email,
            'password' => 'TemporaryPassword!123',
        ])->assertRedirect('/admin/account/change-password');

        $this->assertAuthenticatedAs($user);
        $this->get('/admin/account/change-password')
            ->assertOk()
            ->assertSee('Change Your Temporary Password')
            ->assertSee('temporary password')
            ->assertSee('data-password-toggle="current_password"', false)
            ->assertSee('data-password-toggle="password"', false)
            ->assertSee('data-password-toggle="password_confirmation"', false)
            ->assertSee('Dashboard')
            ->assertSee('Applications');
        $this->get('/admin/dashboard')->assertRedirect('/admin/account/change-password');
        $this->get('/admin/applications')->assertRedirect('/admin/account/change-password');
        $this->get('/admin/users')->assertRedirect('/admin/account/change-password');
        $this->get('/admin/activity-logs')->assertRedirect('/admin/account/change-password');
        $sessionTokenBefore = $this->app['session']->token();

        $this->from('/admin/account/change-password')->put('/admin/account/change-password', [
            'current_password' => 'wrong-current-password',
            'password' => 'NewSecurePassword!456',
            'password_confirmation' => 'NewSecurePassword!456',
        ])->assertRedirect('/admin/account/change-password')
            ->assertSessionHasErrors('current_password');

        $user->refresh();
        $this->assertTrue($user->must_change_password);

        $this->from('/admin/account/change-password')->put('/admin/account/change-password', [
            'current_password' => 'TemporaryPassword!123',
            'password' => 'NewSecurePassword!456',
            'password_confirmation' => 'DifferentSecurePassword!456',
        ])->assertRedirect('/admin/account/change-password')
            ->assertSessionHasErrors('password');

        $user->refresh();
        $this->assertTrue($user->must_change_password);

        $this->from('/admin/account/change-password')->put('/admin/account/change-password', [
            'current_password' => 'TemporaryPassword!123',
            'password' => 'NewSecurePassword!456',
            'password_confirmation' => 'NewSecurePassword!456',
        ])->assertRedirect('/admin/dashboard');

        $user->refresh();
        $this->assertFalse($user->must_change_password);
        $this->assertTrue(Hash::check('NewSecurePassword!456', $user->password));
        $this->assertNotNull($user->last_login_at);
        $this->assertNotSame($sessionTokenBefore, $this->app['session']->token());
        $this->get('/admin/dashboard')->assertOk();
        $this->get('/admin/applications')->assertOk();

        $this->post('/admin/logout')->assertRedirect('/admin/login');
        $this->assertDatabaseHas('activity_logs', [
            'actor_user_id' => $user->id,
            'event' => ActivityEvent::USER_LOGIN->value,
        ]);
        $this->assertDatabaseHas('activity_logs', [
            'actor_user_id' => $user->id,
            'event' => ActivityEvent::USER_LOGOUT->value,
        ]);
    }

    public function test_super_admin_and_manager_see_workspace_navigation_during_password_change(): void
    {
        foreach ([UserRole::SUPER_ADMIN, UserRole::MANAGER] as $role) {
            $user = $this->user($role, UserStatus::ACTIVE, [
                'email' => $role->value.'-workspace@example.com',
                'must_change_password' => true,
            ]);

            $this->actingAs($user)
                ->get('/admin/account/change-password')
                ->assertOk()
                ->assertSee('Dashboard')
                ->assertSee('Applications');
        }
    }

    public function test_account_allows_name_and_password_changes_without_role_or_email_self_service(): void
    {
        $user = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'account@example.com']);

        $this->actingAs($user)
            ->patch('/admin/account/profile', ['name' => 'Renamed Account'])
            ->assertRedirect();
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'Renamed Account', 'email' => 'account@example.com']);

        $this->actingAs($user)
            ->put('/admin/users/'.$user->id, $this->userUpdatePayload($user, ['email' => 'changed@example.com']))
            ->assertForbidden();
    }

    public function test_activity_log_page_is_filtered_and_sensitive_values_are_not_recorded(): void
    {
        $developer = $this->user(UserRole::DEVELOPER);
        $applicant = Applicant::factory()->create();

        $this->actingAs($developer)->post('/admin/users', $this->userPayload(UserRole::MANAGER, ['email' => 'created-manager@example.com']))->assertRedirect();
        $this->actingAs($developer);
        $this->confirmApplicantStatus($applicant, ApplicantStatus::INTERVIEW_SCHEDULED->value);
        $this->actingAs($developer)->post('/admin/applications/'.$applicant->reference_number.'/notes', ['note' => 'Private note body must not be logged.'])->assertRedirect();
        $this->actingAs($developer)->post('/admin/applications/export', ['confirm_export' => 1])->assertOk();

        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::USER_CREATED->value]);
        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::APPLICANT_STATUS_CHANGED->value]);
        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::APPLICANT_NOTE_ADDED->value]);
        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::APPLICANT_CSV_EXPORTED->value]);

        $logText = json_encode(ActivityLog::query()->get()->toArray(), JSON_THROW_ON_ERROR);
        $this->assertStringNotContainsString('Private note body must not be logged.', $logText);
        $this->assertStringNotContainsString('StrongPassword!123', $logText);

        $this->actingAs($developer)
            ->get('/admin/activity-logs?event='.ActivityEvent::APPLICANT_STATUS_CHANGED->value)
            ->assertOk()
            ->assertSee('Applicant status changed');
    }

    public function test_super_admin_sees_generic_developer_activity_without_developer_metadata(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, [
            'name' => 'Hidden Developer',
            'email' => 'hidden-developer@example.com',
        ]);
        $superAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'activity-admin@example.com']);

        app(ActivityLogger::class)->log(
            ActivityEvent::USER_LOGIN,
            $developer,
            null,
            'Developer activity description.',
            [
                'actor_user_id' => $developer->id,
                'actor_name' => $developer->name,
                'actor_email' => $developer->email,
                'actor_role' => UserRole::DEVELOPER->value,
            ]
        );

        $this->actingAs($developer)
            ->get('/admin/activity-logs')
            ->assertOk()
            ->assertSee($developer->name)
            ->assertSee($developer->email)
            ->assertSee('actor email');

        $this->actingAs($superAdmin)
            ->get('/admin/activity-logs')
            ->assertOk()
            ->assertSee('System Administrator')
            ->assertDontSee('value="'.$developer->id.'"', false)
            ->assertDontSee($developer->name)
            ->assertDontSee($developer->email)
            ->assertDontSee('actor email')
            ->assertDontSee('actor role')
            ->assertDontSee('actor user id: '.$developer->id);

        $this->actingAs($superAdmin)
            ->get('/admin/activity-logs?user_id='.$developer->id)
            ->assertOk()
            ->assertSee('Showing 0 activities.')
            ->assertDontSee($developer->name)
            ->assertDontSee($developer->email)
            ->assertDontSee('actor user id: '.$developer->id);
    }

    public function test_developer_can_create_easy_temporary_passwords_for_each_role(): void
    {
        $developer = $this->user(UserRole::DEVELOPER);
        $accounts = [
            [UserRole::MANAGER, 'easy-manager@example.com', '1234'],
            [UserRole::SUPER_ADMIN, 'easy-super@example.com', 'test123'],
            [UserRole::DEVELOPER, 'easy-developer@example.com', 'user2026'],
        ];

        foreach ($accounts as [$role, $email, $password]) {
            $this->actingAs($developer)
                ->post('/admin/users', $this->userPayload($role, [
                    'email' => $email,
                    'temporary_password' => $password,
                    'temporary_password_confirmation' => $password,
                ]))
                ->assertRedirect('/admin/users');

            $created = User::query()->where('email', $email)->firstOrFail();
            $this->assertTrue(Hash::check($password, $created->password));
            $this->assertNotSame($password, $created->getRawOriginal('password'));
            $this->assertTrue($created->must_change_password);
        }
    }

    public function test_developer_temporary_password_requires_at_least_four_characters_and_confirmation(): void
    {
        $developer = $this->user(UserRole::DEVELOPER);

        $this->actingAs($developer)
            ->post('/admin/users', $this->userPayload(UserRole::MANAGER, [
                'email' => 'three-character@example.com',
                'temporary_password' => '123',
                'temporary_password_confirmation' => '123',
            ]))
            ->assertSessionHasErrors('temporary_password');

        $this->actingAs($developer)
            ->post('/admin/users', $this->userPayload(UserRole::MANAGER, [
                'email' => 'missing-confirmation@example.com',
                'temporary_password' => '1234',
            ]))
            ->assertSessionHasErrors('temporary_password');
    }

    public function test_temporary_password_change_is_checked_and_defaults_to_true(): void
    {
        $developer = $this->user(UserRole::DEVELOPER);

        $this->actingAs($developer)
            ->get('/admin/users/create')
            ->assertOk()
            ->assertSee('Require password change on first login')
            ->assertSee('name="must_change_password" value="1"', false)
            ->assertSee('checked', false);

        $payload = $this->userPayload(UserRole::MANAGER, [
            'email' => 'default-password-change@example.com',
        ]);
        unset($payload['must_change_password']);

        $this->actingAs($developer)
            ->post('/admin/users', $payload)
            ->assertRedirect('/admin/users');

        $this->assertDatabaseHas('users', [
            'email' => 'default-password-change@example.com',
            'must_change_password' => true,
        ]);
    }

    public function test_permanent_password_change_keeps_the_stronger_password_rule(): void
    {
        $user = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, [
            'email' => 'permanent-password@example.com',
            'password' => 'TemporaryPassword!123',
            'must_change_password' => true,
        ]);

        $this->actingAs($user)
            ->put('/admin/account/change-password', [
                'current_password' => 'TemporaryPassword!123',
                'password' => '1234',
                'password_confirmation' => '1234',
            ])
            ->assertSessionHasErrors('password');

        $this->assertDatabaseHas('users', ['id' => $user->id, 'must_change_password' => true]);
    }

    public function test_developer_can_permanently_delete_users_and_preserve_history(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'delete-developer@example.com']);
        $manager = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, [
            'email' => 'delete-manager@example.com',
            'created_by' => $developer->id,
        ]);
        $createdUser = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, [
            'email' => 'created-by-deleted-manager@example.com',
            'created_by' => $manager->id,
        ]);
        $applicant = Applicant::factory()->create();
        $note = ApplicantNote::factory()->create([
            'applicant_id' => $applicant->id,
            'user_id' => $manager->id,
            'author_name' => $manager->name,
            'note' => 'Historical note remains after permanent deletion.',
        ]);
        $historicalLog = app(ActivityLogger::class)->log(
            ActivityEvent::USER_LOGIN,
            $manager,
            $manager,
            'Historical login record.'
        );

        $this->actingAs($developer)
            ->get('/admin/users/'.$manager->id.'/delete')
            ->assertOk()
            ->assertSee('Permanently Delete User?')
            ->assertSee('This action cannot be undone.')
            ->assertSee($manager->email);

        config()->set('session.driver', 'database');
        DB::table('sessions')->insert([
            'id' => 'deleted-user-session',
            'user_id' => $manager->id,
            'payload' => 'target',
            'last_activity' => time(),
        ]);
        DB::table('sessions')->insert([
            'id' => 'remaining-user-session',
            'user_id' => $developer->id,
            'payload' => 'developer',
            'last_activity' => time(),
        ]);

        $this->actingAs($developer)
            ->delete('/admin/users/'.$manager->id)
            ->assertRedirect('/admin/users');

        $this->assertDatabaseMissing('users', ['id' => $manager->id]);
        $this->assertDatabaseHas('users', ['id' => $createdUser->id, 'created_by' => null]);
        $this->assertDatabaseHas('applicant_notes', [
            'id' => $note->id,
            'user_id' => null,
            'author_name' => $manager->name,
        ]);
        $this->assertDatabaseHas('activity_logs', [
            'id' => $historicalLog->id,
            'actor_user_id' => null,
            'actor_name' => $manager->name,
        ]);
        $this->assertDatabaseHas('activity_logs', [
            'actor_user_id' => $developer->id,
            'event' => ActivityEvent::USER_DELETED->value,
            'subject_id' => $manager->id,
        ]);
        $this->assertDatabaseMissing('sessions', ['id' => 'deleted-user-session']);
        $this->assertDatabaseHas('sessions', ['id' => 'remaining-user-session']);

        $this->actingAs($developer)
            ->get('/admin/users')
            ->assertOk()
            ->assertDontSee($manager->email);
        $this->actingAs($developer)
            ->get('/admin/activity-logs?event='.ActivityEvent::USER_DELETED->value)
            ->assertOk()
            ->assertSee($manager->name);
        $this->actingAs($developer)
            ->get('/admin/activity-logs?event='.ActivityEvent::USER_LOGIN->value)
            ->assertOk()
            ->assertSee($manager->name);
        $this->actingAs($developer)
            ->get('/admin/applications/'.$applicant->reference_number)
            ->assertOk()
            ->assertSee($manager->name);

        $this->from('/admin/login')
            ->post('/admin/login', ['email' => $manager->email, 'password' => 'password'])
            ->assertRedirect('/admin/login')
            ->assertSessionHasErrors('email');
    }

    public function test_developer_can_delete_privileged_accounts_but_not_self_or_last_active_developer(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'delete-primary@example.com']);
        $secondDeveloper = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'delete-secondary@example.com']);
        $superAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'delete-super@example.com']);

        $this->actingAs($developer)
            ->delete('/admin/users/'.$developer->id)
            ->assertForbidden();
        $this->actingAs($developer)
            ->delete('/admin/users/'.$superAdmin->id)
            ->assertRedirect('/admin/users');
        $this->assertDatabaseMissing('users', ['id' => $superAdmin->id]);

        $this->actingAs($developer)
            ->delete('/admin/users/'.$secondDeveloper->id)
            ->assertRedirect('/admin/users');
        $this->assertDatabaseMissing('users', ['id' => $secondDeveloper->id]);

        $this->expectException(AuthorizationException::class);
        app(UserManagementService::class)->delete(
            User::make(['role' => UserRole::DEVELOPER, 'status' => UserStatus::ACTIVE]),
            $developer->fresh()
        );
    }

    public function test_super_admin_and_manager_cannot_delete_any_user(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'delete-target-developer@example.com']);
        $superAdmin = $this->user(UserRole::SUPER_ADMIN, UserStatus::ACTIVE, ['email' => 'delete-actor-super@example.com']);
        $manager = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'delete-actor-manager@example.com']);

        $this->actingAs($superAdmin)
            ->delete('/admin/users/'.$manager->id)
            ->assertForbidden();
        $this->actingAs($superAdmin)
            ->delete('/admin/users/'.$superAdmin->id)
            ->assertForbidden();
        $this->actingAs($superAdmin)
            ->delete('/admin/users/'.$developer->id)
            ->assertNotFound();
        $this->actingAs($manager)
            ->delete('/admin/users/'.$developer->id)
            ->assertForbidden();
    }

    public function test_deleted_authenticated_user_is_terminated_on_the_next_protected_request(): void
    {
        $target = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, ['email' => 'session-delete-target@example.com']);
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'session-delete-developer@example.com']);

        $this->post('/admin/login', ['email' => $target->email, 'password' => 'password'])
            ->assertRedirect('/admin/dashboard');
        $target->delete();
        Auth::guard('web')->forgetUser();

        $this->get('/admin/dashboard')
            ->assertRedirect('/admin/login')
            ->assertSessionHasErrors('email');
        $this->assertGuest();

        $this->actingAs($developer)
            ->get('/admin/users')
            ->assertOk();
    }

    public function test_deleted_email_can_be_registered_again_as_a_new_user(): void
    {
        $developer = $this->user(UserRole::DEVELOPER, UserStatus::ACTIVE, ['email' => 'reuse-developer@example.com']);
        $oldUser = $this->user(UserRole::MANAGER, UserStatus::ACTIVE, [
            'email' => 'juan@example.com',
            'password' => 'OldPassword!123',
        ]);
        $oldId = $oldUser->id;

        $this->actingAs($developer)
            ->delete('/admin/users/'.$oldUser->id)
            ->assertRedirect('/admin/users');

        $this->assertDatabaseMissing('users', ['email' => 'juan@example.com']);
        $this->from('/admin/login')
            ->post('/admin/login', ['email' => 'juan@example.com', 'password' => 'OldPassword!123'])
            ->assertRedirect('/admin/login')
            ->assertSessionHasErrors('email');

        $this->actingAs($developer)
            ->post('/admin/users', $this->userPayload(UserRole::MANAGER, [
                'email' => ' JUAN@Example.com ',
                'temporary_password' => '1234',
                'temporary_password_confirmation' => '1234',
            ]))
            ->assertRedirect('/admin/users');

        $newUser = User::query()->where('email', 'juan@example.com')->firstOrFail();
        $this->assertNotSame($oldId, $newUser->id);
        $this->assertSame(UserStatus::ACTIVE, $newUser->status);
        $this->assertSame($developer->id, $newUser->created_by);
        $this->assertTrue(Hash::check('1234', $newUser->password));
        $this->assertFalse(Hash::check('OldPassword!123', $newUser->password));
        $this->assertTrue($newUser->must_change_password);
    }

    private function confirmApplicantStatus(Applicant $applicant, string $status): void
    {
        $token = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => $status]))->assertOk()->viewData('token');
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertRedirect()->assertSessionHasNoErrors();
    }

    private function user(UserRole $role, UserStatus $status = UserStatus::ACTIVE, array $overrides = []): User
    {
        return User::factory()->create(array_merge([
            'role' => $role->value,
            'status' => $status->value,
            'password' => 'password',
        ], $overrides));
    }

    private function userPayload(UserRole $role, array $overrides = []): array
    {
        return array_merge([
            'name' => $role->label().' Test User',
            'email' => $role->value.'-'.fake()->unique()->safeEmail(),
            'role' => $role->value,
            'status' => UserStatus::ACTIVE->value,
            'temporary_password' => 'StrongPassword!123',
            'temporary_password_confirmation' => 'StrongPassword!123',
            'must_change_password' => '1',
        ], $overrides);
    }

    private function userUpdatePayload(User $user, array $overrides = []): array
    {
        return array_merge([
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role?->value,
            'status' => $user->status?->value,
        ], $overrides);
    }
}
