@php
    $tone = $metric['tone'] ?? 'neutral';
    $prominent = ($metric['prominent'] ?? false) || (($metric['label'] ?? null) === 'Total Applications');
@endphp

<a href="{{ $metric['url'] }}" class="kpi-card kpi-card--{{ $tone }}{{ $prominent ? ' kpi-card--prominent' : '' }}">
    <div class="kpi-card-header">
        <p class="kpi-card-label">{{ $metric['label'] }}</p>
        <span class="kpi-card-indicator" aria-hidden="true"></span>
    </div>
    <p class="kpi-card-value">{{ $metric['value'] }}</p>
    <p class="kpi-card-hint">{{ $metric['hint'] }}</p>
</a>
