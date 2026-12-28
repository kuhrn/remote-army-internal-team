<?php

namespace App\Services;

use App\Enums\ActivityEvent;
use App\Models\ActivityLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;

class ActivityLogger
{
    public function log(
        ActivityEvent|string $event,
        ?User $actor = null,
        ?Model $subject = null,
        ?string $description = null,
        array $metadata = []
    ): ActivityLog {
        $eventValue = $event instanceof ActivityEvent ? $event->value : $event;

        if ($actor !== null && ! array_key_exists('actor_role', $metadata)) {
            $metadata['actor_role'] = $actor->role?->value ?? (string) $actor->role;
        }

        if ($subject instanceof User) {
            $metadata['target_role'] ??= $subject->role->value;
            $metadata['target_name'] ??= $subject->name;
            $metadata['target_user_id'] ??= $subject->getKey();
        }

        return ActivityLog::create([
            'actor_user_id' => $actor?->id,
            'actor_name' => $actor?->name,
            'event' => $eventValue,
            'subject_type' => $subject?->getMorphClass(),
            'subject_id' => $subject?->getKey(),
            'description' => $description,
            'metadata' => $metadata === [] ? null : $metadata,
        ]);
    }
}
