@extends('layouts.admin', ['title' => 'Edit '.$applicant->full_name.' · Remote Army PH'])
@section('content')
    <a class="back-link" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">Back to application</a>
    <div class="admin-page-heading"><div><h1>Edit applicant</h1><p>Update answers and replace attachments for {{ $applicant->reference_number }}.</p></div></div>
    <div class="recruitment-shell recruitment-admin">
        @if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach<p>Please re-select any replacement files before resubmitting.</p></div>@endif
        <form class="recruitment-form" method="POST" enctype="multipart/form-data" action="{{ route('admin.applicants.update', $applicant->reference_number) }}" data-application-form>
            @csrf @method('PUT')
            @include('partials.recruitment-fields')
            <div class="recruitment-submit"><p>Consent and reference records are managed separately.</p><button type="submit" class="btn btn-primary">Save applicant changes</button><a class="text-link" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">Cancel</a></div>
        </form>
    </div>
@endsection
