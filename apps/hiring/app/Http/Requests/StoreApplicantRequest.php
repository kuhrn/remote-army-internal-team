<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreApplicantRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function editing(): bool
    {
        return false;
    }

    protected function applicantId(): ?int
    {
        return null;
    }

    public function rules(): array
    {
        $rules = [];
        foreach (config('recruitment.fields') as $field => $definition) {
            $required = $this->editing()
                ? in_array($field, ['full_name', 'email', 'mobile_number', 'area_of_expertise'], true)
                : $definition['required'];
            $rules[$field] = [$required ? 'required' : 'nullable'];
            if ($definition['type'] === 'file') {
                $rules[$field] = array_merge($rules[$field], ['file', 'max:10240']);
                if (isset($definition['mimes'])) {
                    $rules[$field][] = 'mimes:'.$definition['mimes'];
                    $rules[$field][] = 'extensions:'.$definition['mimes']; // reviewers download it under its own name
                }
            } elseif (isset($definition['options'])) {
                $rules[$field][] = Rule::in(array_keys(config('application.options.'.$definition['options'])));
            } else {
                $rules[$field][] = 'string';
                $rules[$field][] = 'max:'.$definition['max'];
                if ($definition['type'] === 'url') {
                    $rules[$field][] = 'url:https';
                    $rules[$field][] = function (string $attribute, mixed $value, \Closure $fail) use ($definition): void {
                        $host = strtolower((string) parse_url((string) $value, PHP_URL_HOST));
                        if (isset($definition['hosts']) && ! in_array($host, $definition['hosts'], true)) {
                            $fail('Please paste a Google Drive link that starts with https://drive.google.com/.');
                        }
                    };
                }
            }
        }
        $rules['email'][] = 'email';
        $rules['email'][] = Rule::unique('applicants', 'email')->ignore($this->applicantId());
        if (! $this->editing()) {
            $rules['privacy_consent'] = ['required', 'accepted'];
            $rules['marketing_consent'] = ['nullable', 'boolean'];
        }

        return $rules;
    }

    protected function prepareForValidation(): void
    {
        // Browsers send each line break as two characters; count it as one, as the person typing sees it.
        $this->merge(collect($this->only(array_keys(config('recruitment.fields'))))->filter(fn ($value) => is_string($value))->map(fn ($value) => str_replace("\r\n", "\n", $value))->all());
        $this->merge(['email' => strtolower(trim((string) $this->input('email')))]);
        if (is_string($this->input('intro_video_url'))) {
            // Applicants sometimes paste the link without "https://"; add it rather than reject the form.
            $link = preg_replace('#^http://#i', 'https://', trim($this->input('intro_video_url')));
            if ($link !== '' && ! preg_match('#^[a-z][a-z0-9+.\-]*:#i', $link)) {
                $link = 'https://'.$link;
            }
            $this->merge(['intro_video_url' => $link]);
        }
    }

    public function messages(): array
    {
        return [
            'email.unique' => 'An application using this email address has already been submitted.',
            'resume.mimes' => 'Please upload your résumé as a PDF.', 'resume.extensions' => 'Please upload your résumé as a PDF.',
            'internet_speed.mimes' => 'Please upload your speed-test screenshot as a PNG, JPG, WebP, GIF or BMP image.',
            'internet_speed.extensions' => 'Please upload your speed-test screenshot as a PNG, JPG, WebP, GIF or BMP image.',
            'portfolio.mimes' => 'Please upload your portfolio as a PDF, PNG, JPG, WebP, GIF, ZIP, Word or PowerPoint file.',
            'portfolio.extensions' => 'Please upload your portfolio as a PDF, PNG, JPG, WebP, GIF, ZIP, Word or PowerPoint file.',
            '*.max' => 'The :attribute exceeds the allowed size or length.',
            'internet_speed.max' => 'The Internet speed screenshot must be 10 MB or smaller.',
            'resume.max' => 'The résumé must be 10 MB or smaller.',
            'intro_video_url.required' => 'Please paste the Google Drive link to your 2-minute video.',
            'intro_video_url.url' => 'Please paste a Google Drive link that starts with https://drive.google.com/.',
            'portfolio.max' => 'The portfolio must be 10 MB or smaller.',
        ];
    }

    public function attributes(): array
    {
        return collect(config('recruitment.fields'))->mapWithKeys(fn ($definition, $field) => [$field => $definition['label']])->all()
            + ['privacy_consent' => 'application processing consent'];
    }
}
