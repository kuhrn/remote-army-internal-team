<?php

namespace Tests\Feature;

use App\Models\Applicant;
use App\Models\ApplicantStatusChange;
use App\Models\ApplicantStatusDefinition;
use App\Models\EmailSetting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

class SmtpTransportTest extends TestCase
{
    use RefreshDatabase;

    private function capture(callable $send, string $sender = 'support@remotearmyph.com', bool $reject = false): string
    {
        $path = tempnam(sys_get_temp_dir(), 'ra-smtp-');
        $process = proc_open([PHP_BINARY, base_path('tests/Fixtures/smtp-capture.php'), $path, $reject ? 'reject' : 'accept'],
            [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        $this->assertIsResource($process);
        try {
            stream_set_timeout($pipes[1], 10);
            $address = trim(fgets($pipes[1]) ?: '');
            $this->assertMatchesRegularExpression('/^127\.0\.0\.1:\d+$/', $address, 'Loopback SMTP fixture failed to start.');
            $port = (int) substr(strrchr($address, ':'), 1);
            EmailSetting::forceCreate(['id' => 1, 'enabled' => true, 'host' => '127.0.0.1', 'port' => $port,
                'encryption' => 'none', 'from_address' => $sender, 'from_name' => 'Remote Army PH Hiring Team', 'reply_to' => $sender]);
            $send();
            $mime = file_get_contents($path);
            if (! $reject) $this->assertNotEmpty($mime, 'The SMTP server did not receive a message.');
            return quoted_printable_decode($mime);
        } finally {
            Mail::purge('hiring_smtp');
            proc_terminate($process);
            foreach ($pipes as $pipe) { if (is_resource($pipe)) { fclose($pipe); } }
            proc_close($process);unlink($path);
        }
    }

    public function test_admin_test_email_reaches_real_smtp_transport_with_requested_sender(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $mime = $this->capture(function () {
            $this->post('/admin/settings/email/test', ['recipient' => 'test-recipient@example.test'])->assertSessionHasNoErrors()->assertSessionHas('success');
        });
        $this->assertStringContainsString('From: Remote Army PH Hiring Team <support@remotearmyph.com>', $mime);
        $this->assertStringContainsString('To: test-recipient@example.test', $mime);
        $this->assertStringContainsString('Reply-To: Remote Army PH Hiring Team <support@remotearmyph.com>', $mime);
        $this->assertStringContainsString('Remote Army PH', $mime);
        $this->assertDatabaseHas('activity_logs', ['event' => 'email_settings.test_sent']);
    }

    public function test_custom_status_confirmation_sends_designed_email_through_real_smtp_transport(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        ApplicantStatusDefinition::where('key', 'hired')->update(['tone' => 'purple', 'email_heading' => 'Welcome to Remote Army PH',
            'email_footer' => 'Reply to support@remotearmyph.com with questions.',
            'subject_template' => 'Hiring confirmed: {{reference}}', 'message_template' => "Hello {{applicant_name}},\n\nYou are {{status}} for {{position}}."]);
        $applicant = Applicant::factory()->create(['full_name' => 'Test Applicant', 'email' => 'test-applicant@example.test', 'desired_position' => 'general_va']);
        $mime = $this->capture(function () use ($applicant) {
            $token = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'hired']))->assertOk()->viewData('token');
            $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHasNoErrors()->assertSessionHas('success');
        });
        $this->assertStringContainsString('From: Remote Army PH Hiring Team <support@remotearmyph.com>', $mime);
        $this->assertStringContainsString('To: test-applicant@example.test', $mime);
        $this->assertStringContainsString('Subject: Hiring confirmed: '.$applicant->reference_number, $mime);
        $this->assertStringContainsString('Hello Test Applicant', $mime);
        $this->assertStringContainsString('You are Hired for General VA.', $mime);
        $this->assertStringContainsString('Welcome to Remote Army PH', $mime);
        $this->assertStringContainsString('Reply to support@remotearmyph.com with questions.', $mime);
        $this->assertStringContainsString('#645087', $mime);
        $this->assertDatabaseHas('applicant_status_changes', ['applicant_id' => $applicant->id, 'delivery_status' => 'sent', 'attempts' => 1]);
        $this->assertNotNull(ApplicantStatusChange::firstOrFail()->sent_at);
    }
    public static function statusEmails(): array
    {
        $cases = [];
        foreach (['reviewing', 'declined', 'interview_scheduled', 'hired', 'offer_sent', 'onboarded'] as $key) {
            foreach (['notification', 'test'] as $kind) $cases[$key.' '.$kind] = [$key, $kind];
        }
        return $cases;
    }

    #[DataProvider('statusEmails')]
    public function test_all_status_notifications_and_tests_reach_smtp_with_inline_logo(string $key, string $kind): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::where('key', $key)->firstOrFail();
        $applicant = Applicant::factory()->create(['full_name' => 'Alex Santos', 'email' => 'local-recipient@example.test', 'desired_position' => 'general_va']);
        $mime = $this->capture(function () use ($applicant, $definition, $key, $kind) {
            if ($kind === 'test') {
                $this->post(route('admin.status-settings.test', $definition), ['recipient' => 'local-recipient@example.test',
                    'version' => hash('sha256', json_encode($definition->getAttributes()))])
                    ->assertSessionHasNoErrors()->assertSessionHas('status_test_result.outcome', 'sent');
                $this->assertDatabaseCount('applicant_status_changes', 0);
            } else {
                $token = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => $key]))->assertOk()->viewData('token');
                $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])
                    ->assertSessionHasNoErrors()->assertSessionHas('success');
                $this->assertDatabaseHas('applicant_status_changes', ['applicant_id' => $applicant->id, 'delivery_status' => 'sent']);
            }
        }, 'support@remotearmyph.com');
        $this->assertStringContainsString('From: Remote Army PH Hiring Team <support@remotearmyph.com>', $mime);
        $this->assertStringContainsString('Reply-To: Remote Army PH Hiring Team <support@remotearmyph.com>', $mime);
        $this->assertStringContainsString('To: local-recipient@example.test', $mime);
        $this->assertStringContainsString('Alex Santos', $mime);
        $this->assertStringContainsString('Content-Type: image/png', $mime);
        $this->assertStringContainsString('Content-Disposition: inline', $mime);
        $this->assertStringContainsString('src="cid:', $mime);
        $this->assertStringContainsString('Content-Type: text/plain', $mime);
        $this->assertStringContainsString('Content-Type: text/html', $mime);
        $this->assertStringNotContainsString('{{applicant_name}}', $mime);
        if ($kind === 'test') $this->assertStringContainsString('[TEST]', $mime);
        if ($key === 'reviewing') {
            foreach (['https://remotearmyph.com/va-academy/', 'https://www.linkedin.com/company/remote-army-ph/', 'https://remotearmyph.com/'] as $url) {
                $this->assertStringContainsString('href="'.$url.'"', $mime);
            }
        }
        if ($key === 'onboarded') {
            $this->assertStringContainsString('href="https://drive.google.com/drive/folders/1VzAs26qYADhxATBBqa9UE9nJuti-Ek9s"', $mime);
            $this->assertStringContainsString('href="https://forms.gle/Wao2oi5RM8Z2pgcn7"', $mime);
        }
    }

    public function test_smtp_rejection_shows_failed_result(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::firstOrFail();
        $this->capture(function () use ($definition) {
            $this->post(route('admin.status-settings.test', $definition), ['recipient' => 'local-recipient@example.test',
                'version' => hash('sha256', json_encode($definition->getAttributes()))])->assertSessionHas('status_test_result.outcome', 'failed');
            $this->get(route('admin.status-settings.edit', $definition))->assertSee('Test email failed');
            $this->assertDatabaseHas('activity_logs', ['event' => 'status_settings.test_failed']);
        }, 'support@remotearmyph.com', true);
    }

}
