<?php

namespace App\Http\Controllers;

use App\Services\ApplicantStatusCatalog;
use App\Models\Applicant;
use App\Models\ApplicantStatusChange;
use App\Services\ApplicantStatusMessages;
use App\Services\ApplicantStatusWorkflow;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class ApplicantStatusController extends Controller
{
    public function preview(Request $request, string $referenceNumber, ApplicantStatusMessages $messages, ApplicantStatusWorkflow $workflow)
    {
        $applicant = Applicant::where('reference_number', $referenceNumber)->firstOrFail();
        $this->authorize('update', $applicant);
        $input = $request->validate(['status' => ['required', Rule::in(app(ApplicantStatusCatalog::class)->values())]]);
        $status = $input['status'];
        $message = $messages->for($applicant, $status);
        $token = Str::random(48);
        $intents = array_slice($request->session()->get('applicant_status_intents', []), -9, null, true);
        $intents[$token] = [...$message, 'applicant_id' => $applicant->id, 'actor_id' => $request->user()->id,
            'name' => $applicant->full_name, 'recipient' => $applicant->email, 'from' => $applicant->status,
            'status' => $status, 'expires' => now()->addMinutes(15)->timestamp];
        $request->session()->put('applicant_status_intents', $intents);
        return view('admin.applicants.confirm-status', [
            'applicant' => $applicant, 'status' => $status, 'message' => $message,
            'token' => $token, 'mailReady' => $workflow->mailReady(), 'retry' => null,
        ]);
    }

    public function confirm(Request $request, string $referenceNumber, ApplicantStatusWorkflow $workflow)
    {
        $applicant = Applicant::where('reference_number', $referenceNumber)->firstOrFail();
        $this->authorize('update', $applicant);
        $input = $request->validate([
            'confirmation' => ['required', 'string', 'size:48'], 'confirm_send' => ['accepted'],
            // Optional per-applicant edit of the previewed body; the status template is unchanged.
            'message' => ['sometimes', 'required', 'string', 'max:10000'],
        ], ['message.required' => 'The email message cannot be empty.']);
        $intent = $request->session()->get('applicant_status_intents.'.$input['confirmation']);
        if (! $intent || $intent['applicant_id'] !== $applicant->id || $intent['actor_id'] !== $request->user()->id || $intent['expires'] < now()->timestamp) {
            return redirect()->route('admin.applicants.show', $referenceNumber)->withErrors(['status' => 'This confirmation has expired. Please select the status and review the message again.']);
        }
        if (array_key_exists('message', $input)) {
            $edited = str_replace(["\r\n", "\r"], "\n", $input['message']);
            $intent['message_edited'] = $edited !== str_replace(["\r\n", "\r"], "\n", trim($intent['message']));
            $intent['message'] = $edited;
        }
        $change = $workflow->confirm($request->user(), $applicant, $intent, $input['confirmation']);
        return $this->result($applicant, $change);
    }

    public function retryPreview(Request $request, string $referenceNumber, ApplicantStatusChange $change, ApplicantStatusWorkflow $workflow)
    {
        $applicant = Applicant::where('reference_number', $referenceNumber)->firstOrFail();
        $this->authorize('update', $applicant);
        abort_unless($change->applicant_id === $applicant->id, 404);
        abort_unless(in_array($change->delivery_status, ['pending', 'failed'], true), 409);
        return view('admin.applicants.confirm-status', [
            'applicant' => $applicant, 'status' => $change->to_status,
            'message' => ['subject' => $change->subject, 'message' => $change->message,
                'presentation' => $change->presentation ?? app(ApplicantStatusCatalog::class)->presentation($change->to_status)],
            'token' => null, 'mailReady' => $workflow->mailReady(), 'retry' => $change,
        ]);
    }

    public function retry(Request $request, string $referenceNumber, ApplicantStatusChange $change, ApplicantStatusWorkflow $workflow)
    {
        $applicant = Applicant::where('reference_number', $referenceNumber)->firstOrFail();
        $this->authorize('update', $applicant);
        abort_unless($change->applicant_id === $applicant->id, 404);
        $request->validate(['confirm_send' => ['accepted']]);
        $workflow->send($change, $request->user());
        return $this->result($applicant, $change->refresh());
    }

    private function result(Applicant $applicant, ApplicantStatusChange $change)
    {
        $result = match ($change->delivery_status) {
            'sent' => ['success', 'Status confirmed. The notification email was accepted by the mail service.'],
            'failed' => ['info', 'Status confirmed, but the email could not be sent. Check Email Settings, then retry from the notification history.'],
            'sending' => ['info', 'Status confirmed. Email delivery is in progress.'],
            default => ['info', 'Status confirmed. The email is saved as pending until outgoing email is configured.'],
        };
        return redirect()->route('admin.applicants.show', $applicant->reference_number)->with(...$result);
    }
}
