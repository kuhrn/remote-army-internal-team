{{-- The branded email itself: logo, heading, message (the slot), an optional note, and the company footer. The dashboard shows the same look (src/components/hiring/email.css). --}}
@props(['heading' => 'Remote Army PH', 'color' => '#4b5524', 'reference' => null, 'note' => null, 'mail' => null])
<div class="status-email-design" style="font-family:Montserrat,'Segoe UI',Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#272a10;padding:0;background:#ffffff;border:1px solid #dcddd3;border-top:4px solid {{ $color }};overflow-wrap:anywhere;white-space:normal">
    @include('partials.status-email-header', ['heading' => $heading, 'reference' => $reference, 'emailMessage' => $mail])
    <div style="padding:20px 32px 32px">
        {{ $slot }}
        @if (filled($note))<div class="status-email-footer" style="border-top:1px solid #dcddd3;margin-top:24px;padding-top:16px;color:#55584a;font-size:13px">{!! nl2br(e($note)) !!}</div>@endif
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1c1f0e" style="background:#1c1f0e"><tr><td style="padding:24px 32px;font-family:Montserrat,'Segoe UI',Helvetica,Arial,sans-serif;font-size:13px;line-height:1.6;color:#d3d5c6">
        <div style="font-size:14px;font-weight:700;color:#ffffff">Remote Army PH</div>
        <div>Questions? Just reply to this email.</div>
        <div style="margin-top:12px"><a href="https://remotearmyph.com/" target="_blank" rel="noopener noreferrer" style="color:#ffffff;text-decoration:underline">Website</a> &nbsp;&middot;&nbsp; <a href="https://remotearmyph.com/va-academy/" target="_blank" rel="noopener noreferrer" style="color:#ffffff;text-decoration:underline">VA Academy</a> &nbsp;&middot;&nbsp; <a href="https://www.linkedin.com/company/remote-army-ph/" target="_blank" rel="noopener noreferrer" style="color:#ffffff;text-decoration:underline">LinkedIn</a></div>
    </td></tr></table>
</div>
