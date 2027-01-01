@extends('layouts.admin', ['title' => 'Edit status · Remote Army PH'])
@section('content')
<a class="back-link" href="{{ route('admin.status-settings.index') }}">← Back to Status Settings</a>
<header class="admin-page-heading"><div><h1>{{ $definition->exists ? 'Edit '.$definition->label : 'Add application status' }}</h1><p>Set the appearance and message reviewers will see before sending.</p></div></header>
@if ($errors->any())<div class="alert-errors" role="alert">@foreach ($errors->all() as $error)<p>{{ $error }}</p>@endforeach</div>@endif
<div class="status-editor-layout">
<form id="status-template-form" class="form-card status-template-form" method="POST" action="{{ $definition->exists ? route('admin.status-settings.update', $definition) : route('admin.status-settings.store') }}">
    @csrf
    @if ($definition->exists)@method('PUT')<input type="hidden" name="version" value="{{ old('version', hash('sha256', json_encode($definition->getAttributes()))) }}">@endif
    <h2>Status appearance</h2>
    <div class="form-grid">
        @can('manage-statuses')
        <div class="field"><label for="label">Status name</label><input id="label" name="label" value="{{ old('label', $definition->label) }}" maxlength="80" required></div>
        @else
        <div class="field"><label>Status name</label><p class="readonly-value">{{ $definition->label }}</p></div>
        @endcan
        <div class="field"><label for="tone">Badge &amp; email color</label><select id="tone" name="tone">@foreach ($tones as $key => $tone)<option value="{{ $key }}" @selected(old('tone', $definition->tone) === $key)>{{ $tone['name'] }}</option>@endforeach</select><p class="field-helper">Each palette keeps text readable against its background.</p></div>
        @can('manage-statuses')<div class="field"><label for="sort_order">Display order</label><input id="sort_order" name="sort_order" type="number" min="0" max="9999" value="{{ old('sort_order', $definition->sort_order) }}" required><p class="field-helper">Lower numbers appear first.</p></div>@endcan
    </div>
    @can('manage-statuses')
    <div class="status-options">
        <label class="consent-option account-checkbox"><input type="hidden" name="enabled" value="0"><input type="checkbox" name="enabled" value="1" @checked(old('enabled', $definition->enabled))><span><strong>Enable this status</strong><small>Allow reviewers to select this stage.</small></span></label>
        <label class="consent-option account-checkbox"><input type="hidden" name="is_default" value="0"><input type="checkbox" name="is_default" value="1" @checked(old('is_default', $definition->is_default))><span><strong>Use as starting status</strong><small>Assign this stage to new applications. Existing applicants keep their status.</small></span></label>
    </div>
    @endcan
    <h2 class="status-editor-section">Applicant email</h2>
    <div class="field"><label for="email_heading">Email heading</label><input id="email_heading" name="email_heading" value="{{ old('email_heading', $definition->email_heading) }}" maxlength="120" required></div>
    <div class="field"><label for="subject_template">Subject</label><input id="subject_template" name="subject_template" value="{{ old('subject_template', $definition->subject_template) }}" maxlength="160" required></div>
    <div class="field"><label for="message_template">Message</label><textarea id="message_template" name="message_template" rows="15" maxlength="10000" required>{{ old('message_template', $definition->message_template) }}</textarea><p class="field-helper">Line breaks are preserved. Add clickable links using [Link title](https://example.com). Add the interview, offer, or onboarding instructions applicants need here.</p></div>
    <div class="field"><label for="email_footer">Email footer (optional)</label><textarea id="email_footer" name="email_footer" rows="3" maxlength="1000">{{ old('email_footer', $definition->email_footer) }}</textarea></div>
    <div class="status-confirm-actions"><button class="btn btn-primary" type="submit">{{ $definition->exists ? 'Save status settings' : 'Create status' }}</button><a class="btn btn-secondary" href="{{ route('admin.status-settings.index') }}">Cancel</a></div>
    <p class="field-helper">Saving settings does not send any applicant emails.</p>
</form>
<aside class="status-editor-preview">
    <h2>Preview</h2><p class="field-helper">Sample applicant details. Review the actual recipient and message when changing an applicant’s status.</p>
    <span id="template-badge" class="status-pill">{{ $definition->label ?: 'Status name' }}</span>
    <div class="status-email-example">
        <dl class="status-preview-meta"><div><dt>To</dt><dd>alex@example.com</dd></div><div><dt>Subject</dt><dd id="template-subject"></dd></div></dl>
        <div class="status-email-design" id="template-email">
            @include('partials.status-email-header', ['heading' => $definition->email_heading ?: 'Remote Army PH', 'headingId' => 'template-heading'])
            <div id="template-message" class="status-email-body"></div><div id="template-footer" class="status-email-footer"></div>
        </div>
    </div>
    @if ($definition->exists)
    @php
        $testResult = session('status_test_result');
        $testResult = ($testResult['definition_id'] ?? null) === $definition->id ? $testResult : null;
        $testFailed = ($testResult['outcome'] ?? null) === 'failed' || $errors->getBag('statusTest')->any();
    @endphp
    <details class="status-template-test" aria-labelledby="status-test-heading" @if ($testResult || $errors->getBag('statusTest')->any()) open @endif>
        <summary id="status-test-heading">Test this status @if ($testResult || $testFailed)<span class="status-test-outcome {{ $testFailed ? 'test-failed' : 'test-sent' }}">{{ $testFailed ? 'Failed' : 'Sent' }}</span>@endif</summary>
        <div class="status-template-test-body">
        <p class="field-helper">Uses the saved message, logo, and SMTP settings, with Alex Santos as the sample applicant. Save changes before testing.</p>
        @if ($testResult || $testFailed)
            <div class="status-test-result {{ $testFailed ? 'test-failed' : 'test-sent' }}" role="{{ $testFailed ? 'alert' : 'status' }}">
                <h3>{{ $testFailed ? 'Test email failed' : 'Test email sent' }}</h3>
                @if ($testResult)
                    <p>{{ $testResult['message'] }}</p>
                    <dl><div><dt>Recipient</dt><dd>{{ $testResult['recipient'] }}</dd></div><div><dt>Tested</dt><dd>{{ $testResult['checked_at'] }}</dd></div></dl>
                @else
                    @foreach ($errors->getBag('statusTest')->all() as $error)<p>{{ $error }}</p>@endforeach
                @endif
            </div>
        @endif
        <form id="status-test-form" method="POST" action="{{ route('admin.status-settings.test', $definition) }}">
            @csrf
            <input type="hidden" name="version" value="{{ hash('sha256', json_encode($definition->getAttributes())) }}">
            <div class="field"><label for="status-test-recipient">Test recipient</label><input id="status-test-recipient" name="recipient" type="email" value="{{ old('recipient', auth()->user()->email) }}" maxlength="160" required autocomplete="email"></div>
            <button id="status-test-send" class="btn btn-secondary" type="submit" @disabled(! $mailReady)>Send test email</button>
            <p id="status-test-save-note" class="field-helper" role="status" hidden>Save your changes to test the updated message.</p>
        </form>
        @if (! $mailReady)<p class="field-helper">@if (auth()->user()->canManageUsers())<a href="{{ route('admin.email-settings.edit') }}">Enable outgoing email in Email Settings</a> to send a test.@else Ask an administrator to enable outgoing email before testing.@endif</p>@endif
        <p class="field-helper">The email subject starts with [TEST].</p>
        </div>
    </details>
    @endif
    <section class="status-placeholder-help"><h3>Personalize the message</h3><p>Place the cursor in a field, then choose a placeholder to insert it.</p><div class="status-token-list">@foreach ($tokens as $token)<button type="button" class="status-token" data-token="{{ $token }}">{{ '{'.'{'.$token.'}'.'}' }}</button>@endforeach</div></section>
</aside>
</div>
@endsection
@push('scripts')
<script>
(() => {
    const form = document.getElementById('status-template-form');
    const testDisclosure = document.querySelector('details.status-template-test');
    function openLinkedTest() {
        if (testDisclosure && window.location.hash === '#status-test-heading') {
            testDisclosure.open = true;
        }
    }
    window.addEventListener('hashchange', openLinkedTest); openLinkedTest();
    const testForm = document.getElementById('status-test-form');
    const testButton = document.getElementById('status-test-send');
    const savedForm = JSON.stringify([...new FormData(form).entries()]);
    const hasUnsavedErrors = {{ Illuminate\Support\Js::from($errors->getBag('default')->any()) }};
    const smtpReady = {{ Illuminate\Support\Js::from($mailReady) }};
    const isDirty = () => hasUnsavedErrors || savedForm !== JSON.stringify([...new FormData(form).entries()]);
    function updateTest() {
        if (!testButton) return;
        const dirty = isDirty();
        testButton.disabled = !smtpReady || dirty;
        document.getElementById('status-test-save-note').hidden = !dirty;
    }
    const palettes = {{ Illuminate\Support\Js::from($tones) }};
    const savedLabel = {{ Illuminate\Support\Js::from($definition->label) }};
    const label = () => form.elements.label?.value || savedLabel || 'Status name';
    const example = () => ({applicant_name: 'Alex Santos', reference: 'RA-2026-00001', status: label(), position: 'General VA', company: 'Remote Army PH'});
    const render = text => text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => example()[key] ?? match);
    function renderMessage(element, text) {
        element.replaceChildren();
        const links = /\[([^\]\r\n]+)\]\((https?:\/\/[^\s<>()"']+)\)/gu;
        let offset = 0;
        for (const match of text.matchAll(links)) {
            element.append(document.createTextNode(text.slice(offset, match.index)));
            try {
                const url = new URL(match[2]);
                if (!['https:', 'http:'].includes(url.protocol) || !url.hostname) throw new Error('Invalid link');
                const link = document.createElement('a');
                link.href = match[2]; link.textContent = match[1];
                link.target = '_blank'; link.rel = 'noopener noreferrer';
                link.style.color = '#185abc'; link.style.textDecoration = 'underline'; link.style.fontWeight = '600';
                element.append(link);
            } catch {
                element.append(document.createTextNode(match[0]));
            }
            offset = match.index + match[0].length;
        }
        element.append(document.createTextNode(text.slice(offset)));
    }
    function update() {
        const palette = palettes[form.elements.tone.value];
        const badge = document.getElementById('template-badge');
        badge.textContent = label(); badge.style.color = palette.foreground; badge.style.backgroundColor = palette.background;
        document.getElementById('template-subject').textContent = render(form.elements.subject_template.value);
        document.getElementById('template-heading').textContent = render(form.elements.email_heading.value);
        document.getElementById('template-heading').style.color = palette.foreground;
        document.getElementById('template-email').style.borderTopColor = palette.foreground;
        renderMessage(document.getElementById('template-message'), render(form.elements.message_template.value));
        const footer = document.getElementById('template-footer'); footer.textContent = render(form.elements.email_footer.value); footer.hidden = !footer.textContent.trim();
    }
    let lastField = form.elements.message_template;
    ['email_heading', 'subject_template', 'message_template', 'email_footer'].forEach(name => form.elements[name].addEventListener('focus', () => lastField = form.elements[name]));
    document.querySelectorAll('[data-token]').forEach(button => button.addEventListener('click', () => {
        const token = '{' + '{' + button.dataset.token + '}' + '}';
        lastField.setRangeText(token, lastField.selectionStart, lastField.selectionEnd, 'end'); lastField.focus(); update(); updateTest();
    }));
    form.addEventListener('input', () => {update(); updateTest();}); update(); updateTest();
    testForm?.addEventListener('submit', event => {
        if (isDirty() || !smtpReady) {event.preventDefault(); updateTest(); return;}
        testButton.disabled = true; testButton.textContent = 'Sending test email…';
    });
})();
</script>
@endpush
