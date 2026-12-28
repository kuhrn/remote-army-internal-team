<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test email</title></head><body style="margin:0;background:#f4f6f0;padding:24px"><div style="max-width:600px;margin:auto">
<p style="font-family:Arial,sans-serif;font-size:12px;color:#4b5524;margin:0 0 16px">Test email · {{ $preview['presentation']['label'] }} · Sample applicant details</p>
@include('partials.status-email', ['presentation' => $preview['presentation'], 'body' => $preview['message'], 'emailMessage' => $message])
</div></body></html>
