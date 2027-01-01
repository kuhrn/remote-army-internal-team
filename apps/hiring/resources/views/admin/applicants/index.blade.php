@php
    $options = $formOptions ?? config('application.options');
    $optionLabel = function (string $group, $value) use ($options): string {
        return filled($value) ? ($options[$group][$value] ?? (string) $value) : 'Not provided';
    };
@endphp

@extends('layouts.admin', ['title' => 'Applications · Remote Army PH'])

@section('content')
    <div class="admin-page-heading">
        <div>
            <h1>Applications</h1>
            <p>Review applicants, availability, expected rates, and hiring progress.</p>
        </div>
        @if (auth()->user()->canExportApplicants())
            <a id="application-export-trigger" class="admin-heading-action" href="{{ route('admin.applicants.export.confirm', compact('search', 'status', 'position', 'hours', 'sort')) }}" aria-haspopup="dialog" aria-controls="application-export-dialog">Export CSV <span aria-hidden="true">↗</span></a>
        @endif
    </div>

    <form class="filters-bar hiring-filters" method="GET" action="{{ route('admin.applicants.index') }}">
        <div class="search-field">
            @include('partials.icon', ['name' => 'search'])
            <input name="search" type="search" value="{{ $search }}" placeholder="Search name, email, WhatsApp, skills, tools, or reference" aria-label="Search applications">
        </div>
        <select name="status" aria-label="Filter by status">
            <option value="">All statuses</option>
            @foreach ($statusOptions as $option)
                <option value="{{ $option }}" @selected($status === $option)>{{ $statusLabels[$option] ?? $option }}</option>
            @endforeach
        </select>
        <select name="position" aria-label="Filter by position"><option value="">All positions</option>@foreach ($options['positions'] as $key => $label)<option value="{{ $key }}" @selected($position === $key)>{{ $label }}</option>@endforeach<option value="unassigned" @selected($position === 'unassigned')>Not specified / previous roles</option></select>
        <select name="hours" aria-label="Filter by weekly hours"><option value="">Any weekly hours</option>@foreach ($options['weekly_availability'] as $key => $label)<option value="{{ $key }}" @selected($hours === $key)>{{ $label }}</option>@endforeach</select>
        <select name="sort" aria-label="Sort applications"><option value="newest" @selected($sort === 'newest')>Newest first</option><option value="oldest" @selected($sort === 'oldest')>Oldest first</option></select>
        <button class="filter-button" type="submit">Apply filters</button><a class="filter-reset" href="{{ route('admin.applicants.index') }}">Reset</a>
    </form>

    <p class="result-count">Showing {{ $applicants->total() }} {{ $applicants->total() === 1 ? 'application' : 'applications' }}{{ $search || $status !== '' || $position !== '' || $hours !== '' ? ' matching your filters' : '' }}.</p>

    <div class="table-card applications-table-card">
        <div class="table-wrap">
            <table class="data-table applicant-table applications-table">
                <thead>
                    <tr>
                        <th scope="col">Applicant</th>
                        <th scope="col">Email / Contact</th>
                        <th scope="col">Weekly hours</th>
                        <th scope="col">Expected rate</th>
                        <th scope="col">Status</th>
                        <th scope="col">Applied Date</th>
                        <th scope="col">Action</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse ($applicants as $applicant)
                        <tr>
                            <td data-label="Applicant">
                                <div class="application-name-cell">
                                    <a class="candidate-name" href="{{ route('admin.applicants.show', $applicant->reference_number) }}"><strong>{{ $applicant->full_name }}</strong></a><span class="table-secondary">{{ $optionLabel('positions', $applicant->desired_position) }}</span>
                                </div>
                            </td>
                            <td data-label="Email / Contact">
                                <span class="table-primary application-email">{{ $applicant->email }}</span>
                                <span class="table-secondary application-phone">{{ $applicant->mobile_number }}</span>
                            </td>
                            <td data-label="Weekly hours">
                                <span class="table-primary">{{ $optionLabel('weekly_availability', $applicant->weekly_availability) }}</span>
                            </td>
                            <td data-label="Expected rate"><span class="application-readiness">{{ $applicant->expected_hourly_rate ?: 'Not provided' }}</span></td>
                            <td data-label="Status">@include('admin.partials.status-badge', ['status' => $applicant->status, 'badgeClass' => 'applications-status-pill'])</td>
                            <td data-label="Applied Date"><span class="application-date">{{ $applicant->created_at?->format('M d, Y') }}</span></td>
                            <td data-label="Action">
                                <div class="table-actions">
                                    <a class="table-link" href="{{ route('admin.applicants.show', $applicant->reference_number) }}">View</a>
                                    @can('update', $applicant)
                                        <a class="table-link" href="{{ route('admin.applicants.edit', $applicant->reference_number) }}">Edit</a>
                                    @endcan
                                    @can('delete', $applicant)
                                        <a class="table-link table-link-danger" href="{{ route('admin.applicants.confirm-destroy', $applicant->reference_number) }}">Delete</a>
                                    @endcan
                                </div>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="7"><div class="empty-state"><p>{{ $search || $status || $position || $hours ? 'No applications match those filters. Reset the filters to see all applicants.' : 'No applications yet. New submissions will appear here.' }}</p></div></td>
                        </tr>
                    @endforelse
                </tbody>
            </table>
        </div>
    </div>

    <div class="mt-6">{{ $applicants->links() }}</div>

    @if (auth()->user()->canExportApplicants())
        <dialog id="application-export-dialog" class="application-export-dialog" aria-labelledby="application-export-heading" aria-describedby="application-export-description">
            <h2 id="application-export-heading">Export applications?</h2>
            @include('admin.applicants.partials.export-confirmation', ['exportCount' => $applicants->total(), 'inDialog' => true])
        </dialog>
    @endif
@endsection

@push('scripts')
<script>
(() => {
    const trigger = document.getElementById('application-export-trigger');
    const dialog = document.getElementById('application-export-dialog');
    if (!trigger || !dialog || typeof dialog.showModal !== 'function') return;

    trigger.addEventListener('click', (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        dialog.showModal();
        document.body.classList.add('export-dialog-open');
    });
    dialog.querySelector('[data-export-cancel]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
        const bounds = dialog.getBoundingClientRect();
        if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.close();
    });
    dialog.addEventListener('close', () => {
        document.body.classList.remove('export-dialog-open');
        trigger.focus();
    });
    dialog.querySelector('form').addEventListener('submit', () => dialog.close());
})();
</script>
@endpush
