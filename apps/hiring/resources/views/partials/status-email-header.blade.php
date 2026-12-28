@php
    $logoSource = ($emailMessage ?? null) instanceof \Illuminate\Mail\Message
        ? $emailMessage->embed(public_path('images/remote-army-mark.png'))
        : asset('images/remote-army-mark.png');
@endphp
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;border-collapse:collapse;margin:0 0 24px">
    <tr>
        <td valign="top" style="padding:0;vertical-align:top;text-align:left">
            <h3 @if (isset($headingId))id="{{ $headingId }}"@endif style="margin:0;font-family:Arial,sans-serif;font-size:20px;line-height:1.4;color:{{ $headingColor ?? '#4b5524' }};overflow-wrap:anywhere">{{ $heading ?? 'Remote Army PH' }}</h3>
        </td>
        <td width="88" align="right" valign="top" style="width:88px;padding:0;text-align:right;vertical-align:top">
            <img src="{{ $logoSource }}" alt="Remote Army PH" width="72" height="72" style="display:block;width:72px;height:72px;margin-left:auto;border:0">
        </td>
    </tr>
</table>
