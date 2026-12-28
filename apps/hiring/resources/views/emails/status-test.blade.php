<x-email-page title="Test email" :preheader="\App\Services\ApplicantEmailContent::preheader($preview['message'])">
<p style="font-family:Montserrat,'Segoe UI',Helvetica,Arial,sans-serif;font-size:12px;color:#55584a;margin:0 0 12px">Test email · {{ $preview['presentation']['label'] }} · Sample applicant details</p>
@include('partials.status-email', ['presentation' => $preview['presentation'], 'body' => $preview['message'], 'emailMessage' => $message])
</x-email-page>
