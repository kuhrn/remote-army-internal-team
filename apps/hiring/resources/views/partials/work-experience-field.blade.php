<div class="field field-full">
    <label for="work_experience">What is your general work experience? What experience have you had as a Virtual Assistant? @if (!isset($applicant))<span class="required">*</span>@endif</label>
    <textarea id="work_experience" name="work_experience" rows="5" maxlength="10000" @required(!isset($applicant))>{{ old('work_experience', isset($applicant) ? $applicant->work_experience : '') }}</textarea>
    @error('work_experience')<p class="field-error">{{ $message }}</p>@enderror
</div>
