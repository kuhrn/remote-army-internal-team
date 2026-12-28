@extends('layouts.app', ['title' => 'Application received · Remote Army PH'])
@section('body')
    @include('partials.public-header')
    <main class="success-wrap"><div class="container-narrow"><div class="success-card">
        <span class="success-check">@include('partials.icon', ['name' => 'check'])</span>
        <h1>Your application is in.</h1>
        <p>Thank you for applying to Remote Army PH. Our hiring team will review your experience and contact you if there’s a next step for your application.</p>
        @if ($applicationId)<span class="reference">REFERENCE · {{ $applicationId }}</span>@endif
        <a class="btn btn-primary" href="{{ route('home') }}">Return to home @include('partials.icon', ['name' => 'arrow'])</a>
        <span class="success-secondary">Keep your reference number for future enquiries.</span>
    </div></div></main>
    @include('partials.public-footer')
@endsection
