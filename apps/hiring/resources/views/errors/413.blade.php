@extends('layouts.app', ['title' => 'Upload too large · Remote Army PH'])
@section('body')
@include('partials.public-header')
<main class="recruitment-page"><div class="recruitment-shell"><div class="recruitment-intro"><h1>Your upload is too large.</h1><p>Each attachment must be 10 MB or smaller. Please return to the form, choose smaller files, and submit again.</p><a class="btn btn-primary" href="{{ route('apply') }}">Return to application</a></div></div></main>
@include('partials.public-footer')
@endsection
