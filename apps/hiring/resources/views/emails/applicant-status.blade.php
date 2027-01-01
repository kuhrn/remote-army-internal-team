<x-email-page :title="$change->subject" :preheader="\App\Services\ApplicantEmailContent::preheader($change->message)">
@include('partials.status-email', ['presentation' => $change->presentation ?? ['tone' => 'olive', 'heading' => 'Remote Army PH', 'footer' => ''], 'body' => $change->message, 'reference' => $change->applicant?->reference_number, 'emailMessage' => $message])
</x-email-page>
