@extends('layouts.admin', ['title' => 'Dashboard · Remote Army PH'])

@section('content')

    <header class="admin-page-heading dashboard-page-heading">
        <div class="dashboard-heading-copy">
            
            <h1>Hiring dashboard</h1>
            <p>Review applicants, track decisions, and find the right people for each role.</p>
        </div>
        <a class="btn btn-secondary dashboard-heading-action" href="{{ route('admin.applicants.index') }}">
            View all applications
            @include('partials.icon', ['name' => 'arrow'])
        </a>
    </header>

    <section class="review-queue" aria-labelledby="review-queue-title">
        <div><h2 id="review-queue-title">{{ $newCount ? $newCount.' '.($newCount === 1 ? 'application is' : 'applications are').' in '.$queueStatusLabel : 'No applications awaiting review' }}</h2>
        @if ($nextApplicant)<p>Next: <strong>{{ $nextApplicant->full_name }}</strong> · {{ config('application.options.positions')[$nextApplicant->desired_position ?? ''] ?? 'Position not specified' }} · Applied {{ $nextApplicant->created_at->format('M d, Y') }}</p>@else<p>Applications in {{ $queueStatusLabel }} appear here, with the oldest first.</p>@endif</div>
        @if ($nextApplicant)<a class="btn btn-primary" href="{{ route('admin.applicants.show', $nextApplicant->reference_number) }}">Review next applicant @include('partials.icon', ['name' => 'arrow'])</a>@else<a class="btn btn-secondary" href="{{ route('apply') }}">View application form</a>@endif
    </section>

    <section class="kpi-grid" aria-labelledby="dashboard-metrics-heading">
        <h2 id="dashboard-metrics-heading" class="sr-only">Applicant metrics</h2>
        @foreach ($metrics as $metric)
            @if ($loop->index < 5)
                @include('admin.partials.kpi-card', ['metric' => $metric])
            @endif
        @endforeach
    </section>

    @if (count($metrics) > 5)
    <section class="compact-statistics" aria-labelledby="compact-statistics-heading">
        <div class="dashboard-section-header compact-statistics-header">
            <div>
                <span class="dashboard-section-kicker">Additional status totals</span>
                <h2 id="compact-statistics-heading">More application stages</h2>
            </div>
            <span class="dashboard-section-meta">All applications remain available for review</span>
        </div>
        <div class="compact-statistics-list">
            @foreach ($metrics as $metric)
                @if ($loop->index >= 5)
                    @include('admin.partials.compact-stat', ['metric' => $metric])
                @endif
            @endforeach
        </div>
    </section>

    @endif

    <section class="dashboard-section dashboard-recent-section" aria-labelledby="recent-applications-heading">
        <div class="dashboard-section-header">
            <div>
                <span class="dashboard-section-kicker">Pipeline activity</span>
                <h2 id="recent-applications-heading">Recent applications</h2>
            </div>
            <span class="dashboard-section-meta">Latest activity</span>
        </div>
        <div class="table-card dashboard-table-card">
            <div class="table-wrap">
                <table class="data-table dashboard-table">
                    <thead>
                        <tr>
                            <th scope="col">Applicant</th>
                            <th scope="col">Position</th>
                            <th scope="col">Weekly hours</th><th scope="col">Expected rate</th>
                            <th scope="col">Date applied</th>
                            <th scope="col">Status</th>
                            <th scope="col">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse ($recentApplicants as $applicant)
                            <tr>
                                <td>
                                    <div class="applicant-cell">
                                        <span class="avatar avatar-applicant">{{ collect(explode(' ', $applicant->full_name))->map(fn ($part) => substr($part, 0, 1))->take(2)->join('') }}</span>
                                        <span>
                                            <strong>{{ $applicant->full_name }}</strong>
                                            <small>{{ $applicant->email }}</small>
                                        </span>
                                    </div>
                                </td>
                                <td>{{ config('application.options.positions')[$applicant->desired_position ?? ''] ?? 'Not provided' }}</td>
                                <td>{{ config('application.options.weekly_availability')[$applicant->weekly_availability ?? ''] ?? 'Not provided' }}</td><td>{{ $applicant->expected_hourly_rate ?: 'Not provided' }}</td>
                                <td>{{ $applicant->created_at?->format('M d, Y') }}</td>
                                <td>@include('admin.partials.status-badge', ['status' => $applicant->status, 'badgeClass' => 'dashboard-status-pill'])</td>
                                <td>
                                    <a class="dashboard-view-link" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">
                                        View
                                        @include('partials.icon', ['name' => 'arrow'])
                                    </a>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="7">
                                    <div class="empty-state"><p>No applications yet.</p></div>
                                </td>
                            </tr>
                        @endforelse
                    </tbody>
                </table>
            </div>
        </div>
    </section>

    <section class="dashboard-section hiring-overview" aria-label="Hiring overview">
        <div class="hiring-role-panel">
            <div class="dashboard-section-header"><h2>Applications by position</h2><span class="dashboard-section-meta">Total / {{ $queueStatusLabel }}</span></div>
            <div class="hiring-role-list">
                @forelse ($positionCounts as $row)
                    <a href="{{ route('admin.applicants.index', ['position' => $row['key']]) }}"><span>{{ $row['label'] }}</span><span><strong>{{ $row['total'] }}</strong><small>{{ $row['new'] }} in {{ $queueStatusLabel }}</small></span></a>
                @empty
                    <p class="management-empty">Positions will appear here when applications arrive.</p>
                @endforelse
            </div>
        </div>
        <div class="hiring-hours-panel">
            <h2>Weekly availability</h2><p>Filter applicants by their available working hours.</p>
            @foreach (config('application.options.weekly_availability') as $key => $label)
                <a class="hiring-hours-row" href="{{ route('admin.applicants.index', ['hours' => $key]) }}"><span>{{ $label }}</span><strong>{{ $hoursTotals->get($key, 0) }}</strong></a>
            @endforeach
        </div>
    </section>
@endsection
