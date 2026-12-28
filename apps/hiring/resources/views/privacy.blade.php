@extends('layouts.app', ['title' => 'Privacy Notice · Remote Army PH'])

@section('body')
    @include('partials.public-header')

    <main class="privacy-page">
        <div class="container-narrow privacy-layout">
            <a class="breadcrumb" href="{{ route('apply') }}">Application <span>/</span> Privacy Notice</a>
            <span class="eyebrow"><span class="eyebrow-dot"></span> Data privacy</span>
            <h1>Privacy Notice</h1>
            <p class="privacy-lead">{{ $privacy['form_intro'] }}</p>
            <div class="privacy-version"><span>Privacy Notice version</span><strong>{{ $privacy['version'] }}</strong></div>

            <article class="privacy-document">
                <section class="privacy-block">
                    <h2>Who is responsible?</h2>
                    <p><strong>{{ $privacy['controller_name'] }}</strong> is the organization currently named for this demo application and the hiring application and administration contact.</p>
                    <p class="privacy-production-note">{{ $privacy['controller_note'] }}</p>
                </section>

                <section class="privacy-block">
                    <h2>Information we collect</h2>
                    <p>Depending on what you provide, this application may collect:</p>
                    <ul class="privacy-list">@foreach ($privacy['collected_information'] as $item)<li>{{ $item }}</li>@endforeach</ul>
                </section>

                <section class="privacy-block">
                    <h2>How we use it</h2>
                    <p>{{ $privacy['form_processing_summary'] }}</p>
                    <ul class="privacy-list">@foreach ($privacy['purposes'] as $item)<li>{{ $item }}</li>@endforeach</ul>
                </section>

                <section class="privacy-block">
                    <h2>Recruitment communications</h2>
                    <p>Communications needed to manage an application or interview are operational communications, not marketing. They may include:</p>
                    <ul class="privacy-list">@foreach ($privacy['operational_communications'] as $item)<li>{{ $item }}</li>@endforeach</ul>
                    <p>General updates, announcements, events, programs, community opportunities, and other promotional messages are optional marketing communications. You can decline or withdraw marketing consent without affecting your application, selection, or participation.</p>
                </section>

                <section class="privacy-block">
                    <h2>Who may access it?</h2>
                    <p>Information may be accessed only by people or organizations with a legitimate role in operating the hiring process, including:</p>
                    <ul class="privacy-list">@foreach ($privacy['authorized_access'] as $item)<li>{{ $item }}</li>@endforeach</ul>
                    <p>Personal information is not sold and is not freely shared with unrelated third parties.</p>
                </section>

                <section class="privacy-block">
                    <h2>Security and retention</h2>
                    <p>Reasonable organizational, physical, and technical safeguards are used to protect personal information. No method of storage or transmission can be promised to be completely secure.</p>
                    <p>Personal information will be retained only for as long as reasonably necessary for the declared application, recruitment, administrative, legal, or operational purposes. The final retention schedule requires production confirmation.</p>
                </section>

                <section class="privacy-block">
                    <h2>Your privacy rights</h2>
                    <p>Subject to applicable conditions and limits under the Data Privacy Act, you may have the right to:</p>
                    <ul class="privacy-list">@foreach ($privacy['rights'] as $item)<li>{{ $item }}</li>@endforeach</ul>
                </section>

                <section class="privacy-block privacy-contact">
                    <h2>Questions or requests</h2>
                    <p>For privacy questions or requests, use the contact below once it has been configured for production:</p>
                    <dl><div><dt>{{ $privacy['contact_label'] }}</dt><dd>{{ $privacy['contact_value'] }}</dd></div></dl>
                </section>

                <section class="privacy-review-note">
                    <h2>Production review required</h2>
                    <p>This demo is designed with privacy-by-design principles. Before production use, the team should confirm the legal/business identity of the Personal Information Controller, privacy contact details, retention schedule, actual service-provider recipients, final notice wording, and Remote Army PH data-sharing responsibilities.</p>
                </section>
            </article>

            <a class="text-link privacy-back-link" href="{{ route('apply') }}">Return to the application @include('partials.icon', ['name' => 'arrow'])</a>
        </div>
    </main>

    @include('partials.public-footer')
@endsection
