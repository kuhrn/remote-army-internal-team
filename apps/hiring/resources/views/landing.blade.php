@extends('layouts.app', ['title' => 'Careers · Remote Army PH'])

@section('body')
    @include('partials.public-header')
    <main class="careers-home">
        <section class="careers-hero container-wide">
            <h1>Find your place at <span>Remote Army PH.</span></h1>
            <p>Tell our hiring team about your experience, preferred role, and availability.</p>
            <div class="careers-actions"><a class="btn btn-primary" href="{{ route('apply') }}">Start your application @include('partials.icon', ['name' => 'arrow'])</a><a class="text-link" href="#how-it-works">How it works</a></div>
            <p class="careers-note">Before you start, have your PDF résumé and internet speed test screenshot ready. You’ll also be asked about your experience, skills, availability, and expected rate.</p>
        </section>
        <section class="careers-process container-wide" id="how-it-works" aria-labelledby="process-title">
            <div class="careers-process-intro"><h2 id="process-title">How it works</h2></div>
            <ol class="hiring-steps">
                <li><span class="hiring-step-number" aria-hidden="true">01</span><h3>Submit your application</h3><p>Choose your preferred role, tell us about your experience, and upload your documents.</p></li>
                <li><span class="hiring-step-number" aria-hidden="true">02</span><h3>Our team reviews it</h3><p>We review your background, skills, and availability for the role you selected.</p></li>
                <li><span class="hiring-step-number" aria-hidden="true">03</span><h3>Hear from us if there’s a match</h3><p>We’ll contact you about next steps using the details in your application.</p></li>
            </ol>
        </section>
    </main>
    @include('partials.public-footer')
@endsection
