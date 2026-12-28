@php($mandatory = $mandatory ?? false)

<section class="form-card admin-form-card account-password-card {{ $mandatory ? 'mandatory-password-card' : '' }}">
    @if ($mandatory)
        <span class="eyebrow"><span class="eyebrow-dot"></span> Temporary password</span>
        <h2>Change Your Temporary Password</h2>
        <p class="password-gate-message">For security, create your own password before accessing the Remote Army PH dashboard. Your temporary password was only provided for first-time access.</p>
        <p class="password-gate-callout"><strong>TEMPORARY PASSWORD</strong><span>You’re currently signed in with a temporary password. Create a new password to continue.</span></p>
        <p class="password-gate-next">After you successfully change your password, you’ll be taken to your Dashboard.</p>
        @if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
    @else
        <h2>Change password</h2>
        <p class="form-helper">Use a unique password with at least 12 characters, including uppercase, lowercase, a number, and a symbol.</p>
    @endif
    <form method="POST" action="{{ route('admin.account.password.update') }}" data-password-change-form>
        @csrf @method('PUT')
        <div class="form-grid">
            <div class="field"><label for="current_password">Current password</label><div class="password-input"><input id="current_password" name="current_password" type="password" autocomplete="current-password" required><button class="password-toggle" type="button" data-password-toggle="current_password" data-password-name="current password" aria-controls="current_password" aria-label="Show current password" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg><span class="sr-only">Show current password</span></button></div>@error('current_password')<p class="field-error">{{ $message }}</p>@enderror</div>
            <div class="field"><label for="password">New permanent password</label><div class="password-input"><input id="password" name="password" type="password" autocomplete="new-password" required><button class="password-toggle" type="button" data-password-toggle="password" data-password-name="new password" aria-controls="password" aria-label="Show new password" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg><span class="sr-only">Show new password</span></button></div><p class="field-helper">Your new password must be at least 12 characters with uppercase, lowercase, a number, and a symbol.</p>@error('password')<p class="field-error">{{ $message }}</p>@enderror</div>
            <div class="field"><label for="password_confirmation">Confirm new password</label><div class="password-input"><input id="password_confirmation" name="password_confirmation" type="password" autocomplete="new-password" required><button class="password-toggle" type="button" data-password-toggle="password_confirmation" data-password-name="password confirmation" aria-controls="password_confirmation" aria-label="Show password confirmation" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg><span class="sr-only">Show password confirmation</span></button></div>@error('password_confirmation')<p class="field-error">{{ $message }}</p>@enderror</div>
        </div>
        <div class="form-submit"><div><button class="btn btn-primary" type="submit">{{ $mandatory ? 'Create permanent password' : 'Update password' }} @include('partials.icon', ['name' => 'arrow'])</button></div></div>
    </form>
</section>
