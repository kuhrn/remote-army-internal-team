<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreApplicantRequest;
use App\Mail\ApplicationReceived;
use App\Models\Applicant;
use App\Services\ApplicantRepository;
use App\Services\ApplicantAttachments;
use Illuminate\Support\Arr;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\View\View;
use Throwable;

class ApplicationController extends Controller
{
    public function create(): View
    {
        return view('apply', [
            'formOptions' => config('application.options'),
        ]);
    }

    public function store(StoreApplicantRequest $request, ApplicantRepository $applicants, ApplicantAttachments $files): RedirectResponse
    {
        $validated = Arr::except($request->validated(), ApplicantAttachments::FIELDS);
        $attachments = $files->store($request);
        $validated['attachments'] = $attachments;

        $validated['privacy_consent'] = true;
        $validated['privacy_consent_at'] = now();
        $validated['marketing_consent'] = (bool) ($validated['marketing_consent'] ?? false);
        $validated['marketing_consent_at'] = $validated['marketing_consent'] ? now() : null;
        $validated['privacy_notice_version'] = config('privacy.version');
        try {
            $applicant = $applicants->create($validated);
        } catch (Throwable $exception) {
            $files->delete($attachments);
            if ($exception instanceof UniqueConstraintViolationException && str_contains(strtolower($exception->getMessage()), 'email')) {
                return back()
                    ->withInput()
                    ->withErrors(['email' => 'An application using this email address has already been submitted.']);
            }

            throw $exception;
        }

        $this->sendApplicationReceipt($applicant);

        return redirect()->route('thank-you')->with('application_id', $applicant->reference_number);
    }

    private function sendApplicationReceipt(Applicant $applicant): void
    {
        if (! config('application.receipt_email_enabled')) {
            return;
        }

        try {
            Mail::to($applicant->email)->send(new ApplicationReceived($applicant));
        } catch (Throwable $exception) {
            Log::warning('Applicant receipt email failed.', [
                'route' => 'apply.store',
                'reference_number' => $applicant->reference_number,
                'exception' => get_class($exception),
            ]);
        }
    }

    public function thankYou(): View
    {
        return view('thank-you', [
            'applicationId' => session('application_id'),
        ]);
    }
}
