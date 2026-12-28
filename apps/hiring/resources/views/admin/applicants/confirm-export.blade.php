@extends('layouts.admin', ['title' => 'Confirm CSV export · Remote Army PH'])

@section('content')
    <a class="back-link" href="{{ route('admin.applicants.index', compact('search', 'status', 'position', 'hours', 'sort')) }}">@include('partials.icon', ['name' => 'arrow']) Back to applications</a>
    <div class="admin-page-heading"><div><h1>Export applications?</h1><p>Review the export before downloading.</p></div></div>
    <section class="detail-card application-export-confirmation">
        @include('admin.applicants.partials.export-confirmation')
    </section>
@endsection
