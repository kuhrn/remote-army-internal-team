@extends('layouts.admin', ['title' => 'Status Settings · Remote Army PH'])
@section('content')
<header class="admin-page-heading">
    <div><h1>Status Settings</h1><p>Manage the stages, colors, and applicant messages used by your hiring team.</p></div>
    @can('manage-statuses')<a class="btn btn-primary" href="{{ route('admin.status-settings.create') }}">Add status</a>@endcan
</header>
<p class="status-settings-guidance">@can('manage-statuses')The starting status is assigned to new applications. Disable a stage to remove it from the status selector while keeping its applicant records.@else You can edit badge colors and email templates. Ask an administrator to add, rename, reorder, or disable a status.@endcan</p>
<div class="table-card"><div class="table-wrap"><table class="data-table status-settings-table">
    <thead><tr><th scope="col">Status</th><th scope="col">Order</th><th scope="col">Availability</th><th scope="col">Applicants</th><th scope="col">Email subject template</th><th scope="col">Action</th></tr></thead>
    <tbody>@foreach ($definitions as $definition)<tr>
        <td>@include('admin.partials.status-badge', ['status' => $definition->key]) @if ($definition->is_default)<span class="table-secondary">Starting status</span>@endif</td>
        <td>{{ $definition->sort_order }}</td><td>{{ $definition->enabled ? 'Enabled' : 'Disabled' }}</td>
        <td><a class="table-link" href="{{ route('admin.applicants.index', ['status' => $definition->key]) }}">{{ $counts->get($definition->key, 0) }}</a></td>
        <td class="status-template-subject">{{ $definition->subject_template }}</td>
        <td><a class="table-link" href="{{ route('admin.status-settings.edit', $definition) }}">Edit design &amp; message</a><span class="table-secondary"><a class="table-link" href="{{ route('admin.status-settings.edit', $definition) }}#status-test-heading">Test email</a></span></td>
    </tr>@endforeach</tbody>
</table></div></div>
<p class="field-helper status-settings-note">Applicant status notifications are sent after a reviewer confirms the status update. Use Test email to send a sample of any saved status message. Changes here apply to future previews; saved notification history keeps its original message.</p>
@endsection
