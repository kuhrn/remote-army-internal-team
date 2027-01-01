@extends('layouts.admin', ['title' => 'My Account · Remote Army PH'])

@section('content')
    @if ($user->must_change_password)
        <div class="password-gate">
            <div class="password-gate-shell">
                @include('admin.partials.password-change-form', ['mandatory' => true])
            </div>
        </div>
    @else
        <div class="admin-page-heading"><div><span class="eyebrow"><span class="eyebrow-dot"></span> Account</span><h1>My Account</h1><p>Manage your profile and account security.</p></div></div>
        @if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
        <div class="account-grid"><section class="form-card admin-form-card"><h2>Account access</h2><p class="account-summary"><span class="role-badge role-{{ $user->role?->value }}">{{ $user->role?->label() ?? 'Unknown' }}</span><span class="user-status status-{{ $user->status?->value }}">{{ $user->status?->label() ?? 'Unknown' }}</span></p><dl class="account-details"><div><dt>Email address</dt><dd>{{ $user->email }}</dd></div><div><dt>Last login</dt><dd>{{ $user->last_login_at?->format('M d, Y · g:i A') ?? 'This is the first recorded login' }}</dd></div></dl></section>
            <section class="form-card admin-form-card"><h2>Profile</h2><form method="POST" action="{{ route('admin.account.profile.update') }}">@csrf @method('PATCH')<div class="field"><label for="name">Full name</label><input id="name" name="name" type="text" value="{{ old('name', $user->name) }}" maxlength="120" required></div><div class="form-submit"><div><button class="btn btn-primary" type="submit">Save name</button></div></div></form></section>
        </div>
        @include('admin.partials.password-change-form')
    @endif
@endsection
