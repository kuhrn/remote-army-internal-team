@php($hiringValue = fn ($field) => old($field, isset($applicant) ? $applicant->getAttribute($field) : null))
<div class="form-grid">
    @foreach (['desired_position' => ['What is your ideal job role from this list below?', 'positions'], 'start_availability' => ['When could you start?', 'start_availability'], 'weekly_availability' => ['Hours available per week', 'weekly_availability']] as $field => [$label, $group])
        <div class="field {{ $field === 'desired_position' ? 'field-full' : '' }}">
            <label for="{{ $field }}">{{ $label }} @if (!isset($applicant))<span class="required">*</span>@endif</label>
            <select id="{{ $field }}" name="{{ $field }}" @required(!isset($applicant))>
                <option value="">Select one</option>
                @foreach ($options[$group] as $key => $option)<option value="{{ $key }}" @selected($hiringValue($field) === $key)>{{ $option }}</option>@endforeach
            </select>
            @error($field)<p class="field-error">{{ $message }}</p>@enderror
        </div>
    @endforeach
    @foreach (['resume_url' => 'Résumé / CV link', 'portfolio_url' => 'Portfolio / work samples link'] as $field => $label)
        <div class="field field-full"><label for="{{ $field }}">{{ $label }} <span class="field-optional">Optional</span></label><input id="{{ $field }}" type="url" name="{{ $field }}" value="{{ $hiringValue($field) }}" maxlength="2048" placeholder="https://" aria-describedby="{{ $field }}_help"><p class="field-helper" id="{{ $field }}_help">Share a link that the hiring team can open without requesting access.</p>@error($field)<p class="field-error">{{ $message }}</p>@enderror</div>
    @endforeach
</div>
