<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ $change->subject }}</title></head><body style="margin:0;background:#f4f6f0;padding:24px"><div style="max-width:600px;margin:auto">
@include('partials.status-email', ['presentation' => $change->presentation ?? ['tone' => 'olive', 'heading' => 'Remote Army PH', 'footer' => ''], 'body' => $change->message, 'emailMessage' => $message])
</div></body></html>
