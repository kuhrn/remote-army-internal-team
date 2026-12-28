@extends('layouts.app', ['title' => 'Admin login · Remote Army PH'])

@section('body')
    <main class="auth-body">
        <div class="auth-layout">
            <section class="auth-aside"><div class="auth-brand-wrap">@include('partials.co-brand', ['class' => 'auth-brand'])</div><div class="auth-aside-copy"><span class="eyebrow"><span class="eyebrow-dot"></span> Internal workspace</span><h1>Find the people for your next chapter.</h1><p>A focused view of the hiring journey — from first hello to final decision.</p></div><p class="auth-aside-footer">Protected administration workspace<br>Use your assigned administrator account to continue.</p></section>
            <section class="auth-card"><span class="demo-badge">ADMIN LOGIN</span><h2>Remote Army PH Hiring</h2><p>Remote Army PH hiring team</p>
                @if (session('success'))<div class="flash-message flash-success" role="status">@include('partials.icon', ['name' => 'check']) <span>{{ session('success') }}</span></div>@endif
                @if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
                <form class="auth-form" method="POST" action="{{ route('admin.authenticate') }}">@csrf<div class="field"><label for="email">Email address</label><input id="email" name="email" type="email" value="{{ old('email') }}" autocomplete="username" required></div><div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div><button class="btn btn-primary" type="submit">Sign in @include('partials.icon', ['name' => 'arrow'])</button></form>
                <a class="auth-back" href="{{ route('home') }}">@include('partials.icon', ['name' => 'arrow']) Back to public site</a>
            </section>
        </div>
    </main>
@endsection
