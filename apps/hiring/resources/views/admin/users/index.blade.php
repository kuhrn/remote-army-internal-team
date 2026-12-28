@php
    $roleLabels = $roleLabels ?? [];
    $statusLabels = $statusLabels ?? [];
@endphp

@extends('layouts.admin', ['title' => 'User Management · Remote Army PH'])

@section('content')
    <div class="admin-page-heading"><div><span class="eyebrow"><span class="eyebrow-dot"></span> Administration</span><h1>User Management</h1><p>Manage access to the Remote Army PH hiring workspace.</p></div><a class="admin-heading-action" href="{{ route('admin.users.create') }}">+ Add User</a></div>
    <form class="filters-bar" method="GET" action="{{ route('admin.users.index') }}"><div class="search-field">@include('partials.icon', ['name' => 'search'])<input name="search" type="search" value="{{ $search }}" placeholder="Search by name or email" aria-label="Search users"></div><select name="role" aria-label="Filter by role"><option value="">All roles</option>@foreach ($roleOptions as $option)<option value="{{ $option }}" @selected($role === $option)>{{ $roleLabels[$option] ?? $option }}</option>@endforeach</select><select name="status" aria-label="Filter by status"><option value="">All statuses</option>@foreach ($statusOptions as $option)<option value="{{ $option }}" @selected($status === $option)>{{ $statusLabels[$option] ?? $option }}</option>@endforeach</select><button class="filter-button" type="submit">Filter</button></form>
    <p class="result-count">Showing {{ $users->total() }} {{ $users->total() === 1 ? 'user' : 'users' }}{{ $search || $role || $status ? ' matching your filters' : '' }}.</p>
    <div class="table-card"><div class="table-wrap"><table class="data-table user-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last login</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        @forelse ($users as $user)
            @php $editable = $canEditUser($user); $deletable = $canDeleteUser($user); @endphp
            <tr><td><div class="applicant-cell"><span class="avatar avatar-applicant">{{ collect(explode(' ', $user->name))->map(fn ($part) => substr($part, 0, 1))->take(2)->join('') }}</span><span><strong>{{ $user->name }}</strong>@if ($user->id === auth()->id())<small>Current account</small>@endif</span></div></td><td><span class="table-primary table-email">{{ $user->email }}</span></td><td><span class="role-badge role-{{ $user->role?->value ?? 'unknown' }}">{{ $roleLabels[$user->role?->value ?? ''] ?? 'Unknown' }}</span>@if ($user->isDeveloper() && auth()->user()->isSuperAdmin())<span class="table-secondary">Protected Account</span>@endif</td><td><span class="user-status status-{{ $user->status?->value ?? 'unknown' }}">{{ $statusLabels[$user->status?->value ?? ''] ?? 'Unknown' }}</span></td><td>{{ $user->last_login_at?->format('M d, Y · g:i A') ?? 'Never' }}</td><td>{{ $user->created_at?->format('M d, Y') }}</td><td><div class="table-actions">@if ($editable)<a class="table-link" href="{{ route('admin.users.edit', $user) }}">Edit</a>@endif @if ($deletable)<a class="table-link table-link-danger" href="{{ route('admin.users.confirm-destroy', $user) }}">Delete</a>@elseif ($user->id === auth()->id())<span class="table-secondary">Current account</span>@elseif (! $editable || ($user->isDeveloper() && $user->isActive()))<span class="table-secondary">Protected</span>@endif</div></td></tr>
        @empty
            <tr><td colspan="7"><div class="empty-state"><p>No users match those filters.</p></div></td></tr>
        @endforelse
    </tbody></table></div></div>
    <div class="mt-6">{{ $users->links() }}</div>
@endsection
