{!! $change->presentation['heading'] ?? 'Remote Army PH' !!}

{!! \App\Services\ApplicantEmailContent::text($change->message, $change->presentation['links'] ?? []) !!}

{!! $change->presentation['footer'] ?? '' !!}
