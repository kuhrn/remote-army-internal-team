@extends('layouts.admin', ['title' => 'Email Settings · Remote Army PH'])
@section('content')
<div class="admin-page-heading"><div><span class="eyebrow">Admin Settings</span><h1>Email Settings</h1><p>Configure the sending account for applicant notifications and test delivery.</p></div></div>
@if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
<section class="form-card admin-form-card"><form method="POST" action="{{ route('admin.email-settings.update') }}" autocomplete="off">@csrf @method('PUT')
<div class="form-grid">
<div class="field"><label for="host">SMTP host</label><input id="host" name="host" value="{{ old('host', $settings?->host) }}" placeholder="smtp.your-provider.com" maxlength="253" required></div>
<div class="field"><label for="port">Port</label><input id="port" name="port" type="number" min="1" max="65535" value="{{ old('port', $settings?->port ?? 587) }}" required></div>
<div class="field"><label for="encryption">Encryption</label><select id="encryption" name="encryption">@foreach (['tls' => 'STARTTLS (usually port 587)', 'ssl' => 'TLS / SSL (usually port 465)', 'none' => 'None (local mail server only)'] as $key => $label)<option value="{{ $key }}" @selected(old('encryption', $settings?->encryption ?? 'tls') === $key)>{{ $label }}</option>@endforeach</select></div>
<div class="field"><label for="username">SMTP username</label><input id="username" name="username" value="{{ old('username', $settings?->username) }}" maxlength="255" autocomplete="off"></div>
<div class="field"><label for="password">SMTP password / app password</label><input id="password" name="password" type="password" autocomplete="new-password" maxlength="4096"><p class="field-helper">{{ $settings?->getRawOriginal('password') ? 'A password is saved. Leave blank to keep it.' : 'Enter the password provided by your email service.' }} Stored encrypted; never shown in this form.</p></div>
<div class="field"><label for="from_address">Sender email</label><input id="from_address" name="from_address" type="email" value="{{ old('from_address', $settings?->from_address) }}" maxlength="160" required><p class="field-helper">Use an address approved by your email provider.</p></div>
<div class="field"><label for="from_name">Sender name</label><input id="from_name" name="from_name" value="{{ old('from_name', $settings?->from_name ?? 'Remote Army PH Hiring Team') }}" maxlength="120" required></div>
<div class="field"><label for="reply_to">Reply-to email (optional)</label><input id="reply_to" name="reply_to" type="email" value="{{ old('reply_to', $settings?->reply_to) }}" maxlength="160"></div>
</div>
<label class="consent-option account-checkbox"><input type="hidden" name="enabled" value="0"><input type="checkbox" name="enabled" value="1" @checked(old('enabled', $settings?->enabled ?? false))><span><strong>Enable outgoing email</strong><small>Confirmed status updates will send applicant messages using this SMTP account.</small></span></label>
<div class="form-submit"><button class="btn btn-primary" type="submit">Save email settings</button></div>
</form></section>
<section class="detail-card email-test-card"><h2>Test saved settings</h2><p class="field-helper">Save your configuration first. This sends one test email using the saved settings.</p><form method="POST" action="{{ route('admin.email-settings.test') }}">@csrf<div class="field"><label for="recipient">Test recipient</label><input id="recipient" name="recipient" type="email" value="{{ old('recipient', auth()->user()->email) }}" maxlength="160" required></div><button class="btn btn-secondary" type="submit">Send test email</button></form></section>
@endsection
