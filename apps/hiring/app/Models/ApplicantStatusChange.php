<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApplicantStatusChange extends Model
{
    /** An email still "sending" after this long was cut off (the server stopped mid-send); the mail service gives up after 15 seconds. */
    public const STUCK_AFTER_MINUTES = 10;

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['sent_at' => 'datetime', 'presentation' => 'array'];
    }

    /** Whether this email can be sent (again): it is waiting, it failed, or it was cut off. The same rule as the claim in ApplicantStatusWorkflow::send(). */
    public function retryable(): bool
    {
        return in_array($this->delivery_status, ['pending', 'failed'], true)
            || ($this->delivery_status === 'sending' && $this->updated_at?->lt(now()->subMinutes(self::STUCK_AFTER_MINUTES)));
    }

    public function applicant(): BelongsTo
    {
        return $this->belongsTo(Applicant::class);
    }
}
