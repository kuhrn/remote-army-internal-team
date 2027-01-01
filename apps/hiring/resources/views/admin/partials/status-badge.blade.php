@php
    $badge = $presentation ?? app(\App\Services\ApplicantStatusCatalog::class)->presentation($status);
    $badgeTone = array_key_exists($badge['tone'] ?? '', \App\Services\ApplicantStatusCatalog::TONES) ? $badge['tone'] : 'gray';
@endphp
<span class="status-pill status-tone-{{ $badgeTone }} {{ $badgeClass ?? '' }}">{{ $badge['label'] }}</span>
