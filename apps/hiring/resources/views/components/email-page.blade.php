{{-- The page around every applicant email. Tables and inline styles only: Outlook and Gmail drop the rest. --}}
@props(['title', 'preheader' => ''])
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>{{ $title }}</title></head>
<body style="margin:0;padding:0;background:#f1f1ec">
@if (filled($preheader))<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">{{ \Illuminate\Support\Str::limit(\Illuminate\Support\Str::squish($preheader), 140) }}</div>@endif
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f1ec" style="background:#f1f1ec"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px"><tr><td align="left">
{{ $slot }}
</td></tr></table>
</td></tr></table>
</body></html>
