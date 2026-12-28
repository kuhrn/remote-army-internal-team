@php($tone = $metric['tone'] ?? 'neutral')

<a href="{{ $metric['url'] }}" class="compact-stat-row compact-stat-row--{{ $tone }}">
    <div class="compact-stat-name">
        <span class="compact-stat-indicator" aria-hidden="true"></span>
        <span>{{ $metric['label'] }}</span>
    </div>
    <div class="compact-stat-value">
        <strong>{{ $metric['value'] }}</strong>
        <span>{{ $metric['hint'] }}</span>
    </div>
</a>
