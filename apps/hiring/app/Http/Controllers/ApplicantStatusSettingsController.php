<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Mail\ApplicantStatusTest;
use App\Models\Applicant;
use App\Models\ApplicantStatusDefinition;
use App\Services\ActivityLogger;
use App\Services\ApplicantStatusCatalog;
use App\Services\ApplicantStatusMessages;
use App\Services\ApplicantStatusWorkflow;
use App\Services\OutgoingEmailSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class ApplicantStatusSettingsController extends Controller
{
    public function index(ApplicantStatusCatalog $catalog)
    {
        Gate::authorize('edit-status-messages');
        return view('admin.settings.statuses.index', [
            'definitions' => $catalog->all(),
            'counts' => Applicant::selectRaw('status, COUNT(*) as aggregate')->groupBy('status')->pluck('aggregate', 'status'),
        ]);
    }

    public function create()
    {
        Gate::authorize('manage-statuses');
        return $this->form(new ApplicantStatusDefinition([
            'label' => '', 'tone' => 'olive', 'enabled' => true, 'sort_order' => 70,
            'email_heading' => 'Remote Army PH', 'email_footer' => '',
            'subject_template' => '{{company}} — {{status}} ({{reference}})',
            'message_template' => "Hello {{applicant_name}},\n\nYour application status is now {{status}}.\n\nApplication reference: {{reference}}\n\nIf you have questions, reply to this email.\n\nRemote Army PH Hiring Team",
        ]));
    }

    public function edit(ApplicantStatusDefinition $definition)
    {
        Gate::authorize('edit-status-messages');
        return $this->form($definition);
    }

    private function form(ApplicantStatusDefinition $definition)
    {
        return view('admin.settings.statuses.edit', [
            'definition' => $definition, 'tones' => ApplicantStatusCatalog::TONES,
            'tokens' => ApplicantStatusMessages::TOKENS,
            'mailReady' => app(ApplicantStatusWorkflow::class)->mailReady(),
        ]);
    }

    public function test(
        Request $request,
        ApplicantStatusDefinition $definition,
        ApplicantStatusMessages $messages,
        OutgoingEmailSettings $settings,
        ApplicantStatusWorkflow $workflow,
        ActivityLogger $logger
    ) {
        Gate::authorize('edit-status-messages');
        $input = $request->validateWithBag('statusTest', [
            'recipient' => ['required', 'email', 'max:160'],
            'version' => ['required', 'string', 'size:64'],
        ]);
        if (! hash_equals(hash('sha256', json_encode($definition->getAttributes())), $input['version'])) {
            return $this->testResult($request, $definition, false,
                'This status was updated after you opened the page. Review the latest saved message before testing.');
        }
        $settings->apply();
        if (! $workflow->mailReady()) {
            return $this->testResult($request, $definition, false,
                'No email was sent. Enable your SMTP configuration in Email Settings before sending a status test.');
        }
        $sample = new Applicant([
            'full_name' => 'Alex Santos', 'reference_number' => 'RA-2026-00001',
            'desired_position' => 'general_va',
        ]);
        try {
            $preview = $messages->render($sample, $definition);
        } catch (ValidationException $exception) {
            return $this->testResult($request, $definition, false,
                'No email was sent. '.implode(' ', \Illuminate\Support\Arr::flatten($exception->errors())));
        }
        try {
            Mail::to(strtolower(trim($input['recipient'])))->send(new ApplicantStatusTest($preview));
        } catch (Throwable $exception) {
            // SMTP exceptions can include credentials; record only the status, not the exception.
            $logger->log(ActivityEvent::STATUS_TEST_FAILED, $request->user(), $definition,
                'Status test email could not be sent.', ['status_key' => $definition->key]);
            return $this->testResult($request, $definition, false,
                'The status test email could not be sent. Ask an administrator to check the SMTP host, port, encryption, and credentials, then try again.');
        }
        $logger->log(ActivityEvent::STATUS_TEST_SENT, $request->user(), $definition,
            'Status test email accepted by mail service.', ['status_key' => $definition->key]);

        return $this->testResult($request, $definition, true,
            'The mail service accepted your '.$definition->label.' test email. Check the recipient’s inbox and spam folder to confirm delivery.');
    }

    private function testResult(Request $request, ApplicantStatusDefinition $definition, bool $sent, string $message)
    {
        return redirect()->to(route('admin.status-settings.edit', $definition).'#status-test-heading')
            ->withInput($request->only('recipient'))
            ->with('status_test_result', [
                'definition_id' => $definition->id,
                'outcome' => $sent ? 'sent' : 'failed',
                'message' => $message,
                'recipient' => strtolower(trim($request->input('recipient'))),
                'checked_at' => now()->format('M j, Y, g:i A T'),
            ]);
    }

    public function store(Request $request, ActivityLogger $logger)
    {
        Gate::authorize('manage-statuses');
        $data = $this->validated($request, null);
        $definition = DB::transaction(function () use ($data, $request, $logger) {
            ApplicantStatusDefinition::orderBy('id')->lockForUpdate()->get();
            if ($data['is_default'] && ! $data['enabled']) {
                throw ValidationException::withMessages(['enabled' => 'The starting status must be enabled.']);
            }
            if ($data['is_default']) {
                ApplicantStatusDefinition::where('is_default', true)->update(['is_default' => false, 'updated_at' => now()]);
            }
            $definition = ApplicantStatusDefinition::create([...$data,
                'key' => substr(Str::slug($data['label'], '_'), 0, 30).'_'.Str::lower(Str::random(6)),
                'updated_by' => $request->user()->id,
            ]);
            $logger->log(ActivityEvent::STATUS_SETTINGS_UPDATED, $request->user(), $definition,
                'Created an application status.', ['status_key' => $definition->key, 'changed_fields' => array_keys($data)]);
            return $definition;
        });
        return redirect()->route('admin.status-settings.edit', $definition)->with('success', 'Status created. Enabled statuses are available to the hiring team.');
    }

    public function update(Request $request, ApplicantStatusDefinition $definition, ActivityLogger $logger)
    {
        Gate::authorize('edit-status-messages');
        $data = $this->validated($request, $definition);
        $version = $request->validate(['version' => ['required', 'string']])['version'];
        DB::transaction(function () use ($data, $version, $request, $definition, $logger) {
            // All structure changes share a lock, keeping one enabled starting status.
            $rows = ApplicantStatusDefinition::orderBy('id')->lockForUpdate()->get();
            $locked = $rows->firstWhere('id', $definition->id);
            abort_unless($locked, 404);
            if ($version !== hash('sha256', json_encode($locked->getAttributes()))) {
                throw ValidationException::withMessages(['version' => 'Someone updated this status while you were editing. Reload the page and review their changes before saving.']);
            }
            if (array_key_exists('is_default', $data)) {
                if ($locked->is_default && (! $data['is_default'] || ! $data['enabled'])) {
                    throw ValidationException::withMessages(['is_default' => 'Choose another starting status first. The current starting status must remain enabled.']);
                }
                if ($data['is_default'] && ! $data['enabled']) {
                    throw ValidationException::withMessages(['enabled' => 'The starting status must be enabled.']);
                }
                if ($data['is_default'] && ! $locked->is_default) {
                    ApplicantStatusDefinition::where('is_default', true)->update(['is_default' => false, 'updated_at' => now()]);
                }
            }
            $locked->fill($data);
            $changed = array_keys($locked->getDirty());
            $locked->updated_by = $request->user()->id;
            $locked->save();
            $logger->log(ActivityEvent::STATUS_SETTINGS_UPDATED, $request->user(), $locked,
                'Updated application status settings.', ['status_key' => $locked->key, 'changed_fields' => $changed]);
        });
        return redirect()->route('admin.status-settings.edit', $definition)->with('success', 'Status settings saved. Future confirmations will use this design and message.');
    }

    private function validated(Request $request, ?ApplicantStatusDefinition $definition): array
    {
        $canManage = Gate::allows('manage-statuses');
        $data = $request->validate([
            'label' => $canManage ? ['required', 'string', 'max:80', Rule::unique('applicant_status_definitions')->ignore($definition?->id)] : ['prohibited'],
            'sort_order' => $canManage ? ['required', 'integer', 'min:0', 'max:9999'] : ['prohibited'],
            'enabled' => $canManage ? ['required', 'boolean'] : ['prohibited'],
            'is_default' => $canManage ? ['required', 'boolean'] : ['prohibited'],
            'tone' => ['required', Rule::in(array_keys(ApplicantStatusCatalog::TONES))],
            'email_heading' => ['required', 'string', 'max:120'],
            'email_footer' => ['nullable', 'string', 'max:1000'],
            'subject_template' => ['required', 'string', 'max:160', 'not_regex:/[\r\n]/'],
            'message_template' => ['required', 'string', 'max:10000'],
        ]);
        if (! $canManage) {
            // Prohibited fields can be submitted empty; never persist them for staff.
            $data = array_intersect_key($data, array_flip(['tone', 'email_heading', 'email_footer', 'subject_template', 'message_template']));
        }
        foreach (['email_heading', 'email_footer', 'subject_template', 'message_template'] as $field) {
            preg_match_all('/\{\{(.*?)\}\}/s', $data[$field] ?? '', $matches);
            $unknown = array_diff(array_map('trim', $matches[1]), ApplicantStatusMessages::TOKENS);
            if ($unknown) {
                throw ValidationException::withMessages([$field => 'Unknown placeholder: '.implode(', ', array_unique($unknown)).'. Use the placeholders listed beside the editor.']);
            }
        }
        return $data;
    }
}
