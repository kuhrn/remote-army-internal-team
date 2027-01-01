Test email — sample applicant details

{!! $preview['presentation']['heading'] !!}

{!! \App\Services\ApplicantEmailContent::text($preview['message'], $preview['presentation']['links'] ?? []) !!}

{!! $preview['presentation']['footer'] ?? '' !!}
