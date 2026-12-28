@php
    $editing = isset($applicant);
@endphp
@foreach (config('recruitment.fields') as $field => $definition)
    @php
        $value = old($field, $editing ? $applicant->getAttribute($field) : '');
        $required = $editing ? in_array($field, ['full_name', 'email', 'mobile_number', 'area_of_expertise']) : $definition['required'];
        $describedBy = $field.'_error'.(isset($definition['help']) ? ' '.$field.'_help' : '');
    @endphp
    <div class="application-question" id="question-{{ $field }}">
        @if ($definition['type'] === 'radio')
            <fieldset><legend>{{ $definition['label'] }} @if ($required)<span class="required" aria-hidden="true">*</span>@endif</legend>
                <div class="application-radio-list">
                    @foreach (config('application.options.'.$definition['options']) as $key => $label)
                        <label><input type="radio" name="{{ $field }}" id="{{ $field }}_{{ $key }}" value="{{ $key }}" @checked($value === $key) @required($required) aria-describedby="{{ $describedBy }}"><span>{{ $label }}</span></label>
                    @endforeach
                </div>
            </fieldset>
        @else
            <label for="{{ $field }}">{{ $definition['label'] }} @if ($required)<span class="required" aria-hidden="true">*</span>@elseif (!$definition['required'])<span class="field-optional">Optional</span>@endif</label>
            @if ($definition['type'] === 'file')
                <p class="field-helper" id="{{ $field }}_help">{{ $definition['help'] }} @if ($field === 'internet_speed')You can test your speed at <a href="https://www.speedtest.net" target="_blank" rel="noopener noreferrer">speedtest.net</a>.@endif</p>
                @if ($editing && isset(($applicant->attachments ?? [])[$field]))
                    <p class="existing-attachment"><a href="{{ route('admin.applicants.attachments', [$applicant->reference_number, $field]) }}">Download current file: {{ $applicant->attachments[$field]['name'] }}</a></p><p class="field-helper">Choose a file only to replace the current attachment.</p>
                @endif
                <input id="{{ $field }}" name="{{ $field }}" type="file" @if ($definition['accept']) accept="{{ $definition['accept'] }}" @endif @required($required) aria-describedby="{{ $describedBy }} {{ $field }}_limit" aria-invalid="{{ $errors->has($field) ? 'true' : 'false' }}" data-upload-limit="10485760">
                <p class="upload-limit" id="{{ $field }}_limit">{{ $definition['formats'] }} · 1 file · Maximum 10 MB</p>
            @elseif ($definition['type'] === 'select')
                <select id="{{ $field }}" name="{{ $field }}" @required($required) aria-describedby="{{ $describedBy }}" aria-invalid="{{ $errors->has($field) ? 'true' : 'false' }}"><option value="">Choose</option>@foreach (config('application.options.'.$definition['options']) as $key => $label)<option value="{{ $key }}" @selected($value === $key)>{{ $label }}</option>@endforeach</select>
            @elseif ($definition['type'] === 'textarea')
                @if (isset($definition['help']))<p class="field-helper" id="{{ $field }}_help">{{ $definition['help'] }}</p>@endif
                <textarea id="{{ $field }}" name="{{ $field }}" rows="{{ $field === 'area_of_expertise' ? 2 : 4 }}" maxlength="{{ $definition['max'] }}" @required($required) aria-describedby="{{ $describedBy }}" aria-invalid="{{ $errors->has($field) ? 'true' : 'false' }}">{{ $value }}</textarea>
            @else
                @if (isset($definition['help']))<p class="field-helper" id="{{ $field }}_help">{{ $definition['help'] }}</p>@endif
                <input id="{{ $field }}" name="{{ $field }}" @if ($definition['type'] === 'url') type="text" inputmode="url" autocapitalize="off" spellcheck="false" @else type="{{ $definition['type'] }}" @endif value="{{ $value }}" @isset($definition['placeholder']) placeholder="{{ $definition['placeholder'] }}" @endisset maxlength="{{ $definition['max'] }}" autocomplete="{{ $definition['autocomplete'] ?? 'off' }}" @required($required) aria-describedby="{{ $describedBy }}" aria-invalid="{{ $errors->has($field) ? 'true' : 'false' }}">
            @endif
        @endif
        <p class="field-error" id="{{ $field }}_error" @if (!$errors->has($field)) hidden @endif>{{ $errors->first($field) }}</p>
    </div>
@endforeach
