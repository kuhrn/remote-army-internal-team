<?php

namespace Tests\Feature;

use App\Mail\ApplicantStatusNotification;
use App\Models\Applicant;
use App\Models\ApplicantStatusChange;
use App\Models\ApplicantStatusDefinition;
use App\Models\User;
use App\Services\ApplicantRepository;
use App\Services\ApplicantStatusCatalog;
use App\Services\ApplicantStatusMessages;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class ApplicantStatusSettingsTest extends TestCase
{
    use RefreshDatabase;

    private function definition(): ApplicantStatusDefinition
    {
        return ApplicantStatusDefinition::where('key', 'reviewing')->firstOrFail();
    }

    private function fields(ApplicantStatusDefinition $definition): array
    {
        return $definition->only(['label', 'tone', 'sort_order', 'enabled', 'is_default', 'email_heading', 'email_footer', 'subject_template', 'message_template'])
            + ['version' => hash('sha256', json_encode($definition->getAttributes()))];
    }

    private function mailReady(): void
    {
        config(['mail.default' => 'smtp', 'mail.mailers.smtp.transport' => 'smtp', 'mail.mailers.smtp.host' => 'localhost', 'mail.from.address' => 'support@remotearmyph.com']);
        Mail::fake();
    }

    public function test_seeded_settings_pages_render_for_admin_and_staff(): void
    {
        foreach (['developer', 'super_admin', 'manager'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]));
            $this->get('/admin/settings/statuses')->assertOk()->assertSee('Under Review')->assertSee('Edit design');
            $page = $this->get('/admin/settings/statuses/'.$this->definition()->id.'/edit')->assertOk()->assertSee('Personalize the message')->assertSee('template-email');
            if ($role === 'manager') {
                $page->assertDontSee('name="label"', false)->assertDontSee('name="enabled"', false);
            }
        }
    }

    public function test_admin_can_create_a_custom_status_and_it_can_be_confirmed(): void
    {
        $this->mailReady();$this->actingAs(User::factory()->create(['role' => 'super_admin']));
        $data = $this->fields($this->definition());
        unset($data['version']);
        $data = array_replace($data, ['label' => 'Assessment Complete', 'is_default' => false, 'sort_order' => 25, 'tone' => 'blue',
            'subject_template' => '{{company}}: {{status}} / {{reference}}',
            'message_template' => 'Hi {{applicant_name}}, your {{position}} application is {{status}}. Reference {{reference}}.']);
        $this->post('/admin/settings/statuses', $data)->assertSessionHasNoErrors()->assertRedirect();
        $custom = ApplicantStatusDefinition::where('label', 'Assessment Complete')->firstOrFail();
        $applicant = Applicant::factory()->create(['full_name' => 'Alex Santos', 'desired_position' => 'general_va']);
        $preview = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => $custom->key]))->assertOk()->assertSee('Assessment Complete')->assertSee('Alex Santos');
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $preview->viewData('token'), 'confirm_send' => 1])->assertSessionHasNoErrors();
        $this->assertSame($custom->key, $applicant->fresh()->status);
        $this->assertSame('blue', ApplicantStatusChange::firstOrFail()->presentation['tone']);
        Mail::assertSent(ApplicantStatusNotification::class, 1);
    }

    public function test_renaming_keeps_identity_and_updates_badges_filters_and_dashboard(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = $this->definition();$applicant = Applicant::factory()->create();
        $this->put('/admin/settings/statuses/'.$definition->id, array_replace($this->fields($definition), ['label' => 'Initial Evaluation', 'tone' => 'purple']))->assertSessionHasNoErrors();
        $this->assertSame('reviewing', $definition->fresh()->key);
        $this->assertSame('reviewing', $applicant->fresh()->status);
        $this->get('/admin/applications?status=reviewing')->assertOk()->assertSee('Initial Evaluation')->assertSee('status-tone-purple', false)->assertSee($applicant->email);
        $this->get('/admin/dashboard')->assertOk()->assertSee('Initial Evaluation');
    }

    public function test_manager_can_edit_design_and_messages_but_cannot_change_structure(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'manager']));
        $definition = $this->definition();
        $allowed = array_intersect_key($this->fields($definition), array_flip(['version', 'tone', 'email_heading', 'email_footer', 'subject_template', 'message_template']));
        $allowed = array_replace($allowed, ['tone' => 'blue', 'email_heading' => 'Hiring Update', 'message_template' => 'Hello {{applicant_name}}. Your status is {{status}}.']);
        $this->put('/admin/settings/statuses/'.$definition->id, $allowed)->assertSessionHasNoErrors();
        $this->assertSame('blue', $definition->fresh()->tone);
        $this->get('/admin/settings/statuses/create')->assertForbidden();
        $this->post('/admin/settings/statuses', $allowed)->assertForbidden();
        $allowed['version'] = hash('sha256', json_encode($definition->fresh()->getAttributes()));
        foreach (['label' => 'Unauthorized name', 'enabled' => 0, 'is_default' => 1, 'sort_order' => 999] as $field => $value) {
            $this->put('/admin/settings/statuses/'.$definition->id, $allowed + [$field => $value])->assertSessionHasErrors($field);
        }
        $this->assertSame('Under Review', $definition->fresh()->label);
        $this->assertTrue($definition->fresh()->enabled);
        // An empty prohibited field must never be persisted.
        $this->put('/admin/settings/statuses/'.$definition->id, $allowed + ['label' => ''])->assertSessionHasNoErrors();
        $this->assertSame('Under Review', $definition->fresh()->label);
    }

    public function test_disabled_status_cannot_be_selected_but_records_and_filters_remain(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = ApplicantStatusDefinition::where('key', 'declined')->firstOrFail();
        $applicant = Applicant::factory()->create(['status' => 'declined']);
        $this->put('/admin/settings/statuses/'.$definition->id, array_replace($this->fields($definition), ['enabled' => false]))->assertSessionHasNoErrors();
        $this->get('/admin/applications?status=declined')->assertOk()->assertSee($applicant->email);
        $page = $this->get(route('admin.applicants.show', $applicant->reference_number))->assertOk();
        $page->assertDontSee('value="declined"', false);
        $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'declined']))->assertSessionHasErrors('status');
        $this->assertDatabaseHas('applicants', ['id' => $applicant->id, 'status' => 'declined']);
    }

    public function test_new_default_applies_to_new_applications_and_last_default_is_protected(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));
        $definition = $this->definition();
        $this->put('/admin/settings/statuses/'.$definition->id, array_replace($this->fields($definition), ['enabled' => false]))->assertSessionHasErrors('is_default');
        $this->put('/admin/settings/statuses/'.$definition->id, array_replace($this->fields($definition), ['is_default' => false]))->assertSessionHasErrors('is_default');
        $next = ApplicantStatusDefinition::where('key', 'interview_scheduled')->firstOrFail();
        $existing = Applicant::factory()->create();
        $this->put('/admin/settings/statuses/'.$next->id, array_replace($this->fields($next), ['is_default' => true]))->assertSessionHasNoErrors();
        $this->assertDatabaseCount('applicant_status_definitions', 6);
        $this->assertSame(1, ApplicantStatusDefinition::where('is_default', true)->count());
        $this->app->forgetScopedInstances();
        $new = app(ApplicantRepository::class)->create(Applicant::factory()->raw());
        $this->assertSame('interview_scheduled', $new->status);
        $this->assertSame('reviewing', $existing->fresh()->status);
    }

    public function test_unknown_placeholders_invalid_colors_and_header_injection_are_rejected(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));$definition = $this->definition();
        foreach (['message_template' => 'Hello {{password}}', 'email_footer' => '{{company.name}}', 'tone' => '<script>', 'subject_template' => "Subject\nBcc: attacker@example.test", 'label' => 'Hired'] as $field => $value) {
            $this->put('/admin/settings/statuses/'.$definition->id, array_replace($this->fields($definition), [$field => $value]))->assertSessionHasErrors($field);
        }
    }

    public function test_concurrent_template_edit_is_rejected(): void
    {
        $this->actingAs(User::factory()->create(['role' => 'developer']));$definition = $this->definition();
        $old = $this->fields($definition);$definition->update(['email_heading' => 'Someone else saved this']);
        $this->put('/admin/settings/statuses/'.$definition->id, $old)->assertSessionHasErrors('version');
        $this->assertSame('Someone else saved this', $definition->fresh()->email_heading);
    }

    public function test_disabled_after_preview_is_rejected_at_confirmation(): void
    {
        $this->mailReady();$this->actingAs(User::factory()->create(['role' => 'developer']));$applicant = Applicant::factory()->create();
        $token = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'hired']))->assertOk()->viewData('token');
        ApplicantStatusDefinition::where('key', 'hired')->update(['enabled' => false]);
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $token, 'confirm_send' => 1])->assertSessionHasErrors('status');
        $this->assertSame('reviewing', $applicant->fresh()->status);Mail::assertNothingSent();
    }

    public function test_confirmation_and_retry_preserve_original_message_and_design(): void
    {
        config(['mail.default' => 'log']);Mail::fake();$this->actingAs(User::factory()->create(['role' => 'developer']));$applicant = Applicant::factory()->create();
        $definition = ApplicantStatusDefinition::where('key', 'hired')->firstOrFail();
        $definition->update(['email_heading' => 'Original Heading', 'email_footer' => 'Original Footer', 'tone' => 'purple', 'message_template' => 'Original message for {{applicant_name}}']);
        $preview = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'hired']))->assertOk();
        $definition->update(['email_heading' => 'Changed Heading', 'email_footer' => 'Changed Footer', 'tone' => 'blue', 'message_template' => 'Changed Message']);
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $preview->viewData('token'), 'confirm_send' => 1])->assertSessionHasNoErrors();
        $change = ApplicantStatusChange::firstOrFail();
        $this->assertSame('purple', $change->presentation['tone']);
        $this->assertSame('Original Heading', $change->presentation['heading']);
        $this->assertStringContainsString('Original message', $change->message);
        $this->get(route('admin.applicants.email.preview', [$applicant->reference_number, $change]))->assertOk()->assertSee('Original Heading')->assertSee('Original Footer')->assertDontSee('Changed Message');
        $html = (new ApplicantStatusNotification($change))->render();
        $this->assertStringContainsString('Original Heading', $html);
        $this->assertStringContainsString('Original Footer', $html);
        $this->mailReady();
        $this->post(route('admin.applicants.email.retry', [$applicant->reference_number, $change]), ['confirm_send' => 1])->assertSessionHas('success');
        Mail::assertSent(ApplicantStatusNotification::class, fn ($mail) => $mail->change->presentation['heading'] === 'Original Heading');
    }

    public function test_applicant_supplied_html_is_escaped_in_preview_and_outgoing_email(): void
    {
        config(['mail.default' => 'log']);Mail::fake();$this->actingAs(User::factory()->create());
        $applicant = Applicant::factory()->create(['full_name' => '<script>alert("x")</script>']);
        $preview = $this->get(route('admin.applicants.status.preview', [$applicant->reference_number, 'status' => 'hired']))->assertOk()->assertDontSee('<script>alert(', false)->assertSee('&lt;script&gt;', false);
        $this->patch(route('admin.applicants.status', $applicant->reference_number), ['confirmation' => $preview->viewData('token'), 'confirm_send' => 1])->assertSessionHasNoErrors();
        $html = (new ApplicantStatusNotification(ApplicantStatusChange::firstOrFail()))->render();
        $this->assertStringNotContainsString('<script>alert(', $html);
        $this->assertStringContainsString('&lt;script&gt;', $html);
    }

    public function test_guests_and_inactive_accounts_cannot_access_status_settings(): void
    {
        $this->get('/admin/settings/statuses')->assertRedirect('/admin/login');
        $this->actingAs(User::factory()->create(['status' => 'disabled']))->get('/admin/settings/statuses')->assertRedirect('/admin/login');
    }
}
