@php
    $options = $formOptions ?? config('application.options');
    $optionLabel = function (string $group, $value) use ($options): string {
        if (! filled($value)) {
            return 'Not provided';
        }

        return $options[$group][$value] ?? (string) $value;
    };
    $display = fn ($value): string => filled($value) ? (string) $value : 'Not provided';
    $aiTools = is_array($applicant->ai_tools) ? $applicant->ai_tools : [];
    $initials = collect(explode(' ', $applicant->full_name))->map(fn ($part) => substr($part, 0, 1))->take(2)->join('');
    $privacyConsentAt = $applicant->privacy_consent_at?->format('M d, Y · g:i A');
    $marketingConsentAt = $applicant->marketing_consent_at?->format('M d, Y · g:i A');
@endphp

@extends('layouts.admin', ['title' => $applicant->full_name.' · Remote Army PH'])

@section('content')
    <a class="back-link" href="{{ route('admin.applicants.index') }}">@include('partials.icon', ['name' => 'arrow']) Back to applications</a>
    <div class="detail-top"><div class="detail-profile"><span class="detail-avatar">{{ $initials }}</span><div><h1>{{ $applicant->full_name }}</h1><p>Application {{ $applicant->reference_number }} · Submitted {{ $applicant->created_at?->format('M d, Y · g:i A') }}</p></div></div><div class="detail-actions">@can('update', $applicant)<a class="btn btn-secondary" href="{{ route('admin.applicants.edit', $applicant->reference_number) }}">Edit applicant</a>@endcan @can('delete', $applicant)<a class="btn btn-danger" href="{{ route('admin.applicants.confirm-destroy', $applicant->reference_number) }}">Delete</a>@endcan<form class="status-form" method="GET" action="{{ route('admin.applicants.status.preview', $applicant->reference_number) }}"><label for="status">Update status</label><select id="status" name="status" required><option value="">Choose status</option>@foreach ($statusOptions as $option)<option value="{{ $option }}" @selected($applicant->status === $option)>{{ $statusLabels[$option] ?? $option }}</option>@endforeach</select><button type="submit">Review message</button></form></div></div>

    @if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
    <div class="detail-grid">
        <div>
            <section class="detail-card recruitment-answers"><h2>Application answers</h2>
                @foreach (config('recruitment.fields') as $field => $definition)
                    <div class="answer-block"><h3 class="answer-label">{{ $definition['label'] }}</h3>
                        @if ($definition['type'] === 'file')
                            @if (isset(($applicant->attachments ?? [])[$field]))<a class="text-link attachment-download" href="{{ route('admin.applicants.attachments', [$applicant->reference_number, $field]) }}">Download {{ $applicant->attachments[$field]['name'] }}</a><small>{{ number_format($applicant->attachments[$field]['size'] / 1024) }} KB</small>@else<p>Not provided</p>@endif
                        @elseif (isset($definition['options']))<p>{{ $optionLabel($definition['options'], $applicant->getAttribute($field)) }}</p>
                        @elseif ($definition['type'] === 'url' && str_starts_with((string) $applicant->getAttribute($field), 'https://'))<p class="answer-text"><a class="text-link" href="{{ $applicant->getAttribute($field) }}" target="_blank" rel="noopener noreferrer">Open video in Google Drive</a></p>
                        @else<p class="answer-text">{{ $display($applicant->getAttribute($field)) }}</p>@endif
                    </div>
                @endforeach
            </section>
        </div>

        <div>
            <section class="detail-card candidate-summary"><h2>Candidate summary</h2><dl><div><dt>Position</dt><dd>{{ $optionLabel('positions', $applicant->desired_position) }}</dd></div><div><dt>Weekly hours</dt><dd>{{ $optionLabel('weekly_availability', $applicant->weekly_availability) }}</dd></div><div><dt>Expected hourly rate</dt><dd>{{ $display($applicant->expected_hourly_rate) }}</dd></div></dl><a href="mailto:{{ $applicant->email }}">{{ $applicant->email }}</a><p>WhatsApp: {{ $applicant->mobile_number }}</p></section>
            <section class="detail-card candidate-attachments"><h2>Supporting files</h2>@foreach (['resume' => 'Résumé / CV', 'internet_speed' => 'Internet speed', 'portfolio' => 'Portfolio'] as $file => $label)<div><strong>{{ $label }}</strong>@if (isset(($applicant->attachments ?? [])[$file]))<a href="{{ route('admin.applicants.attachments', [$applicant->reference_number, $file]) }}">Download {{ $applicant->attachments[$file]['name'] }}</a>@else<span>Not provided</span>@endif</div>@endforeach</section>
            <section class="detail-card"><h2>Application information</h2><div class="activity-line"><span class="activity-dot"></span><span>Applied on <strong>{{ $applicant->created_at?->format('M d, Y · g:i A') }}</strong></span></div><div class="activity-line"><span class="activity-dot"></span><span>Current status @include('admin.partials.status-badge', ['status' => $applicant->status])</span></div>@if (filled($applicant->referral_source))<div class="activity-line"><span class="activity-dot"></span><span>Referral source <strong>{{ $optionLabel('referral_sources', $applicant->referral_source) }}@if ($applicant->referral_source === 'other' && filled($applicant->referral_source_other)) — {{ $applicant->referral_source_other }}@endif</strong></span></div>@endif</section>

            <section class="detail-card privacy-detail-card"><h2>Privacy &amp; Consent</h2><dl class="detail-info-grid"><div class="detail-info"><dt>Application processing consent</dt><dd><span class="privacy-consent-badge">{{ $applicant->privacy_consent ? 'Yes' : 'No' }}</span></dd></div><div class="detail-info"><dt>Date / time</dt><dd>{{ $privacyConsentAt ?: 'Not recorded' }}</dd></div><div class="detail-info"><dt>Marketing communications</dt><dd><span class="privacy-consent-badge {{ $applicant->marketing_consent ? 'is-opted-in' : 'is-not-opted-in' }}">{{ $applicant->marketing_consent ? 'Opted In' : 'Not Opted In' }}</span></dd></div><div class="detail-info"><dt>Marketing date / time</dt><dd>{{ $applicant->marketing_consent && $marketingConsentAt ? $marketingConsentAt : 'Not applicable' }}</dd></div><div class="detail-info"><dt>Privacy Notice version</dt><dd>{{ $applicant->privacy_notice_version ?: 'Not recorded' }}</dd></div></dl><p class="privacy-admin-note">Consent records reflect what the applicant submitted and are not editable from this view.</p></section>

            <section class="detail-card status-history"><h2>Status notifications</h2><p class="field-helper">Sent means the mail service accepted the email; inbox delivery can vary.</p>@forelse ($applicant->statusChanges as $change)<div class="status-history-item">@include('admin.partials.status-badge', ['status' => $change->to_status, 'presentation' => $change->presentation])<span class="delivery-badge delivery-{{ $change->delivery_status }}">{{ ucfirst($change->delivery_status) }}</span><p>{{ $change->recipient }}</p><small>{{ $change->actor_name }} · {{ $change->created_at->format('M d, Y · g:i A') }}</small>@if ($change->sent_at)<small>Sent {{ $change->sent_at->format('M d, Y · g:i A') }}</small>@endif @if (in_array($change->delivery_status, ['pending', 'failed'], true) && $change->to_status === $applicant->status && $change->recipient === $applicant->email)<a class="text-link" href="{{ route('admin.applicants.email.preview', [$applicant->reference_number, $change]) }}">Review &amp; retry email</a>@endif @if ($change->delivery_status === 'sending')<p class="field-helper">Delivery is being processed. If this remains unchanged, ask an administrator to check delivery before retrying.</p>@endif</div>@empty<p class="field-helper">No status messages have been confirmed yet.</p>@endforelse</section>
            <section class="detail-card notes-card"><div class="notes-heading"><div><h2>Internal notes</h2><p>Visible only to the Remote Army PH administration team. Newest notes appear first.</p></div><span class="admin-only-badge">ADMIN ONLY</span></div><div class="note-list">@forelse ($applicant->notes as $note)<div class="note"><p>{{ $note->note }}</p><small>{{ $note->author_name ?? $note->user?->name ?? 'Former user' }} · {{ $note->created_at?->format('M d, Y · g:i A') }}</small></div>@empty<p style="margin:0;color:#9aa69e;font-size:11px">No notes yet. Add the first internal note below.</p>@endforelse</div><form class="note-form" method="POST" action="{{ route('admin.applicants.notes', $applicant->reference_number) }}">@csrf<textarea name="note" placeholder="Add a note for the review team…" required></textarea><button type="submit">Add internal note</button></form></section>
        </div>
    </div>
@endsection
