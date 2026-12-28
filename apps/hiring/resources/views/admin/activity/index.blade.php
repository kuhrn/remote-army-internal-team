@extends('layouts.admin', ['title' => 'Activity Logs · Remote Army PH'])

@section('content')
    <div class="admin-page-heading"><div><span class="eyebrow"><span class="eyebrow-dot"></span> Administration</span><h1>Activity Logs</h1><p>Review security and operational changes without exposing sensitive form data.</p></div></div>
    <form class="filters-bar" method="GET" action="{{ route('admin.activity.index') }}"><select name="user_id" aria-label="Filter by user"><option value="">All users</option>@foreach ($users as $userOption)<option value="{{ $userOption->id }}" @selected($userId === (string) $userOption->id)>{{ $userOption->name }}</option>@endforeach</select><select name="event" aria-label="Filter by event"><option value="">All events</option>@foreach ($events as $eventOption)<option value="{{ $eventOption }}" @selected($event === $eventOption)>{{ $eventLabels[$eventOption] }}</option>@endforeach</select><input class="date-filter" name="date" type="date" value="{{ $date }}" aria-label="Filter by date"><button class="filter-button" type="submit">Filter</button></form>
    <p class="result-count">Showing {{ $logs->total() }} {{ $logs->total() === 1 ? 'activity' : 'activities' }}.</p>
    <div class="table-card"><div class="table-wrap"><table class="data-table activity-table"><thead><tr><th>Date / time</th><th>User</th><th>Action</th><th>Target</th><th>Details</th></tr></thead><tbody>
        @forelse ($logs as $log)
            @php
                $actorName = $actorNameFor($log);
                $targetName = $targetNameFor($log);
                $metadata = $metadataFor($log);
            @endphp
            <tr><td>{{ $log->created_at?->format('M d, Y · g:i A') }}</td><td>{{ $actorName }}</td><td><span class="event-label">{{ $eventLabels[$log->event] ?? $log->event }}</span><small class="table-secondary">{{ $log->event }}</small></td><td>{{ $targetName }}</td><td><span class="table-primary activity-description">{{ $descriptionFor($log) }}</span>@if ($metadata)<span class="table-secondary">@foreach ($metadata as $key => $value){{ str_replace('_', ' ', $key) }}: {{ is_array($value) ? implode(', ', $value) : $value }}@if (! $loop->last); @endif @endforeach</span>@endif</td></tr>
        @empty
            <tr><td colspan="5"><div class="empty-state"><p>No activity has been recorded yet.</p></div></td></tr>
        @endforelse
    </tbody></table></div></div>
    <div class="mt-6">{{ $logs->links() }}</div>
@endsection
