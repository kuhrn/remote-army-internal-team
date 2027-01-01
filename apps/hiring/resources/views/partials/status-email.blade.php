@php
    $emailTone = \App\Services\ApplicantStatusCatalog::TONES[$presentation['tone'] ?? 'olive'] ?? \App\Services\ApplicantStatusCatalog::TONES['olive'];
@endphp
<x-email-card :heading="$presentation['heading'] ?? 'Remote Army PH'" :color="$emailTone['foreground']" :reference="$reference ?? null" :note="$presentation['footer'] ?? null" :mail="$emailMessage ?? null">
    @if (! empty($editableForm))
    <textarea class="status-email-body status-email-editor" id="status-email-message" name="message" form="{{ $editableForm }}" rows="10" maxlength="10000" required aria-label="Email message (editable)" aria-describedby="status-email-edit-help">{{ $body }}</textarea>
    @else
    <div class="status-email-body" style="white-space:normal">{!! \App\Services\ApplicantEmailContent::paragraphs($body, $presentation['links'] ?? []) !!}</div>
    @endif
</x-email-card>
