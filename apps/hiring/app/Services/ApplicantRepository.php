<?php

namespace App\Services;

use App\Models\Applicant;
use App\Models\ApplicantNote;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class ApplicantRepository
{
    public const STATUSES = ['reviewing', 'declined', 'interview_scheduled', 'hired', 'offer_sent', 'onboarded'];

    public const STATUS_LABELS = ['reviewing' => 'Under Review', 'declined' => 'Declined', 'interview_scheduled' => 'Interview Scheduled', 'hired' => 'Hired', 'offer_sent' => 'Offer Sent', 'onboarded' => 'Onboarded'];

    public function query(): Builder
    {
        return Applicant::query();
    }

    public function statusLabel(string $status): string
    {
        return app(ApplicantStatusCatalog::class)->label($status);
    }

    public function create(array $data): Applicant
    {
        return DB::transaction(function () use ($data): Applicant {
            $data['email'] = strtolower(trim($data['email']));
            $data['reference_number'] = app(ReferenceNumberGenerator::class)->next();
            $data['status'] = app(ApplicantStatusCatalog::class)->defaultKey();

            return Applicant::create($data);
        });
    }

    public function findByReference(string $referenceNumber): ?Applicant
    {
        return Applicant::query()
            ->with(['notes.user'])
            ->where('reference_number', $referenceNumber)
            ->first();
    }

    public function updateStatus(string $referenceNumber, string $status): ?Applicant
    {
        $applicant = $this->findByReference($referenceNumber);

        if (! $applicant || ! in_array($status, app(ApplicantStatusCatalog::class)->values(), true)) {
            return null;
        }

        $applicant->update(['status' => $status]);

        return $applicant->fresh(['notes.user']);
    }

    public function update(Applicant $applicant, array $data): Applicant
    {
        $applicant->update($data);

        return $applicant->fresh(['notes.user']);
    }

    public function delete(Applicant $applicant): void
    {
        $applicant->delete();
    }

    public function addNote(string $referenceNumber, string $note, User $user): ?ApplicantNote
    {
        $applicant = Applicant::query()
            ->where('reference_number', $referenceNumber)
            ->first();

        if (! $applicant) {
            return null;
        }

        return $applicant->notes()->create([
            'user_id' => $user->id,
            'author_name' => $user->name,
            'note' => $note,
        ])->load('user');
    }
}
