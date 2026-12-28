<?php

namespace Tests\Feature;

use App\Mail\ApplicantStatusTest;
use App\Models\Applicant;
use App\Models\ApplicantStatusChange;
use App\Models\ApplicantStatusDefinition;
use App\Models\EmailSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ApplicantStatusTestEmailTest extends TestCase
{
    use RefreshDatabase;

    public static function statuses(): array
    {
        return array_map(fn ($key) => [$key], ['reviewing', 'declined', 'interview_scheduled', 'hired', 'offer_sent', 'onboarded']);
    }

    private function ready(): void
    {
        EmailSetting::forceCreate(['id' => 1, 'enabled' => true, 'host' => 'smtp.example.test', 'port' => 587, 'encryption' => 'tls',
            'from_address' => 'support@remotearmyph.com', 'from_name' => 'Remote Army PH', 'reply_to' => 'support@remotearmyph.com']);
    }

    private function payload(ApplicantStatusDefinition $definition): array
    {
        $definition = $definition->fresh();
        return ['recipient' => 'MARKJANDOC@gmail.com', 'version' => hash('sha256', json_encode($definition->getAttributes()))];
    }

    #[DataProvider('statuses')]
    public function test_each_status_shows_sent_result_and_does_not_change_applicants(string $key): void
    {
        $this->ready(); Mail::fake();
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::where('key', $key)->firstOrFail();
        $applicant = Applicant::factory()->create();
        $response = $this->post(route('admin.status-settings.test', $definition), $this->payload($definition));
        $response->assertSessionHasNoErrors()->assertRedirect(route('admin.status-settings.edit', $definition).'#status-test-heading')
            ->assertSessionHas('status_test_result.outcome', 'sent')
            ->assertSessionHas('status_test_result.recipient', 'markjandoc@gmail.com');
        Mail::assertSent(ApplicantStatusTest::class, fn ($mail) => $mail->hasTo('markjandoc@gmail.com')
            && str_starts_with($mail->envelope()->subject, '[TEST] ')
            && str_contains($mail->preview['message'], 'Alex Santos'));
        $this->get(route('admin.status-settings.edit', $definition))->assertOk()->assertSee('Test email sent')
            ->assertSee('mail service accepted')->assertSee('markjandoc@gmail.com');
        $this->assertSame('reviewing', $applicant->fresh()->status);
        $this->assertDatabaseCount('applicants', 1);
        $this->assertDatabaseCount('applicant_status_changes', 0);
        $this->assertDatabaseHas('activity_logs', ['event' => 'status_settings.test_sent']);
    }

    #[DataProvider('statuses')]
    public function test_each_status_shows_failed_result_without_exposing_transport_secrets(string $key): void
    {
        $this->ready();
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::where('key', $key)->firstOrFail();
        Mail::shouldReceive('purge')->zeroOrMoreTimes();
        Mail::shouldReceive('to')->once()->andThrow(new \RuntimeException('Synthetic SMTP failure password=NeverExposeThisSecret'));
        $this->post(route('admin.status-settings.test', $definition), $this->payload($definition))
            ->assertSessionHas('status_test_result.outcome', 'failed');
        $page = $this->get(route('admin.status-settings.edit', $definition));
        $page->assertOk()->assertSee('Test email failed')->assertSee('check the SMTP host')->assertDontSee('NeverExposeThisSecret');
        $this->assertDatabaseCount('applicant_status_changes', 0);
        $this->assertDatabaseHas('activity_logs', ['event' => 'status_settings.test_failed']);
        $this->assertStringNotContainsString('NeverExposeThisSecret', \App\Models\ActivityLog::latest('id')->first()->toJson());
    }

    public function test_disabled_smtp_gives_failed_result_and_sends_nothing(): void
    {
        $this->ready(); EmailSetting::find(1)->update(['enabled' => false]); Mail::fake();
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::firstOrFail();
        $this->post(route('admin.status-settings.test', $definition), $this->payload($definition))
            ->assertSessionHas('status_test_result.outcome', 'failed');
        $this->get(route('admin.status-settings.edit', $definition))->assertSee('Test email failed')->assertSee('No email was sent');
        Mail::assertNothingSent();
    }

    public function test_stale_template_invalid_recipient_and_invalid_render_are_rejected(): void
    {
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->ready(); Mail::fake();
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::firstOrFail();
        $payload = $this->payload($definition); $definition->update(['email_heading' => 'Changed']);
        $this->post(route('admin.status-settings.test', $definition), $payload)->assertSessionHas('status_test_result.outcome', 'failed');
        $this->get(route('admin.status-settings.edit', $definition))->assertSee('updated after you opened');
        $this->from(route('admin.status-settings.edit', $definition))->post(route('admin.status-settings.test', $definition),
            array_replace($this->payload($definition), ['recipient' => 'invalid']))->assertSessionHasErrors(['recipient'], null, 'statusTest');
        $this->get(route('admin.status-settings.edit', $definition))->assertSee('Test email failed');
        $definition->update(['subject_template' => "Subject\nBcc: bad@example.test"]);
        $this->post(route('admin.status-settings.test', $definition), $this->payload($definition))->assertSessionHas('status_test_result.outcome', 'failed');
        Mail::assertNothingSent();
    }

    public function test_test_result_only_appears_on_the_status_that_was_tested(): void
    {
        $this->ready(); Mail::fake(); $this->actingAs(User::factory()->create(['role' => 'manager']));
        $definition = ApplicantStatusDefinition::where('key', 'hired')->firstOrFail();
        $this->post(route('admin.status-settings.test', $definition), $this->payload($definition))->assertSessionHas('status_test_result.outcome', 'sent');
        $other = ApplicantStatusDefinition::where('key', 'reviewing')->firstOrFail();
        $this->get(route('admin.status-settings.edit', $other))->assertDontSee('Test email sent');
    }

    public function test_guests_inactive_users_and_throttled_requests_cannot_send(): void
    {
        $this->ready(); Mail::fake(); $definition = ApplicantStatusDefinition::firstOrFail();
        $url = route('admin.status-settings.test', $definition);
        $this->post($url, $this->payload($definition))->assertRedirect('/admin/login');
        $this->actingAs(User::factory()->create(['role' => 'developer', 'status' => 'inactive']))->post($url, $this->payload($definition))->assertRedirect('/admin/login');
        $this->actingAs(User::factory()->create(['role' => 'manager']));
        for ($i = 0; $i < 3; $i++) $this->post($url, $this->payload($definition))->assertRedirect();
        $this->post($url, $this->payload($definition))->assertStatus(429);
        Mail::assertSent(ApplicantStatusTest::class, 3);
    }

    public function test_disabled_and_custom_statuses_can_be_tested_with_saved_content(): void
    {
        $this->ready(); Mail::fake(); $this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $definition = ApplicantStatusDefinition::create(['key' => 'custom', 'label' => 'Custom stage', 'tone' => 'olive', 'sort_order' => 100,
            'enabled' => false, 'is_default' => false, 'email_heading' => 'Custom heading', 'email_footer' => '',
            'subject_template' => 'Custom subject', 'message_template' => 'Hello {{applicant_name}}, custom message']);
        $this->post(route('admin.status-settings.test', $definition), $this->payload($definition))->assertSessionHas('status_test_result.outcome', 'sent');
        Mail::assertSent(ApplicantStatusTest::class, fn ($mail) => $mail->preview['subject'] === 'Custom subject');
    }
}
