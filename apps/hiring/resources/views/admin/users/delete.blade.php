@extends('layouts.admin', ['title' => 'Permanently Delete User · Remote Army PH'])

@section('content')
    <a class="back-link" href="{{ route('admin.users.index') }}">@include('partials.icon', ['name' => 'arrow']) Back to users</a>
    <div class="admin-page-heading"><div><span class="eyebrow"><span class="eyebrow-dot"></span> Administration</span><h1>Permanently Delete User?</h1><p>Review this destructive action before confirming.</p></div></div>
    <section class="form-card admin-form-card delete-card">
        <p>You are about to permanently delete:</p>
        <dl class="delete-details"><div><dt>Name</dt><dd>{{ $user->name }}</dd></div><div><dt>Email</dt><dd>{{ $user->email }}</dd></div><div><dt>Role</dt><dd>{{ $user->role?->label() ?? 'Unknown' }}</dd></div></dl>
        <p class="delete-warning">This account will be removed from the system and will no longer be able to log in. The same email address may be used to create a new account in the future. Historical operational records may retain the user's name for audit and reference purposes. This action cannot be undone.</p>
        <div class="delete-actions"><a class="btn btn-secondary" href="{{ route('admin.users.index') }}">Cancel</a><form method="POST" action="{{ route('admin.users.destroy', $user) }}">@csrf @method('DELETE')<button class="btn btn-danger" type="submit">Delete Permanently</button></form></div>
    </section>
@endsection
