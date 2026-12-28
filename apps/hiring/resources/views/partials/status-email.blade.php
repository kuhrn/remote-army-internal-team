@php
    $emailTone = \App\Services\ApplicantStatusCatalog::TONES[$presentation['tone'] ?? 'olive'] ?? \App\Services\ApplicantStatusCatalog::TONES['olive'];
@endphp
<div class="status-email-design" style="font-family:Arial,sans-serif;color:#202719;line-height:1.7;border-top:3px solid {{ $emailTone['foreground'] }};padding:24px;background:#ffffff;overflow-wrap:anywhere">
    @include('partials.status-email-header', ['heading' => $presentation['heading'] ?? 'Remote Army PH', 'headingColor' => $emailTone['foreground']])
    @if (! empty($editableForm))
    <textarea class="status-email-body status-email-editor" id="status-email-message" name="message" form="{{ $editableForm }}" rows="10" maxlength="10000" required aria-label="Email message (editable)" aria-describedby="status-email-edit-help">{{ $body }}</textarea>
    @else
    <div class="status-email-body" style="white-space:pre-wrap">{!! \App\Services\ApplicantEmailContent::html($body, $presentation['links'] ?? []) !!}</div>
    @endif
    @if (filled($presentation['footer'] ?? null))<div class="status-email-footer" style="white-space:pre-wrap;border-top:1px solid #d9e5dc;margin-top:24px;padding-top:18px;color:#626958;font-size:12px">{{ $presentation['footer'] }}</div>@endif
</div>
