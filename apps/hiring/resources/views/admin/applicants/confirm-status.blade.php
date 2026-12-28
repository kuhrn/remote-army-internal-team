@extends('layouts.admin', ['title' => 'Confirm applicant update · Remote Army PH'])
@section('content')
<a class="back-link" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">← Back to applicant</a>
<div class="admin-page-heading"><div><h1>{{ $retry ? 'Confirm email retry' : 'Confirm status & email' }}</h1><p>Review the recipient and message before confirming.</p></div>@can('edit-status-messages')<a class="btn btn-secondary" href="{{ route('admin.status-settings.index') }}">Status Settings</a>@endcan</div>
@if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
<section class="detail-card status-confirm-card">
<dl class="status-preview-meta"><div><dt>Applicant</dt><dd>{{ $applicant->full_name }} · {{ $applicant->reference_number }}</dd></div><div><dt>To</dt><dd>{{ $retry?->recipient ?? $applicant->email }}</dd></div><div><dt>{{ $retry ? 'Status' : 'New status' }}</dt><dd>@include('admin.partials.status-badge', ['status' => $status, 'presentation' => $message['presentation']])</dd></div><div><dt>Subject</dt><dd>{{ $message['subject'] }}</dd></div></dl>
@if ($retry)
<div class="status-email-preview status-designed-preview" aria-label="Email message">@include('partials.status-email', ['presentation' => $message['presentation'], 'body' => $message['message']])</div>
@else
<div class="status-email-preview status-designed-preview" aria-label="Email message">@include('partials.status-email', ['presentation' => $message['presentation'], 'body' => old('message', $message['message']), 'editableForm' => 'status-confirm-form'])</div>
<div class="status-email-edit-bar"><p class="field-helper" id="status-email-edit-help">You can edit the message above before sending. Changes apply to this email only; the template in Status Settings stays the same.</p><button class="btn btn-secondary" type="button" id="status-email-reset" data-template="{{ $message['message'] }}" hidden>Reset to template</button></div>
@endif
@if (! $mailReady)<div class="flash-message flash-info" role="status"><span>Email delivery is not configured. Confirming will save the status and a pending message.@if (auth()->user()->canManageUsers()) <a href="{{ route('admin.email-settings.edit') }}">Configure Email Settings</a>.@endif</span></div>@endif
@if ($retry)<p class="field-helper">A retry sends this saved message again. If the previous attempt reached the mail service before an error occurred, the applicant may receive a duplicate.</p>@endif
<form id="status-confirm-form" method="POST" action="{{ $retry ? route('admin.applicants.email.retry', [$applicant->reference_number, $retry]) : route('admin.applicants.status', $applicant->reference_number) }}">
@csrf
@if (! $retry)@method('PATCH')<input type="hidden" name="confirmation" value="{{ $token }}">@endif
<label class="consent-option account-checkbox"><input type="checkbox" name="confirm_send" value="1" required><span>I confirm this {{ $retry ? 'email retry' : 'status update and applicant notification' }}.</span></label>
<div class="status-confirm-actions"><button class="btn btn-primary" type="submit">{{ $retry ? 'Confirm & retry email' : 'Confirm status & send email' }}</button><a class="btn btn-secondary" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">Cancel</a></div>
</form>
</section>
@endsection
@if (! $retry)
@push('scripts')
<script>
(() => {
    const editor = document.getElementById('status-email-message');
    const reset = document.getElementById('status-email-reset');
    if (!editor || !reset) return;
    const grow = () => { editor.style.height = 'auto'; editor.style.height = editor.scrollHeight + 'px'; };
    const sync = () => { reset.hidden = editor.value === reset.dataset.template; grow(); };
    editor.addEventListener('input', sync);
    reset.addEventListener('click', () => { editor.value = reset.dataset.template; sync(); editor.focus(); });
    sync();
})();
</script>
@endpush
@endif
