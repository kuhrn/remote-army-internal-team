<?php

namespace App\Services;

use App\Enums\ApplicantStatus;
use App\Models\Applicant;
use App\Models\ApplicantStatusDefinition;
use Illuminate\Validation\ValidationException;

class ApplicantStatusMessages
{
    public const TOKENS = ['applicant_name', 'reference', 'status', 'position', 'company'];

    public function for(Applicant $applicant, ApplicantStatus|string $status): array
    {
        $key = $status instanceof ApplicantStatus ? $status->value : $status;
        $definition = app(ApplicantStatusCatalog::class)->all()->get($key);
        if (! $definition || ! $definition->enabled) {
            throw ValidationException::withMessages(['status' => 'This status is unavailable. Choose an enabled status.']);
        }
        return $this->render($applicant, $definition);
    }

    public function render(Applicant $applicant, ApplicantStatusDefinition $definition): array
    {
        $tokens = [
            'applicant_name' => $applicant->full_name,
            'reference' => $applicant->reference_number,
            'status' => $definition->label,
            'position' => config('application.options.positions')[$applicant->desired_position ?? ''] ?? 'your preferred role',
            'company' => 'Remote Army PH',
        ];
        $replace = fn ($text) => preg_replace_callback('/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/', fn ($match) => $tokens[$match[1]] ?? $match[0], $text ?? '');
        $subject = $replace($definition->subject_template);
        if (preg_match('/[\r\n]/', $subject) || mb_strlen($subject) > 255) {
            throw ValidationException::withMessages(['status' => 'The rendered email subject must be one line and at most 255 characters. Shorten its template in Status Settings.']);
        }
        return [
            'subject' => $subject, 'message' => $replace($definition->message_template),
            'presentation' => ['label' => $definition->label, 'tone' => $definition->tone,
                'heading' => $replace($definition->email_heading), 'footer' => $replace($definition->email_footer),
                // Link markup must originate in the staff-authored template, not applicant answers.
                'links' => array_map($replace, ApplicantEmailContent::links($definition->message_template))],
        ];
    }
}
