@php
    $row = fn (string $label, string $value) => new \Illuminate\Support\HtmlString('<tr><td style="padding:10px 16px;border-bottom:1px solid #dcddd3;color:#55584a;font-size:13px;width:40%">'.e($label).'</td><td style="padding:10px 16px;border-bottom:1px solid #dcddd3;font-weight:600">'.e($value).'</td></tr>');
    $position = $applicant->desired_position ? config('application.options.positions.'.$applicant->desired_position, null) : null;
@endphp
<x-email-page title="Application received" :preheader="'We received your application successfully. Reference number: '.$applicant->reference_number">
<x-email-card heading="Application received" :mail="$message">
    <p style="margin:0 0 16px">Hello {{ $applicant->full_name }},</p>
    <p style="margin:0 0 20px">Thank you for applying to Remote Army PH. We received your application successfully.</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f7f2" style="background:#f7f7f2;border:1px solid #dcddd3;border-bottom:0;margin:0 0 20px">
        {{ $row('Reference number', $applicant->reference_number) }}
        @if (is_string($position)){{ $row('Position', $position) }}@endif
        {{ $row('Date received', $applicant->created_at->format('F j, Y')) }}
    </table>
    <p style="margin:0 0 16px">Our team will review applications and contact you if there are next steps. Submission of an application does not guarantee a job offer.</p>
    <p style="margin:0 0 24px">You can learn more about our hiring process on our careers page.</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td bgcolor="#4b531e" style="background:#4b531e;border-radius:25px"><a href="{{ config('app.url') }}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 26px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none">View our careers page</a></td></tr></table>
    <p style="margin:0">Thanks,<br>Remote Army PH</p>
</x-email-card>
</x-email-page>
