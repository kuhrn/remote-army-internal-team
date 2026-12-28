<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Http\Requests\StoreApplicantRequest;
use App\Mail\ApplicationReceived;
use App\Models\Applicant;
use App\Services\ActivityLogger;
use App\Services\ApplicantAttachments;
use App\Services\ApplicantRepository;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * The public application form, as data. The pages people see are in the repository's front-end (src/careers).
 * Questions, limits and notice wording come from config/recruitment.php, application.php and privacy.php.
 */
class ApplicationController extends Controller
{
    public function form(): JsonResponse
    {
        return response()->json([
            'fields' => collect(config('recruitment.fields'))->map(fn ($d, $field) => [
                'field' => $field, 'label' => $d['label'], 'type' => $d['type'], 'required' => $d['required'], 'max' => $d['max'] ?? null,
                'help' => $d['help'] ?? null, 'placeholder' => $d['placeholder'] ?? null, 'autocomplete' => $d['autocomplete'] ?? null,
                'accept' => $d['accept'] ?? null, 'formats' => $d['formats'] ?? null, 'hosts' => $d['hosts'] ?? null,
                'options' => isset($d['options']) ? collect(config('application.options.'.$d['options']))->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values() : null,
            ])->values(),
            'privacy' => config('privacy'),
        ])->header('Cache-Control', 'no-cache');
    }

    public function store(StoreApplicantRequest $request, ApplicantRepository $applicants, ApplicantAttachments $files): JsonResponse
    {
        // People never see this field; form-filling bots tick everything.
        if ($request->filled('leave_empty')) {
            throw ValidationException::withMessages(['form' => 'Your application could not be sent. Please reload the page and try again.']);
        }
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
                throw ValidationException::withMessages(['email' => 'An application using this email address has already been submitted.']);
            }

            throw $exception;
        }

        $this->sendApplicationReceipt($applicant);

        return response()->json(['reference' => $applicant->reference_number], 201);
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
                'route' => 'form.store',
                'reference_number' => $applicant->reference_number,
                'exception' => get_class($exception),
            ]);
            // The team sees it too: nobody reads the server log, and the applicant is left without a receipt.
            rescue(fn () => app(ActivityLogger::class)->log(ActivityEvent::APPLICATION_RECEIPT_FAILED, null, $applicant,
                'The “application received” email could not be sent. Check Email settings.'));
        }
    }
}
