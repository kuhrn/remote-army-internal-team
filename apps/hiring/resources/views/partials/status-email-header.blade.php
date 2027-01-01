@php
    $logoSource = ($emailMessage ?? null) instanceof \Illuminate\Mail\Message
        ? $emailMessage->embed(public_path('images/remote-army-mark.png'))
        : asset('images/remote-army-mark.png');
@endphp
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;border-bottom:1px solid #dcddd3">
    <tr>
        <td width="56" style="width:56px;padding:20px 0 20px 32px"><img src="{{ $logoSource }}" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border:0"></td>
        <td style="padding:20px 32px 20px 14px;font-family:Montserrat,'Segoe UI',Helvetica,Arial,sans-serif;line-height:1.35;text-align:left">
            <div style="font-size:17px;font-weight:700;color:#272a10">Remote Army PH</div>
            <div style="font-size:13px;color:#55584a">Hiring Team</div>
        </td>
    </tr>
</table>
<div style="padding:28px 32px 0">
    <h1 @if (isset($headingId))id="{{ $headingId }}"@endif style="margin:0;font-family:Montserrat,'Segoe UI',Helvetica,Arial,sans-serif;font-size:24px;font-weight:700;line-height:1.3;letter-spacing:-0.01em;color:#272a10;overflow-wrap:anywhere">{{ $heading ?? 'Remote Army PH' }}</h1>
    @if (filled($reference ?? null))<div style="margin-top:6px;font-size:13px;color:#55584a">Application {{ $reference }}</div>@endif
</div>
