@extends('layouts.app', ['title' => 'Admin login · Remote Army PH'])

@push('head')
    <link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@500;600;700&display=swap" rel="stylesheet">
@endpush

@section('body')
    <main class="login-body">
        <div class="login-bg" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
        <section class="login-card">
            <img class="login-logo" src="{{ asset('images/remote-army-mark.png') }}" alt="Remote Army" width="64" height="64">
            <h1>Remote Army PH Hiring</h1>
            <p class="login-muted">Use your assigned administrator account to continue.</p>
            @if (session('success'))<p class="login-note login-ok" role="status">{{ session('success') }}</p>@endif
            @if ($errors->any())<div class="login-note login-bad" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
            <form class="login-form" method="POST" action="{{ route('admin.authenticate') }}">
                @csrf
                <label for="email">Email address<input id="email" name="email" type="email" value="{{ old('email') }}" autocomplete="username" required></label>
                <label for="password">Password<input id="password" name="password" type="password" autocomplete="current-password" required></label>
                <button class="login-btn" type="submit">Sign in</button>
            </form>
            <a class="login-back" href="{{ route('home') }}">Back to public site</a>
        </section>
    </main>
@endsection
