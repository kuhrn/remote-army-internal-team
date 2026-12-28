<?php

namespace App\Http\Requests;

use App\Models\Applicant;

class UpdateApplicantRequest extends StoreApplicantRequest
{
    protected function editing(): bool
    {
        return true;
    }

    protected function applicantId(): ?int
    {
        return Applicant::query()->where('reference_number', $this->route('referenceNumber'))->value('id');
    }
}
