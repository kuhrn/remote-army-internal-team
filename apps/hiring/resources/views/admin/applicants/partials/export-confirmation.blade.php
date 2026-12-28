<p id="application-export-description">Download a CSV of {{ number_format($exportCount) }} {{ $exportCount === 1 ? 'application' : 'applications' }}{{ $search || $status !== '' || $position !== '' || $hours !== '' ? ' matching your current filters' : '' }}?</p>
<p class="export-scope-note">Includes all matching applications across every page and their application details.</p>
@if ($search || $status !== '' || $position !== '' || $hours !== '')
    <dl class="export-filter-summary">
        @if ($search)<div><dt>Search</dt><dd>{{ $search }}</dd></div>@endif
        @if ($status !== '')<div><dt>Status</dt><dd>{{ $statusLabels[$status] ?? $status }}</dd></div>@endif
        @if ($position !== '')<div><dt>Position</dt><dd>{{ $position === 'unassigned' ? 'Not specified / previous roles' : config('application.options.positions')[$position] ?? $position }}</dd></div>@endif
        @if ($hours !== '')<div><dt>Weekly hours</dt><dd>{{ config('application.options.weekly_availability')[$hours] ?? $hours }}</dd></div>@endif
    </dl>
@endif
@if ($errors->getBag('export')->any())
    <div class="alert-errors" role="alert">@foreach ($errors->getBag('export')->all() as $error)<p>{{ $error }}</p>@endforeach</div>
@endif
<form method="POST" action="{{ route('admin.applicants.export', compact('search', 'status', 'position', 'hours', 'sort')) }}">
    @csrf
    <input type="hidden" name="confirm_export" value="1">
    <div class="export-confirm-actions">
        @if ($inDialog ?? false)
            <button class="btn btn-secondary" type="button" data-export-cancel autofocus>Cancel</button>
        @else
            <a class="btn btn-secondary" href="{{ route('admin.applicants.index', compact('search', 'status', 'position', 'hours', 'sort')) }}">Cancel</a>
        @endif
        <button class="btn btn-primary" type="submit">Confirm &amp; download CSV</button>
    </div>
</form>
