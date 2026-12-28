<?php

namespace Tests\Feature;

use App\Enums\ApplicantStatus;
use App\Mail\ApplicantStatusNotification;
use App\Mail\OutgoingEmailTest;
use App\Models\ActivityLog;
use App\Models\Applicant;
use App\Models\ApplicantStatusDefinition;
use App\Models\ApplicantStatusChange;
use App\Models\EmailSetting;
use App\Models\User;
use App\Services\ApplicantStatusMessages;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ApplicantStatusNotificationsTest extends TestCase
{
    use RefreshDatabase;

    private function sender(): void
    {
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.transport' => 'smtp', 'mail.mailers.smtp.host' => 'smtp.example.test', 'mail.from.address' => 'support@remotearmyph.com']);
    }

    private function preview(Applicant $applicant, string $status): string
    {
        return $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => $status]))
            ->assertOk()->assertSee('Confirm status &amp; email', false)->viewData('token');
    }

    public function test_only_six_statuses_are_selectable_and_all_have_messages(): void
    {
        $this->assertSame(['reviewing', 'declined', 'interview_scheduled', 'hired', 'offer_sent', 'onboarded'], ApplicantStatus::values());
        $applicant = Applicant::factory()->create();
        $this->actingAs(User::factory()->create())->get(route('admin.applicants.show', $applicant->reference_number))->assertOk()->assertSee('Review message')->assertDontSee('Save status');
        foreach (ApplicantStatus::values() as $value) {
            $message = app(ApplicantStatusMessages::class)->for($applicant, ApplicantStatus::from($value));
            $this->assertNotEmpty($message['subject']);
            $this->assertStringContainsString($applicant->full_name, $message['message']);
            $this->assertStringNotContainsString('{{applicant_name}}', $message['message']);
        }
        $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'selected']))->assertSessionHasErrors('status');
    }

    public function test_confirmed_change_sends_once_and_replay_is_idempotent(): void
    {
        $this->sender(); Mail::fake();
        $applicant = Applicant::factory()->create(['status' => 'reviewing']);
        $this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'interview_scheduled');
        Mail::assertNothingSent();
        $url = route('admin.applicants.status', $applicant->reference_number);
        $payload = ['confirmation' => $token, 'confirm_send' => 1];
        $this->patch($url, $payload)->assertRedirect(route('admin.applicants.show', $applicant->reference_number));
        $this->patch($url, $payload)->assertRedirect();
        $this->assertSame('interview_scheduled', $applicant->fresh()->status);
        $this->assertDatabaseCount('applicant_status_changes', 1);
        $this->assertDatabaseHas('applicant_status_changes', ['delivery_status' => 'sent', 'attempts' => 1]);
        Mail::assertSent(ApplicantStatusNotification::class, 1);
        Mail::assertSent(ApplicantStatusNotification::class, fn ($mail) => $mail->hasTo($applicant->email));
    }

    public function test_direct_status_patch_or_unconfirmed_preview_cannot_change_status(): void
    {
        Mail::fake();$applicant = Applicant::factory()->create();
        $this->actingAs(User::factory()->create());
        $url = route('admin.applicants.status', $applicant->reference_number);
        $this->patch($url, ['status' => 'hired'])->assertSessionHasErrors(['confirmation', 'confirm_send']);
        $token = $this->preview($applicant, 'hired');
        $this->patch($url, ['confirmation' => $token])->assertSessionHasErrors('confirm_send');
        $this->assertSame('reviewing', $applicant->fresh()->status);
        Mail::assertNothingSent();
    }

    public function test_changed_applicant_or_expired_preview_is_rejected(): void
    {
        Mail::fake();$applicant = Applicant::factory()->create();$this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'offer_sent');
        $applicant->update(['email' => 'changed@example.test']);
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHasErrors('status');
        $token = $this->preview($applicant->fresh(), 'offer_sent');
        $this->travel(16)->minutes();
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHasErrors('status');
        $this->assertDatabaseCount('applicant_status_changes', 0);Mail::assertNothingSent();
    }

    public function test_log_mailer_keeps_message_pending_and_retries_after_configuration(): void
    {
        config(['mail.default' => 'log']);Mail::fake();
        $applicant = Applicant::factory()->create();$this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'hired');
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHas('info');
        $change = ApplicantStatusChange::firstOrFail();
        $this->assertSame('pending', $change->delivery_status);Mail::assertNothingSent();
        $this->sender();
        $this->get(route('admin.applicants.email.preview', [$applicant->reference_number, $change]))->assertOk()->assertDontSee('name="message"', false);
        $this->post(route('admin.applicants.email.retry', [$applicant->reference_number, $change]), ['confirm_send' => 1])->assertSessionHas('success');
        Mail::assertSent(ApplicantStatusNotification::class, 1);
    }

    public function test_failed_send_retains_status_and_can_be_retried(): void
    {
        $this->sender();Mail::shouldReceive('to')->once()->andThrow(new \RuntimeException('Synthetic failure'));
        $applicant = Applicant::factory()->create();$this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'declined');
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHas('info');
        $this->assertSame('declined', $applicant->fresh()->status);
        $change = ApplicantStatusChange::firstOrFail();$this->assertSame('failed', $change->delivery_status);
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHas('info');
        $this->assertSame(1, $change->fresh()->attempts);
        Mail::swap(new \Illuminate\Mail\MailManager($this->app));
        Mail::fake();
        $this->post(route('admin.applicants.email.retry', [$applicant->reference_number, $change]), ['confirm_send' => 1])->assertSessionHas('success');
        $this->assertSame(2, $change->fresh()->attempts);
    }

    public function test_guest_and_inactive_user_cannot_confirm_or_read_settings(): void
    {
        $applicant = Applicant::factory()->create();
        $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'hired']))->assertRedirect('/admin/login');
        $this->actingAs(User::factory()->create(['status' => 'inactive']))->get('/admin/settings/email')->assertRedirect('/admin/login');
    }

    public function test_manager_is_blocked_from_every_email_setting_endpoint(): void
    {
        $this->actingAs(User::factory()->create());
        $this->get('/admin/settings/email')->assertForbidden();
        $this->put('/admin/settings/email', [])->assertForbidden();
        $this->post('/admin/settings/email/test', [])->assertForbidden();
    }

    public function test_smtp_password_is_encrypted_retained_and_never_rendered(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $input = ['enabled' => 1, 'host' => 'smtp.example.test', 'port' => 587, 'encryption' => 'tls', 'username' => 'smtp-user', 'password' => 'TestSmtpSecret123!', 'from_address' => 'HELLO@remotearmyph.com', 'from_name' => 'Hiring Team', 'reply_to' => 'reply@example.test'];
        $this->put('/admin/settings/email', $input)->assertSessionHasNoErrors()->assertSessionHas('success');
        $this->assertNotSame($input['password'], DB::table('email_settings')->value('password'));
        $this->assertSame($input['password'], EmailSetting::find(1)->password);
        $this->get('/admin/settings/email')->assertOk()->assertDontSee($input['password']);
        $input['password'] = '';
        $this->put('/admin/settings/email', $input)->assertSessionHasNoErrors();
        $this->assertSame('TestSmtpSecret123!', EmailSetting::find(1)->password);
        $input['port'] = 0;$input['password'] = 'NeverFlashMe123!';
        $response = $this->put('/admin/settings/email', $input)->assertSessionHasErrors('port');
        $this->assertArrayNotHasKey('password', session('_old_input', []));
    }

    public function test_saved_smtp_settings_send_a_test_email_and_disabled_settings_do_not(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        EmailSetting::forceCreate(['id' => 1, 'enabled' => true, 'host' => 'smtp.example.test', 'port' => 587, 'encryption' => 'tls', 'from_address' => 'support@remotearmyph.com', 'from_name' => 'Hiring Team']);
        Mail::fake();
        $this->post('/admin/settings/email/test', ['recipient' => 'admin@example.test'])->assertSessionHas('success');
        Mail::assertSent(OutgoingEmailTest::class, fn ($mail) => $mail->hasTo('admin@example.test'));
        EmailSetting::find(1)->update(['enabled' => false]);
        $this->post('/admin/settings/email/test', ['recipient' => 'admin@example.test'])->assertSessionHasErrors('recipient');
        Mail::assertSent(OutgoingEmailTest::class, 1);
    }

    public function test_reviewer_can_edit_the_message_for_one_applicant_before_sending(): void
    {
        $this->sender(); Mail::fake();
        $applicant = Applicant::factory()->create(['status' => 'reviewing']);
        $this->actingAs(User::factory()->create());
        $template = ApplicantStatusDefinition::where('key', 'interview_scheduled')->value('message_template');
        $token = $this->preview($applicant, 'interview_scheduled');
        $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'interview_scheduled']))
            ->assertSee('name="message"', false)->assertSee('Reset to template');
        $edited = "Hi {$applicant->full_name},\r\n\r\nAre you free tomorrow at 3 PM instead? <b>Thanks</b>";
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1, 'message' => $edited])
            ->assertSessionHas('success');
        $change = ApplicantStatusChange::firstOrFail();
        $this->assertSame(str_replace("\r\n", "\n", $edited), $change->message);
        $this->assertSame('interview_scheduled', $applicant->fresh()->status);
        $this->assertSame($template, ApplicantStatusDefinition::where('key', 'interview_scheduled')->value('message_template'));
        $this->assertTrue(ActivityLog::where('event', 'applicant.status_changed')->firstOrFail()->metadata['message_edited']);
        Mail::assertSent(ApplicantStatusNotification::class, function ($mail) {
            $html = $mail->render();
            return str_contains($html, 'Are you free tomorrow at 3 PM instead?') && str_contains($html, '&lt;b&gt;Thanks&lt;/b&gt;') && ! str_contains($html, '<b>Thanks</b>');
        });
    }

    public function test_unedited_message_is_sent_as_previewed_and_not_marked_edited(): void
    {
        $this->sender(); Mail::fake();
        $applicant = Applicant::factory()->create(['status' => 'reviewing']);
        $this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'hired');
        $previewed = app(ApplicantStatusMessages::class)->for($applicant, 'hired')['message'];
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1, 'message' => $previewed])->assertSessionHas('success');
        $this->assertSame(trim($previewed), ApplicantStatusChange::firstOrFail()->message);
        $this->assertFalse(ActivityLog::where('event', 'applicant.status_changed')->firstOrFail()->metadata['message_edited']);
    }

    public function test_empty_or_oversized_edited_message_is_rejected_without_changing_status(): void
    {
        $this->sender(); Mail::fake();
        $applicant = Applicant::factory()->create(['status' => 'reviewing']);
        $this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'declined');
        $url = route('admin.applicants.status', $applicant->reference_number);
        $this->patch($url, ['confirmation' => $token, 'confirm_send' => 1, 'message' => '   '])->assertSessionHasErrors('message');
        $this->patch($url, ['confirmation' => $token, 'confirm_send' => 1, 'message' => str_repeat('a', 10001)])->assertSessionHasErrors('message');
        $this->assertSame('reviewing', $applicant->fresh()->status);
        $this->assertDatabaseCount('applicant_status_changes', 0);
        Mail::assertNothingSent();
    }

    public function test_edited_message_keeps_template_links_but_does_not_render_new_links(): void
    {
        $this->sender(); Mail::fake();
        $applicant = Applicant::factory()->create(['status' => 'interview_scheduled']);
        $this->actingAs(User::factory()->create());
        $token = $this->preview($applicant, 'reviewing');
        $previewed = app(ApplicantStatusMessages::class)->for($applicant, 'reviewing')['message'];
        $this->assertStringContainsString('[VA Academy](https://remotearmyph.com/va-academy/)', $previewed);
        $edited = $previewed."\n\nAlso see [our form](https://evil.example/phish).";
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1, 'message' => $edited])->assertSessionHas('success');
        Mail::assertSent(ApplicantStatusNotification::class, function ($mail) {
            $html = $mail->render();
            return str_contains($html, 'href="https://remotearmyph.com/va-academy/"') && ! str_contains($html, 'href="https://evil.example/phish"')
                && str_contains($html, '[our form](https://evil.example/phish)');
        });
    }
}
