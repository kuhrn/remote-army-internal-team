@extends('layouts.admin', ['title' => 'Delete Application · Remote Army PH'])

@section('content')
    <a class="back-link" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">@include('partials.icon', ['name' => 'arrow']) Back to application</a>
    <div class="admin-page-heading"><div><span class="eyebrow"><span class="eyebrow-dot"></span> Application management</span><h1>Delete Application?</h1><p>Review this destructive action before confirming.</p></div></div>
    <section class="form-card admin-form-card delete-card">
        <p>You are about to permanently delete:</p>
        <dl class="delete-details"><div><dt>Reference</dt><dd>{{ $applicant->reference_number }}</dd></div><div><dt>Applicant</dt><dd>{{ $applicant->full_name }}</dd></div><div><dt>Email</dt><dd>{{ $applicant->email }}</dd></div></dl>
        <p class="delete-warning">This action permanently removes the application record and its internal notes. Unrelated users and audit logs are retained. This action cannot be undone.</p>
        <div class="delete-actions"><a class="btn btn-secondary" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">Cancel</a><form method="POST" action="{{ route('admin.applicants.destroy', $applicant->reference_number) }}">@csrf @method('DELETE')<button class="btn btn-danger" type="submit">Delete Application</button></form></div>
    </section>
@endsection
