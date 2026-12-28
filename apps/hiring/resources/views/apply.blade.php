@extends('layouts.app', ['title' => 'Application Form · Remote Army PH'])
@section('body')
    @include('partials.public-header')
    <main class="recruitment-page">
        <div class="recruitment-shell">
            <a class="breadcrumb" href="{{ route('home') }}">Back to careers</a>
            <div class="recruitment-intro"><h1>Remote Army Application Form</h1><p>Tell us about your experience and the work you’re looking for.</p><p class="recruitment-instructions">Fields marked <span class="required">*</span> are required. Have your internet-speed screenshot and PDF résumé ready.</p></div>
            @if ($errors->any())
                <div class="alert-errors recruitment-errors" role="alert" tabindex="-1"><h2>Please check your application</h2><ul>@foreach ($errors->messages() as $field => $messages)<li><a href="#{{ in_array($field, ['privacy_consent', 'marketing_consent']) ? $field : 'question-'.$field }}">{{ $messages[0] }}</a></li>@endforeach</ul><p>For your privacy, browsers cannot restore file selections. Please re-select your files before submitting again.</p></div>
            @endif
            <form class="recruitment-form" method="POST" action="{{ route('apply.store') }}" enctype="multipart/form-data" data-application-form>
                @csrf
                @include('partials.recruitment-fields')
                <section class="application-consent" aria-labelledby="consent-title"><h2 id="consent-title">Privacy &amp; consent</h2><p>We use your answers and attachments to review your application and contact you about recruitment. <a href="{{ route('privacy') }}">Read our Privacy Notice</a>.</p>
                    <label><input id="privacy_consent" type="checkbox" name="privacy_consent" value="1" @checked(old('privacy_consent')) required><span>{{ config('privacy.required_consent_text') }} <span class="required">*</span></span></label>
                    @error('privacy_consent')<p class="field-error">{{ $message }}</p>@enderror
                    <label><input id="marketing_consent" type="checkbox" name="marketing_consent" value="1" @checked(old('marketing_consent'))><span>I would also like to receive Remote Army PH news and opportunities. <span class="field-optional">Optional</span></span></label>
                    @error('marketing_consent')<p class="field-error">{{ $message }}</p>@enderror
                </section>
                <div class="recruitment-submit"><p>Check your answers and attachments before submitting.</p><button class="btn btn-primary" type="submit">Submit application @include('partials.icon', ['name' => 'arrow'])</button></div>
            </form>
        </div>
    </main>
    @include('partials.public-footer')
@endsection
