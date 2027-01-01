<?php

namespace Tests\Feature;

use App\Enums\ActivityEvent;
use App\Enums\ApplicantStatus;
use App\Enums\UserRole;
use App\Mail\ApplicationReceived;
use App\Models\ActivityLog;
use App\Models\Applicant;
use App\Models\ApplicantNote;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class ApplicationFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
    }


    public function test_the_form_lists_every_question_and_the_privacy_notice(): void
    {
        $res = $this->get('/form-api/form')->assertOk();
        $fields = collect($res->json('fields'))->keyBy('field');
        $this->assertSame(array_keys(config('recruitment.fields')), $fields->keys()->all());
        $this->assertSame('WhatsApp Number', $fields['mobile_number']['label']);
        $this->assertSame(['20_hours', '40_hours'], array_column($fields['weekly_availability']['options'], 'key'));
        $this->assertContains('Technical VA / IT', array_column($fields['desired_position']['options'], 'label'));
        $this->assertTrue($fields['resume']['required']);
        $this->assertFalse($fields['portfolio']['required']);
        $res->assertJsonPath('privacy.version', config('privacy.version'))
            ->assertJsonPath('privacy.required_consent_text', config('privacy.required_consent_text'))
            ->assertJsonPath('privacy.contact_value', 'REQUIRES PRODUCTION CONFIGURATION');
    }

    public function test_bots_that_fill_the_hidden_field_are_refused_and_floods_are_slowed(): void
    {
        $this->post('/form-api/apply', [...$this->validPayload(), 'leave_empty' => 'x'])->assertJsonValidationErrors('form');
        $this->assertDatabaseCount('applicants', 0);
        Storage::disk('local')->assertDirectoryEmpty('applications');
        for ($i = 0; $i < 9; $i++) {
            $this->post('/form-api/apply', [])->assertUnprocessable();
        }
        $this->post('/form-api/apply', $this->validPayload())->assertTooManyRequests();
    }

    public function test_source_questions_and_uploads_are_required(): void
    {
        $this->post('/form-api/apply', [
            'full_name' => 'Test Applicant', 'email' => 'test@example.com',
            'mobile_number' => '+63 917 000 0000', 'privacy_consent' => '1',
        ])->assertJsonValidationErrors([
            'desired_position', 'work_experience', 'area_of_expertise', 'job_preferences',
            'weekly_availability', 'expected_hourly_rate', 'current_employment',
            'internet_speed', 'resume', 'intro_video_url', 'software_tools', 'happiest_memory',
        ])->assertJsonMissingValidationErrors(['portfolio']);
        Storage::disk('local')->assertDirectoryEmpty('applications');
    }

    public function test_valid_application_persists_all_structured_fields(): void
    {
        $this->post('/form-api/apply', $this->validPayload())->assertCreated()
            ->assertJsonPath('reference', 'RA-'.now()->year.'-00001');
        $this->assertDatabaseHas('applicants', [
            'reference_number' => 'RA-'.now()->year.'-00001',
            'email' => 'structured@example.com', 'desired_position' => 'general_va',
            'work_experience' => 'Three years in operations and two years as a Virtual Assistant.',
            'job_preferences' => 'Remote operations in ecommerce.',
            'weekly_availability' => '40_hours', 'expected_hourly_rate' => 'USD 10/hour',
            'current_employment' => 'Operations assistant, 20 hours per week.',
            'intro_video_url' => 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing',
            'software_tools' => 'HubSpot, Canva, Google Sheets.',
            'happiest_memory' => 'I completed my first client project. I learned to communicate clearly.',
            'privacy_consent' => true, 'marketing_consent' => true,
            'privacy_notice_version' => config('privacy.version'), 'status' => ApplicantStatus::REVIEWING->value,
        ]);
        $applicant = Applicant::query()->firstOrFail();
        foreach (['internet_speed', 'resume'] as $field) {
            Storage::disk('local')->assertExists($applicant->attachments[$field]['path']);
        }
        $this->assertArrayNotHasKey('portfolio', $applicant->attachments);
        $this->assertNull($applicant->city);
        $this->assertNull($applicant->reason_for_joining);
        $this->assertNotNull($applicant->privacy_consent_at);
        $this->assertNotNull($applicant->marketing_consent_at);
    }

    public function test_application_receipt_email_is_sent_when_enabled(): void
    {
        Mail::fake();
        config()->set('application.receipt_email_enabled', true);

        $this->post('/form-api/apply', $this->validPayload())
            ->assertCreated();

        Mail::assertSent(ApplicationReceived::class, function (ApplicationReceived $mail): bool {
            return $mail->hasTo('structured@example.com')
                && $mail->applicant->reference_number === 'RA-'.now()->year.'-00001';
        });
    }

    public function test_application_receipt_email_can_really_be_built(): void
    {
        // Mail::fake() never builds the message, so a broken template would pass the test above.
        config(['mail.default' => 'array', 'application.receipt_email_enabled' => true]);

        $this->post('/form-api/apply', $this->validPayload())->assertCreated();

        $sent = app('mailer')->getSymfonyTransport()->messages();
        $this->assertCount(1, $sent);
        $email = $sent[0]->getOriginalMessage();
        $this->assertSame('Remote Army PH Application Received', $email->getSubject());
        $this->assertStringContainsString('RA-'.now()->year.'-00001', $email->getHtmlBody());
        $this->assertStringContainsString('We received your application successfully.', $email->getTextBody());
        foreach (['cid:', 'Position', now()->format('F j, Y'), 'https://remotearmyph.com/', 'Just reply to this email'] as $part) {
            $this->assertStringContainsString($part, $email->getHtmlBody());
        }
    }

    public function test_application_is_saved_when_receipt_email_fails(): void
    {
        Mail::shouldReceive('to')
            ->once()
            ->with('structured@example.com')
            ->andThrow(new \RuntimeException('SMTP unavailable'));
        config()->set('application.receipt_email_enabled', true);

        $this->post('/form-api/apply', $this->validPayload())
            ->assertCreated();

        $this->assertDatabaseHas('applicants', [
            'email' => 'structured@example.com',
            'reference_number' => 'RA-'.now()->year.'-00001',
        ]);
        // The team is told: the failure shows in the activity log, under no one's name.
        $this->assertDatabaseHas('activity_logs', ['event' => ActivityEvent::APPLICATION_RECEIPT_FAILED->value, 'actor_user_id' => null, 'subject_id' => Applicant::firstOrFail()->id]);
    }

    public function test_reference_numbers_are_unique_and_database_generated(): void
    {
        $this->post('/form-api/apply', $this->validPayload())->assertCreated();
        $this->post('/form-api/apply', [...$this->validPayload(), 'email' => 'second@example.com'])->assertCreated();

        $references = Applicant::query()->orderBy('id')->pluck('reference_number')->all();

        $this->assertSame([
            'RA-'.now()->year.'-00001',
            'RA-'.now()->year.'-00002',
        ], $references);
        $this->assertCount(2, array_unique($references));
    }

    public function test_duplicate_email_is_rejected_with_a_friendly_message(): void
    {
        $this->post('/form-api/apply', $this->validPayload())->assertCreated();

        $this->post('/form-api/apply', [...$this->validPayload(), 'email' => '  STRUCTURED@EXAMPLE.COM '])
            ->assertJsonValidationErrors(['email' => 'An application using this email address has already been submitted.']);

        $this->assertDatabaseCount('applicants', 1);
    }

    public function test_privacy_consent_is_required_and_marketing_is_optional(): void
    {
        $payload = $this->validPayload();
        unset($payload['privacy_consent']);

        $this->post('/form-api/apply', $payload)
            ->assertJsonValidationErrors('privacy_consent');

        $payload = $this->validPayload();
        unset($payload['marketing_consent']);
        $this->post('/form-api/apply', $payload)->assertCreated();

        $applicant = Applicant::query()->firstOrFail();
        $this->assertTrue($applicant->privacy_consent);
        $this->assertNotNull($applicant->privacy_consent_at);
        $this->assertFalse($applicant->marketing_consent);
        $this->assertNull($applicant->marketing_consent_at);
    }

    public function test_invalid_controlled_values_are_rejected(): void
    {
        $payload = $this->validPayload();
        $payload['weekly_availability'] = '31_40';
        $payload['desired_position'] = 'invented-position';
        $payload['resume'] = UploadedFile::fake()->create('resume.txt', 1, 'text/plain');
        $this->post('/form-api/apply', $payload)
            ->assertJsonValidationErrors(['weekly_availability', 'desired_position', 'resume']);
    }

    private function admin(): User
    {
        return User::factory()->create([
            'name' => 'Admin User',
            'email' => 'admin@example.com',
            'password' => 'password',
        ]);
    }

    private function createApplicant(array $overrides = []): Applicant
    {
        return Applicant::factory()->create($overrides);
    }

    public function test_guest_is_blocked_from_admin_routes(): void
    {
        $this->get('/admin/dashboard')
            ->assertRedirect('/admin/login');
    }

    public function test_admin_login_and_invalid_login_use_database_users(): void
    {
        $this->admin();

        $this->from('/admin/login')->post('/admin/login', [
            'email' => 'wrong@example.com',
            'password' => 'wrong-password',
        ])->assertRedirect('/admin/login')
            ->assertSessionHasErrors('email');

        $this->post('/admin/login', [
            'email' => 'ADMIN@EXAMPLE.COM',
            'password' => 'password',
        ])->assertRedirect('/admin/dashboard');

        $this->assertAuthenticatedAs(User::query()->where('email', 'admin@example.com')->first());
    }

    public function test_production_admin_auth_flow_uses_database_sessions(): void
    {
        config()->set([
            'app.env' => 'production',
            'app.debug' => false,
            'cache.default' => 'database',
            'cache.stores.database.table' => 'cache',
            'cache.stores.database.lock_table' => 'cache_locks',
            'session.driver' => 'database',
            'session.encrypt' => false,
            'session.secure' => true,
            'session.http_only' => true,
            'session.same_site' => 'lax',
            'session.domain' => null,
        ]);

        $admin = $this->admin();

        $this->get('/admin/login')
            ->assertOk();

        $this->from('/admin/login')->post('/admin/login', [
            'email' => 'wrong@example.com',
            'password' => 'wrong-password',
        ])->assertRedirect('/admin/login')
            ->assertSessionHasErrors('email');

        $this->assertGuest();

        $this->post('/admin/login', [
            'email' => 'ADMIN@EXAMPLE.COM',
            'password' => 'password',
        ])->assertStatus(302)
            ->assertRedirectToRoute('admin.dashboard');

        $this->assertAuthenticatedAs($admin);

        $this->get('/admin/dashboard')
            ->assertOk();

        $sessionTokenBeforeLogout = $this->app['session']->token();

        $this->post('/admin/logout')
            ->assertRedirectToRoute('admin.login');

        $this->assertGuest();
        $this->assertNotSame($sessionTokenBeforeLogout, $this->app['session']->token());
    }

    public function test_admin_can_list_search_filter_update_status_and_add_notes(): void
    {
        $admin = $this->admin();
        $applicant = $this->createApplicant([
            'full_name' => 'Mia Searchable Santos',
            'email' => 'mia@example.com',
            'city' => 'Makati City',
            'status' => ApplicantStatus::REVIEWING->value,
        ]);
        $this->createApplicant(['email' => 'other@example.com', 'status' => ApplicantStatus::DECLINED->value]);

        $this->actingAs($admin)
            ->get('/admin/applications?search=Mia&status=reviewing')
            ->assertOk()
            ->assertSee('Mia Searchable Santos')
            ->assertSee('Applicant')
            ->assertSee('Email / Contact')
            ->assertSee('Weekly hours')
            ->assertSee('Expected rate')
            ->assertSee('Status')
            ->assertSee('Applied Date')
            ->assertSee('Action')
            ->assertDontSee('Reference')
            ->assertDontSee('Professional category / current work')
            ->assertDontSee('avatar-applicant', false)
            ->assertDontSee('other@example.com');

        $this->actingAs($admin)
            ->get('/admin/applications/'.$applicant->reference_number)
            ->assertOk()
            ->assertSee('Application answers')
            ->assertSee('Privacy &amp; Consent', false)
            ->assertSee($applicant->reference_number);

        $this->actingAs($admin);
        $this->confirmStatus($applicant, ApplicantStatus::INTERVIEW_SCHEDULED->value);

        $this->actingAs($admin)
            ->post('/admin/applications/'.$applicant->reference_number.'/notes', [
                'note' => 'Invite to the next review conversation.',
            ])->assertRedirect();

        ApplicantNote::factory()->create([
            'applicant_id' => $applicant->id,
            'user_id' => $admin->id,
            'note' => 'Older review context.',
            'created_at' => now()->subMinute(),
            'updated_at' => now()->subMinute(),
        ]);

        $this->assertSame(
            'Invite to the next review conversation.',
            $applicant->fresh()->notes()->firstOrFail()->note
        );

        $this->assertDatabaseHas('applicants', [
            'id' => $applicant->id,
            'status' => ApplicantStatus::INTERVIEW_SCHEDULED->value,
        ]);
        $this->assertDatabaseHas('applicant_notes', [
            'applicant_id' => $applicant->id,
            'user_id' => $admin->id,
            'note' => 'Invite to the next review conversation.',
        ]);
    }

    public function test_all_application_roles_can_view_edit_update_status_and_add_notes(): void
    {
        foreach ([UserRole::DEVELOPER, UserRole::SUPER_ADMIN, UserRole::MANAGER] as $role) {
            $user = User::factory()->create([
                'email' => $role->value.'-applications@example.com',
                'role' => $role->value,
            ]);
            $applicant = $this->createApplicant([
                'email' => $role->value.'-applicant@example.com',
            ]);
            $payload = $this->validPayload();
            $payload['email'] = $applicant->email;
            $payload['full_name'] = 'Updated '.$role->label();

            $this->actingAs($user)->get('/admin/dashboard')->assertOk();
            $listResponse = $this->actingAs($user)->get('/admin/applications')->assertOk();
            $listResponse->assertSee('Edit');
            if ($role === UserRole::MANAGER) {
                $listResponse->assertDontSee('>Delete<', false);
            } else {
                $listResponse->assertSee('Delete');
            }
            $detailResponse = $this->actingAs($user)->get('/admin/applications/'.$applicant->reference_number)->assertOk();
            $detailResponse->assertSee('Edit applicant');
            if ($role === UserRole::MANAGER) {
                $detailResponse->assertDontSee('>Delete</a>', false);
            } else {
                $detailResponse->assertSee('>Delete</a>', false);
            }
            $this->actingAs($user)->get('/admin/applications/'.$applicant->reference_number.'/edit')->assertOk();
            $this->actingAs($user)
                ->put('/admin/applications/'.$applicant->reference_number, $payload)
                ->assertRedirectToRoute('admin.applicants.show', $applicant->reference_number);
            $this->actingAs($user);
            $this->confirmStatus($applicant, ApplicantStatus::REVIEWING->value);
            $this->actingAs($user)
                ->post('/admin/applications/'.$applicant->reference_number.'/notes', [
                    'note' => 'Operational review note for '.$role->value.'.',
                ])->assertRedirect();

            $this->assertDatabaseHas('applicants', [
                'id' => $applicant->id,
                'full_name' => 'Updated '.$role->label(),
                'status' => ApplicantStatus::REVIEWING->value,
            ]);
            $this->assertDatabaseHas('applicant_notes', [
                'applicant_id' => $applicant->id,
                'user_id' => $user->id,
            ]);
            $this->assertDatabaseHas('activity_logs', [
                'event' => ActivityEvent::APPLICANT_UPDATED->value,
                'actor_user_id' => $user->id,
                'subject_id' => $applicant->id,
            ]);
        }
    }

    public function test_manager_cannot_delete_an_application_and_record_remains(): void
    {
        $manager = User::factory()->create([
            'role' => UserRole::MANAGER->value,
            'email' => 'manager-delete@example.com',
        ]);
        $applicant = $this->createApplicant(['email' => 'manager-delete-applicant@example.com']);

        $this->actingAs($manager)
            ->get('/admin/applications/'.$applicant->reference_number.'/delete')
            ->assertForbidden();
        $this->actingAs($manager)
            ->delete('/admin/applications/'.$applicant->reference_number)
            ->assertForbidden();

        $this->assertDatabaseHas('applicants', ['id' => $applicant->id]);
        $this->assertDatabaseMissing('activity_logs', [
            'event' => ActivityEvent::APPLICANT_DELETED->value,
            'subject_id' => $applicant->id,
        ]);
    }

    public function test_super_admin_can_delete_an_application_and_audit_it(): void
    {
        $superAdmin = User::factory()->create([
            'role' => UserRole::SUPER_ADMIN->value,
            'email' => 'super-delete@example.com',
        ]);
        $applicant = $this->createApplicant(['email' => 'super-delete-applicant@example.com']);
        ApplicantNote::factory()->create([
            'applicant_id' => $applicant->id,
            'user_id' => $superAdmin->id,
        ]);

        $this->actingAs($superAdmin)
            ->get('/admin/applications/'.$applicant->reference_number.'/delete')
            ->assertOk()
            ->assertSee($applicant->reference_number)
            ->assertSee($applicant->full_name)
            ->assertSee($applicant->email);
        $this->actingAs($superAdmin)
            ->delete('/admin/applications/'.$applicant->reference_number)
            ->assertRedirectToRoute('admin.applicants.index');

        $this->assertDatabaseMissing('applicants', ['id' => $applicant->id]);
        $this->assertDatabaseMissing('applicant_notes', ['applicant_id' => $applicant->id]);
        $log = ActivityLog::query()
            ->where('event', ActivityEvent::APPLICANT_DELETED->value)
            ->where('subject_id', $applicant->id)
            ->firstOrFail();

        $this->assertSame($superAdmin->id, $log->actor_user_id);
        $this->assertSame($applicant->reference_number, $log->metadata['reference_number']);
        $this->assertSame($applicant->full_name, $log->metadata['target_name']);
        $this->assertSame(UserRole::SUPER_ADMIN->value, $log->metadata['actor_role']);
        $this->assertNotNull($log->metadata['deleted_at']);
        $this->assertArrayNotHasKey('email', $log->metadata);
        $this->assertArrayNotHasKey('privacy_consent', $log->metadata);
    }

    public function test_developer_can_delete_an_application(): void
    {
        $developer = User::factory()->create([
            'role' => UserRole::DEVELOPER->value,
            'email' => 'developer-delete@example.com',
        ]);
        $applicant = $this->createApplicant(['email' => 'developer-delete-applicant@example.com']);

        $this->actingAs($developer)
            ->delete('/admin/applications/'.$applicant->reference_number)
            ->assertRedirectToRoute('admin.applicants.index');

        $this->assertDatabaseMissing('applicants', ['id' => $applicant->id]);
        $this->assertDatabaseHas('activity_logs', [
            'event' => ActivityEvent::APPLICANT_DELETED->value,
            'actor_user_id' => $developer->id,
            'subject_id' => $applicant->id,
        ]);
    }

    public function test_admin_dashboard_uses_database_counts_and_logout(): void
    {
        $admin = $this->admin();
        $this->createApplicant(['status' => ApplicantStatus::REVIEWING->value]);
        $this->createApplicant(['email' => 'selected@example.com', 'status' => ApplicantStatus::HIRED->value]);

        $dashboardResponse = $this->actingAs($admin)
            ->get('/admin/dashboard')
            ->assertOk()
            ->assertSee('kpi-grid', false)
            ->assertSee('kpi-card', false)
            ->assertSee('Total Applications')
            ->assertSee('Hired')
            ->assertSee('Under Review')
            ->assertSee('Interview Scheduled')
            ->assertSee('Offer Sent')
            ->assertSee('Onboarded')
            ->assertSee('Declined')
            ->assertSee('Recent applications')
            ->assertSee('View all applications');

        $this->assertSame(5, substr_count($dashboardResponse->getContent(), 'kpi-card kpi-card--'));
        $dashboardResponse
            ->assertSee('compact-statistics', false)
            ->assertSee('More application stages');

        $this->actingAs($admin)
            ->post('/admin/logout')
            ->assertRedirect('/admin/login');

        $this->assertGuest();
    }

    public function test_admin_can_export_filtered_csv_with_formula_protection(): void
    {
        $admin = $this->admin();
        $admin->forceFill(['role' => UserRole::SUPER_ADMIN])->save();
        $this->createApplicant([
            'full_name' => '=FORMULA',
            'email' => 'formula@example.com',
        ]);
        $this->createApplicant(['email' => 'other@example.com']);

        $csvResponse = $this->actingAs($admin)
            ->post('/admin/applications/export?search=formula', ['confirm_export' => 1]);

        $csvResponse
            ->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=UTF-8');

        $csv = $csvResponse->streamedContent();

        $this->assertStringContainsString('reference_number,full_name,email', $csv);
        $this->assertStringContainsString("\t=FORMULA", $csv);
        $this->assertStringContainsString('formula@example.com', $csv);
        $this->assertStringContainsString('expected_hourly_rate,current_employment,internet_speed,resume,portfolio,intro_video_url,software_tools,happiest_memory', $csv);
        $this->assertStringContainsString('General VA', $csv);

        $this->assertStringNotContainsString('other@example.com', $csv);
    }

    public function test_reviewers_can_search_by_the_position_label(): void
    {
        $applicant = $this->createApplicant(['desired_position' => 'sales']);
        $this->createApplicant(['desired_position' => 'web_developer', 'email' => 'other-position@example.com']);

        $this->actingAs($this->admin())
            ->get('/admin/applications?search=Appointment+Setter')
            ->assertOk()
            ->assertSee($applicant->email)
            ->assertDontSee('other-position@example.com');
    }

    public function test_hiring_filters_match_csv_and_search_new_answers(): void
    {
        $admin = $this->admin();
        $admin->forceFill(['role' => UserRole::SUPER_ADMIN])->save();
        $match = $this->createApplicant(['email' => 'match@example.com', 'desired_position' => 'general_va', 'weekly_availability' => '40_hours', 'software_tools' => 'UniqueHubSpot']);
        $this->createApplicant(['email' => 'excluded@example.com', 'desired_position' => 'web_developer', 'weekly_availability' => '20_hours']);
        $query = '?position=general_va&hours=40_hours&status=reviewing&search=UniqueHubSpot';
        $this->actingAs($admin)->get('/admin/applications'.$query)->assertOk()->assertSee($match->email)->assertDontSee('excluded@example.com');
        $csv = $this->post('/admin/applications/export'.$query, ['confirm_export' => 1])->assertOk()->streamedContent();
        $this->assertStringContainsString($match->email, $csv);
        $this->assertStringNotContainsString('excluded@example.com', $csv);
    }

    public function test_dashboard_queue_and_role_counts_and_sorting(): void
    {
        $oldest = $this->createApplicant(['email' => 'oldest@example.com', 'created_at' => now()->subDays(2)]);
        $newest = $this->createApplicant(['email' => 'newest@example.com']);
        $this->createApplicant(['email' => 'reviewed@example.com', 'status' => 'hired', 'created_at' => now()->subDays(3), 'desired_position' => null]);
        $this->actingAs($this->admin())->get('/admin/dashboard')->assertOk()
            ->assertViewHas('nextApplicant', fn ($candidate) => $candidate->id === $oldest->id)
            ->assertViewHas('newCount', 2)
            ->assertViewHas('positionCounts', fn ($rows) => $rows->firstWhere('key', 'general_va')['total'] === 2 && $rows->firstWhere('key', 'unassigned')['total'] === 1);
        $this->get('/admin/applications?status=reviewing&sort=oldest')->assertOk()->assertSeeInOrder([$oldest->email, $newest->email]);
        $this->get('/admin/applications?status=reviewing')->assertOk()->assertSeeInOrder([$newest->email, $oldest->email]);
        $this->get('/admin/applications?position=unassigned')->assertOk()->assertSee('reviewed@example.com')->assertDontSee($oldest->email);
    }

    public function test_malformed_hiring_filters_are_ignored_safely(): void
    {
        $this->actingAs($this->admin())->get('/admin/applications?search[]=x&status[]=x&position[]=x&hours[]=x&sort[]=x')->assertOk();
        $this->get('/admin/applications?position=invalid&hours=invalid&status=invalid')->assertOk();
    }

    public function test_guest_cannot_export_applications(): void
    {
        $this->get('/admin/applications/export')
            ->assertRedirect('/admin/login');
    }

    public function test_upload_limits_and_image_types_are_enforced(): void
    {
        $payload = $this->validPayload();
        $payload['resume'] = UploadedFile::fake()->create('resume.pdf', 10241, 'application/pdf');
        $payload['internet_speed'] = UploadedFile::fake()->create('speed.txt', 1, 'text/plain');
        $this->post('/form-api/apply', $payload)->assertJsonValidationErrors(['resume', 'internet_speed']);
        $this->assertDatabaseCount('applicants', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_a_portfolio_must_be_a_document_and_every_upload_is_named_as_its_type(): void
    {
        $pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF";
        foreach ([
            'a web page' => ['portfolio', UploadedFile::fake()->createWithContent('portfolio.html', '<html><script>alert(1)</script></html>')],
            'a program' => ['portfolio', UploadedFile::fake()->createWithContent('portfolio.exe', "MZ\x90\x00\x03\x00\x00\x00")],
            'a PDF named as a web page' => ['portfolio', UploadedFile::fake()->createWithContent('portfolio.html', $pdf)],
            'a résumé named as a program' => ['resume', UploadedFile::fake()->createWithContent('resume.exe', $pdf)],
        ] as [$field, $file]) {
            $this->post('/form-api/apply', [...$this->validPayload(), $field => $file])->assertJsonValidationErrors([$field]);
        }
        $this->assertDatabaseCount('applicants', 0);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->post('/form-api/apply', [...$this->validPayload(), 'portfolio' => UploadedFile::fake()->createWithContent('My Work.PDF', $pdf)])->assertCreated();
        $this->assertSame('My Work.PDF', Applicant::firstOrFail()->attachments['portfolio']['name']);
    }

    public function test_attachments_require_authentication_and_replacement_and_deletion_clean_up_files(): void
    {
        $payload = $this->validPayload();
        $payload['portfolio'] = UploadedFile::fake()->createWithContent('portfolio.pdf', "%PDF-1.4\n%%EOF");
        $this->post('/form-api/apply', $payload)->assertCreated();
        $applicant = Applicant::firstOrFail();
        $old = $applicant->attachments;
        $url = route('admin.applicants.attachments', [$applicant->reference_number, 'resume']);
        $this->get($url)->assertRedirect('/admin/login');
        $developer = User::factory()->create(['role' => UserRole::DEVELOPER->value]);
        $this->actingAs($developer)->get($url)->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->get(route('admin.applicants.attachments', [$applicant->reference_number, 'invalid']))->assertNotFound();
        $replacement = $this->validPayload();
        unset($replacement['internet_speed']);
        $this->put(route('admin.applicants.update', $applicant->reference_number), $replacement)->assertSessionHasNoErrors();
        $applicant->refresh();
        Storage::disk('local')->assertMissing($old['resume']['path']);
        Storage::disk('local')->assertExists($old['internet_speed']['path']);
        Storage::disk('local')->assertExists($old['portfolio']['path']);
        Storage::disk('local')->assertExists($applicant->attachments['resume']['path']);
        $this->delete(route('admin.applicants.destroy', $applicant->reference_number))->assertRedirect();
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_failed_database_save_cleans_up_new_uploads(): void
    {
        $this->mock(\App\Services\ApplicantRepository::class, function ($mock) {
            $mock->shouldReceive('create')->once()->andThrow(new \RuntimeException('Simulated database failure'));
        });
        $this->post('/form-api/apply', $this->validPayload())->assertStatus(500);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    private function confirmStatus(Applicant $applicant, string $status): void
    {
        $token = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => $status]))->assertOk()->viewData('token');
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertRedirect()->assertSessionHasNoErrors();
    }

    public function test_application_form_asks_for_a_viewable_google_drive_video_link(): void
    {
        $video = collect($this->get('/form-api/form')->assertOk()->json('fields'))->firstWhere('field', 'intro_video_url');
        $this->assertSame('2-Minute Video (Google Drive link)', $video['label']);
        $this->assertStringContainsString('Anyone with the link can view', $video['help']);
        $this->assertSame(['drive.google.com', 'docs.google.com'], $video['hosts']);
    }

    public function test_video_link_must_be_a_google_drive_https_link(): void
    {
        foreach (['not a link', 'example.com/video.mp4', 'ftp://drive.google.com/file/d/abc', 'https://example.com/video.mp4', 'https://drive.google.com.evil.test/file/d/abc'] as $link) {
            $this->post('/form-api/apply', ['intro_video_url' => $link] + $this->validPayload())
                ->assertJsonValidationErrors(['intro_video_url']);
        }
        $this->assertDatabaseCount('applicants', 0);
    }

    public function test_video_link_is_saved_and_shown_to_reviewers_as_a_link(): void
    {
        $this->post('/form-api/apply', ['intro_video_url' => '  https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing  '] + $this->validPayload())
            ->assertCreated();
        $applicant = Applicant::query()->firstOrFail();
        $this->assertSame('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing', $applicant->intro_video_url);

        $this->actingAs(User::factory()->create(['role' => 'developer']))
            ->get('/admin/applications/'.$applicant->reference_number)->assertOk()
            ->assertSee('href="https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing"', false)
            ->assertSee('Open video in Google Drive');
    }

    public function test_video_link_pasted_without_https_is_accepted_and_saved_with_https(): void
    {
        foreach (['drive.google.com/file/d/abc1/view?usp=sharing', 'http://drive.google.com/file/d/abc2/view'] as $index => $link) {
            $this->post('/form-api/apply', ['intro_video_url' => $link, 'email' => "bare{$index}@example.com"] + $this->validPayload())
                ->assertCreated();
        }
        $this->assertSame(
            ['https://drive.google.com/file/d/abc1/view?usp=sharing', 'https://drive.google.com/file/d/abc2/view'],
            Applicant::query()->orderBy('id')->pluck('intro_video_url')->all()
        );
    }

    public function test_line_breaks_count_once_towards_an_answers_limit(): void
    {
        $answer = str_repeat(str_repeat('x', 49)."\n", 40);
        $answer = substr($answer, 0, -1).'x'; // exactly 2,000 characters
        $this->post('/form-api/apply', ['area_of_expertise' => str_replace("\n", "\r\n", $answer)] + $this->validPayload())->assertCreated();
        $this->assertSame($answer, Applicant::query()->firstOrFail()->area_of_expertise);
        $this->post('/form-api/apply', ['area_of_expertise' => $answer.'x', 'email' => 'long@example.com'] + $this->validPayload())->assertJsonValidationErrors(['area_of_expertise']);
    }

    private function validPayload(): array
    {
        return [
            'full_name' => 'Test Applicant', 'email' => 'structured@example.com',
            'mobile_number' => '+63 917 000 0000', 'desired_position' => 'general_va',
            'work_experience' => 'Three years in operations and two years as a Virtual Assistant.',
            'area_of_expertise' => 'Operations, customer support, and reporting.',
            'job_preferences' => 'Remote operations in ecommerce.',
            'weekly_availability' => '40_hours', 'expected_hourly_rate' => 'USD 10/hour',
            'current_employment' => 'Operations assistant, 20 hours per week.',
            'internet_speed' => UploadedFile::fake()->createWithContent('speed.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==')),
            'resume' => UploadedFile::fake()->createWithContent('resume.pdf', "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF"),
            'intro_video_url' => 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing',
            'software_tools' => 'HubSpot, Canva, Google Sheets.',
            'happiest_memory' => 'I completed my first client project. I learned to communicate clearly.',
            'privacy_consent' => '1', 'marketing_consent' => '1',
        ];
    }

    public function test_the_login_page_hands_over_to_the_dashboard_when_one_is_set(): void
    {
        $admin = $this->admin();
        config(['app.team_login_url' => 'https://team.example.test/#applications']);

        $this->get('/admin/login')->assertRedirect('https://team.example.test/#applications');
        $this->get('/admin/dashboard')->assertRedirect('/admin/login');
        $this->post('/admin/login', ['email' => $admin->email, 'password' => 'password'])->assertNotFound();
        $this->assertGuest();
    }
}
