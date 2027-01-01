<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Mail\OutgoingEmailTest;
use App\Models\EmailSetting;
use App\Services\ActivityLogger;
use App\Services\ApplicantStatusWorkflow;
use App\Services\OutgoingEmailSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;
use Throwable;

class EmailSettingsController extends Controller
{
    private function authorizeSettings(Request $request): void
    {
        abort_unless($request->user()?->isActive() && $request->user()->canManageUsers(), 403);
    }

    public function edit(Request $request)
    {
        $this->authorizeSettings($request);
        return view('admin.settings.email', ['settings' => EmailSetting::find(1)]);
    }

    public function update(Request $request, ActivityLogger $logger)
    {
        $this->authorizeSettings($request);
        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
            'host' => ['required', 'string', 'max:253', 'regex:/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/'],
            'port' => ['required', 'integer', 'min:1', 'max:65535'],
            'encryption' => ['required', Rule::in(['tls', 'ssl', 'none'])],
            'username' => ['nullable', 'string', 'max:255'],
            'password' => ['nullable', 'string', 'max:4096'],
            'from_address' => ['required', 'email', 'max:160'],
            'from_name' => ['required', 'string', 'max:120'],
            'reply_to' => ['nullable', 'email', 'max:160'],
        ]);
        $settings = EmailSetting::find(1) ?? new EmailSetting;
        $settings->id = 1;
        if (! filled($validated['password'] ?? null)) {
            unset($validated['password']);
        }
        foreach (['from_address', 'reply_to'] as $field) {
            if (filled($validated[$field] ?? null)) {
                $validated[$field] = strtolower(trim($validated[$field]));
            }
        }
        $settings->fill($validated)->forceFill(['updated_by' => $request->user()->id])->save();
        $logger->log(ActivityEvent::EMAIL_SETTINGS_UPDATED, $request->user(), null,
            'Updated outgoing email settings.', ['enabled' => $settings->enabled]);
        return back()->with('success', 'Email settings saved. Send a test email to verify delivery.');
    }

    public function test(Request $request, OutgoingEmailSettings $settings, ApplicantStatusWorkflow $workflow, ActivityLogger $logger)
    {
        $this->authorizeSettings($request);
        $input = $request->validate(['recipient' => ['required', 'email', 'max:160']]);
        $settings->apply();
        if (! $workflow->mailReady()) {
            return back()->withErrors(['recipient' => 'Save and enable your SMTP configuration before sending a test email.']);
        }
        try {
            Mail::to(strtolower(trim($input['recipient'])))->send(new OutgoingEmailTest);
        } catch (Throwable $exception) {
            // Transport errors can include credentials; do not render or log the raw exception.
            return back()->withErrors(['recipient' => 'The test email could not be sent. Check the SMTP host, port, encryption, and credentials, then try again.']);
        }
        $logger->log(ActivityEvent::EMAIL_TEST_SENT, $request->user(), null, 'Test email accepted by mail service.');
        return back()->with('success', 'The mail service accepted the test email. Check the recipient’s inbox and spam folder to confirm delivery.');
    }
}
