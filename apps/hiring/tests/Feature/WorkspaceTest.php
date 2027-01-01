<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Models\ActivityLog;
use App\Models\Applicant;
use App\Models\ApplicantStatusDefinition;
use App\Models\EmailSetting;
use App\Models\User;
use App\Mail\ApplicantStatusNotification;
use App\Services\ApplicantStatusCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** The Applications tab of the internal team dashboard, over the private server-to-server connection. */
class WorkspaceTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        config(['services.dashboard.token' => 'right-token', 'app.url' => 'https://hiring.example.test']);
        User::factory()->create(['role' => UserRole::DEVELOPER, 'status' => UserStatus::ACTIVE, 'email' => 'dev@example.test']);
    }

    private function call_(string $method, string $path, array $data = [], string $as = 'kern@example.test', string $name = 'Kern%20Mu%C3%B1oz')
    {
        app()->forgetInstance(ApplicantStatusCatalog::class);

        return $this->withHeaders(['Authorization' => 'Bearer right-token', 'X-Actor-Email' => $as, 'X-Actor-Name' => $name])
            ->call($method, "/internal/workspace/$path", $data, [], array_filter($data, fn ($v) => $v instanceof UploadedFile), $this->transformHeadersToServerVars($this->defaultHeaders));
    }

    private function enableEmail(): void
    {
        EmailSetting::forceCreate(['id' => 1, 'enabled' => true, 'host' => 'smtp.example.test', 'port' => 587, 'encryption' => 'tls', 'password' => 'TopSecret1', 'from_address' => 'support@remotearmyph.com', 'from_name' => 'Hiring Team']);
    }

    public function test_only_the_dashboard_gets_in(): void
    {
        $this->get('/internal/workspace/dashboard')->assertUnauthorized();
        $this->withToken('wrong')->get('/internal/workspace/dashboard')->assertUnauthorized();
        $this->withToken('right-token')->get('/internal/workspace/dashboard')->assertStatus(400);
        config(['services.dashboard.token' => '']);
        $this->withToken('')->get('/internal/workspace/dashboard')->assertNotFound();
        $this->assertSame(1, User::count());
    }

    public function test_a_dashboard_admin_gets_a_hiring_account_once_and_a_switched_off_one_stays_out(): void
    {
        $this->call_('GET', 'dashboard')->assertOk();
        $this->call_('GET', 'dashboard')->assertOk();
        $kern = User::where('email', 'kern@example.test')->sole();
        $this->assertSame(['Kern Muñoz', UserRole::SUPER_ADMIN], [$kern->name, $kern->role]);
        $kern->update(['status' => UserStatus::DISABLED]);
        $this->call_('GET', 'dashboard')->assertForbidden();
    }

    public function test_two_first_requests_at_once_share_one_account(): void
    {
        // The other request gets in between "is there an account?" and "make one".
        $raced = false;
        User::creating(function (User $u) use (&$raced) {
            if (! $raced && $u->email === 'new@example.test') {
                $raced = true;
                User::withoutEvents(fn () => User::factory()->create(['email' => 'new@example.test', 'name' => 'New Admin', 'role' => UserRole::SUPER_ADMIN, 'status' => UserStatus::ACTIVE]));
            }
        });
        $this->call_('GET', 'dashboard', as: 'new@example.test')->assertOk();
        $this->assertTrue($raced);
        $this->assertSame('New Admin', User::where('email', 'new@example.test')->sole()->name);
    }

    public function test_an_existing_managers_limits_still_apply(): void
    {
        User::factory()->create(['email' => 'manager@example.test', 'role' => UserRole::MANAGER, 'status' => UserStatus::ACTIVE]);
        $a = Applicant::factory()->create();
        $this->call_('GET', 'applicants', as: 'manager@example.test')->assertOk()->assertJsonPath('can', ['export' => false, 'delete' => false]);
        foreach ([['DELETE', "applicants/$a->reference_number"], ['POST', 'export'], ['GET', 'users'], ['GET', 'activity'], ['GET', 'email']] as [$m, $p]) {
            $this->call_($m, $p, as: 'manager@example.test')->assertForbidden();
        }
        $this->assertModelExists($a);
    }

    public function test_list_filters_and_the_full_application(): void
    {
        Applicant::factory()->count(22)->create(['desired_position' => 'seo_expert']);
        $a = Applicant::factory()->create(['full_name' => 'Ana Reyes', 'desired_position' => 'marketing', 'happiest_memory' => 'My first client']);
        $this->call_('GET', 'applicants', ['page' => 2])->assertOk()->assertJsonPath('total', 23)->assertJsonPath('pages', 2)->assertJsonCount(3, 'rows');
        $this->call_('GET', 'applicants', ['search' => 'ana rey'])->assertJsonPath('total', 1)->assertJsonPath('rows.0.position', 'Marketing');
        $this->call_('GET', 'applicants', ['position' => 'marketing', 'status' => 'hired'])->assertJsonPath('total', 0);
        $res = $this->call_('GET', "applicants/$a->reference_number")->assertOk();
        $answers = collect($res->json('answers'))->keyBy('field');
        $this->assertSame('My first client', $answers['happiest_memory']['value']);
        $this->assertSame('Marketing', $answers['desired_position']['text']);
        $this->call_('GET', 'applicants/RA-0000-00000')->assertNotFound();
        $this->call_('GET', 'dashboard')->assertJsonPath('metrics.0.value', 23)->assertJsonPath('metrics.0.tone', 'olive')
            ->assertJsonPath('metrics.1.tone', \App\Models\ApplicantStatusDefinition::orderBy('sort_order')->first()->tone)->assertJsonPath('apply_url', 'https://hiring.example.test/apply');
    }

    public function test_a_status_change_shows_the_email_first_and_sends_it_once(): void
    {
        $this->enableEmail();
        Mail::fake();
        $a = Applicant::factory()->create(['status' => 'reviewing']);
        $p = $this->call_('GET', "applicants/$a->reference_number/status", ['status' => 'interview_scheduled'])->assertOk()->assertJsonPath('to', $a->email)->json();
        $this->assertSame('reviewing', $a->fresh()->status);
        $this->assertSame(['Interview Scheduled', '#285c85'], [$p['heading'], $p['color']]);
        $this->assertIsArray($p['links']);
        Mail::assertNothingSent();

        $body = ['confirmation' => $p['confirmation'], 'confirm_send' => true, 'message' => 'See you Monday.'];
        $this->call_('POST', "applicants/$a->reference_number/status", [...$body, 'confirm_send' => false])->assertStatus(422);
        $this->call_('POST', "applicants/$a->reference_number/status", $body, as: 'dev@example.test')->assertStatus(422); // someone else's preview
        $this->call_('POST', "applicants/$a->reference_number/status", $body)->assertOk()->assertJsonPath('attention', false);
        $this->call_('POST', "applicants/$a->reference_number/status", $body)->assertOk(); // a double click
        Mail::assertSent(ApplicantStatusNotification::class, 1);
        $this->assertSame('interview_scheduled', $a->fresh()->status);
        $this->call_('GET', "applicants/$a->reference_number")->assertJsonPath('changes.0.message', 'See you Monday.')->assertJsonPath('changes.0.actor', 'Kern Muñoz')->assertJsonPath('changes.0.delivery', 'sent')
            ->assertJsonPath('changes.0.color', $p['color'])->assertJsonPath('changes.0.heading', $p['heading'])->assertJsonPath('changes.0.links', $p['links']);
    }

    public function test_without_email_set_up_the_message_waits_and_can_be_sent_later(): void
    {
        config(['mail.default' => 'log']);
        Mail::fake();
        $a = Applicant::factory()->create(['status' => 'reviewing']);
        $p = $this->call_('GET', "applicants/$a->reference_number/status", ['status' => 'declined'])->assertJsonPath('mail_ready', false)->json();
        $this->call_('POST', "applicants/$a->reference_number/status", ['confirmation' => $p['confirmation'], 'confirm_send' => true])->assertOk()->assertJsonPath('attention', true);
        $change = $this->call_('GET', "applicants/$a->reference_number")->assertJsonPath('changes.0.can_retry', true)->json('changes.0.id');
        $this->enableEmail();
        $this->call_('POST', "applicants/$a->reference_number/emails/$change/retry", ['confirm_send' => true])->assertOk()->assertJsonPath('attention', false);
        Mail::assertSent(ApplicantStatusNotification::class, 1);
    }

    public function test_an_email_cut_off_mid_send_can_be_sent_again_after_ten_minutes(): void
    {
        config(['mail.default' => 'log']);
        Mail::fake();
        $a = Applicant::factory()->create(['status' => 'reviewing']);
        $p = $this->call_('GET', "applicants/$a->reference_number/status", ['status' => 'declined'])->json();
        $this->call_('POST', "applicants/$a->reference_number/status", ['confirmation' => $p['confirmation'], 'confirm_send' => true])->assertOk();
        $this->enableEmail();
        $change = \App\Models\ApplicantStatusChange::firstOrFail();
        $change->forceFill(['delivery_status' => 'sending'])->save(); // the server stopped while this one was going out
        $retry = fn () => $this->call_('POST', "applicants/$a->reference_number/emails/$change->id/retry", ['confirm_send' => true])->assertOk();

        $this->call_('GET', "applicants/$a->reference_number")->assertJsonPath('changes.0.delivery', 'sending')->assertJsonPath('changes.0.can_retry', false);
        $retry(); // it may still be going out: nothing is sent twice
        Mail::assertNothingSent();

        $this->travel(11)->minutes();
        $this->call_('GET', "applicants/$a->reference_number")->assertJsonPath('changes.0.can_retry', true);
        $retry()->assertJsonPath('attention', false);
        $retry();
        Mail::assertSent(ApplicantStatusNotification::class, 1);
        $this->assertSame('sent', $change->fresh()->delivery_status);
    }

    public function test_a_receipt_that_failed_shows_in_activity_under_no_ones_name(): void
    {
        $a = Applicant::factory()->create();
        app(\App\Services\ActivityLogger::class)->log(\App\Enums\ActivityEvent::APPLICATION_RECEIPT_FAILED, null, $a, 'The “application received” email could not be sent. Check Email settings.');
        $this->call_('GET', 'activity', ['event' => 'applicant.receipt_failed'])->assertOk()->assertJsonPath('total', 1)
            ->assertJsonPath('rows.0.actor', 'System')->assertJsonPath('rows.0.event', 'Application received email failed')->assertJsonPath('rows.0.target', $a->reference_number);
    }

    public function test_notes_edits_files_export_and_delete(): void
    {
        $a = Applicant::factory()->create(['full_name' => 'Old Name']);
        $ref = $a->reference_number;
        $this->call_('POST', "applicants/$ref/notes", ['note' => ''])->assertStatus(422)->assertJsonStructure(['message', 'errors' => ['note']]);
        $this->call_('POST', "applicants/$ref/notes", ['note' => 'Strong portfolio'])->assertOk();
        $fields = ['full_name' => 'New Name', 'email' => $a->email, 'mobile_number' => $a->mobile_number, 'area_of_expertise' => 'SEO'];
        // The dashboard sends edits as a form with _method=PUT, so files can come along.
        $this->call_('POST', "applicants/$ref", ['_method' => 'PUT', ...$fields, 'resume' => UploadedFile::fake()->createWithContent('cv.pdf', "%PDF-1.4\nhello")])->assertOk();
        $this->call_('GET', "applicants/$ref")->assertJsonPath('name', 'New Name')->assertJsonPath('notes.0.note', 'Strong portfolio')->assertJsonPath('notes.0.author', 'Kern Muñoz');
        $file = $this->call_('GET', "applicants/$ref/files/resume")->assertOk();
        $this->assertStringContainsString('hello', file_get_contents($file->baseResponse->getFile()->getPathname()));
        $this->call_('GET', "applicants/$ref/files/portfolio")->assertNotFound();

        $this->call_('POST', 'export')->assertStatus(422);
        $csv = $this->call_('POST', 'export', ['confirm_export' => true])->assertOk()->streamedContent();
        $this->assertStringContainsString('New Name', $csv);
        $this->assertStringContainsString("https://hiring.example.test/admin/applications/$ref/attachments/resume", $csv);
        config(['app.team_login_url' => 'https://team.example.test/#applications']); // behind the dashboard: no separate login to download from
        $this->assertStringContainsString("https://team.example.test/#applications/applicants?ref=$ref", $this->call_('POST', 'export', ['confirm_export' => true])->streamedContent());

        $this->call_('DELETE', "applicants/$ref")->assertOk();
        $this->assertModelMissing($a);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertTrue(ActivityLog::where('event', 'applicant.deleted')->where('actor_name', 'Kern Muñoz')->exists());
    }

    public function test_stages_email_settings_team_and_activity(): void
    {
        $s = collect($this->call_('GET', 'stages')->assertOk()->json('stages'))->firstWhere('key', 'hired');
        $edit = [...collect($s)->only(['label', 'tone', 'sort_order', 'enabled', 'is_default', 'email_heading', 'email_footer', 'subject_template', 'message_template', 'version'])->all(), 'message_template' => 'Welcome {{applicant_name}}'];
        $this->call_('PUT', "stages/{$s['id']}", [...$edit, 'subject_template' => '{{oops}}'])->assertStatus(422);
        $this->call_('PUT', "stages/{$s['id']}", $edit)->assertOk();
        $this->assertSame('Welcome {{applicant_name}}', ApplicantStatusDefinition::find($s['id'])->message_template);
        $this->call_('PUT', "stages/{$s['id']}", $edit)->assertStatus(422); // an old copy can't overwrite a newer one
        $this->call_('POST', 'stages', [...$edit, 'label' => 'Trial week'])->assertOk();

        $mail = ['host' => 'smtp.example.test', 'port' => 587, 'encryption' => 'tls', 'username' => 'u', 'password' => 'TopSecret1', 'from_address' => 'support@remotearmyph.com', 'from_name' => 'Hiring', 'reply_to' => '', 'enabled' => true];
        $this->call_('PUT', 'email', $mail)->assertOk();
        $got = $this->call_('GET', 'email')->assertOk()->assertJsonPath('has_password', true);
        $this->assertStringNotContainsString('TopSecret1', $got->getContent());
        Mail::fake();
        $this->call_('POST', 'email/test', ['recipient' => 'me@example.test'])->assertOk();
        $s = collect($this->call_('GET', 'stages')->json('stages'))->firstWhere('key', 'hired');
        $this->call_('POST', "stages/{$s['id']}/test", ['recipient' => 'me@example.test', 'version' => $s['version']])->assertOk()->assertJsonPath('ok', true);

        // Nobody is added by hand: an account appears on a dashboard admin's first visit, and nowhere else.
        $this->call_('POST', 'users', ['name' => 'Mia', 'email' => 'mia@example.test', 'role' => 'manager', 'status' => 'active', 'temporary_password' => 'Long-Enough-12', 'temporary_password_confirmation' => 'Long-Enough-12'])->assertStatus(405);
        $this->assertDatabaseMissing('users', ['email' => 'mia@example.test']);
        $mia = User::factory()->create(['name' => 'Mia', 'email' => 'mia@example.test', 'role' => UserRole::MANAGER, 'status' => UserStatus::ACTIVE]);
        $this->call_('PUT', "users/$mia->id", ['name' => 'Mia R', 'email' => 'mia@example.test', 'role' => 'manager', 'status' => 'inactive'])->assertOk();
        $this->assertNotContains('dev@example.test', array_column($this->call_('GET', 'users')->json('rows'), 'email'));
        $this->call_('DELETE', "users/$mia->id")->assertForbidden();
        $this->call_('DELETE', "users/$mia->id", as: 'dev@example.test')->assertOk();
        $this->assertGreaterThan(5, $this->call_('GET', 'activity')->assertOk()->json('total'));
    }
}
