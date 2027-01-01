<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Models\ActivityLog;
use App\Models\User;
use App\Services\UserVisibilityService;
use Illuminate\Http\Request;
use Illuminate\View\View;

class ActivityLogController extends Controller
{
    public function index(Request $request, UserVisibilityService $visibility): View
    {
        /** @var User $viewer */
        $viewer = $request->user();
        $userId = (is_string($request->query('user_id')) ? $request->query('user_id') : '');
        $event = (is_string($request->query('event')) ? $request->query('event') : '');
        $date = (is_string($request->query('date')) ? $request->query('date') : '');

        if ($event !== '' && ! in_array($event, ActivityEvent::values(), true)) {
            $event = '';
        }

        $userFilterIsVisible = ! ctype_digit($userId)
            || $visibility->canFilterActivityByUser($viewer, (int) $userId);

        $logs = ActivityLog::query()
            ->with(['actor', 'subject'])
            ->when(ctype_digit($userId), function ($query) use ($userId, $userFilterIsVisible): void {
                if ($userFilterIsVisible) {
                    $query->where('actor_user_id', (int) $userId);
                } else {
                    $query->whereRaw('1 = 0');
                }
            })
            ->when($event !== '', fn ($query) => $query->where('event', $event))
            ->when($this->validDate($date), fn ($query) => $query->whereDate('created_at', $date))
            ->latest('created_at')->latest('id') // entries saved in the same second keep their order
            ->paginate(30)
            ->withQueryString();

        return view('admin.activity.index', [
            'logs' => $logs,
            'users' => $visibility->visibleUsersQuery($viewer)->orderBy('name')->get(['id', 'name']),
            'events' => ActivityEvent::values(),
            'eventLabels' => ActivityEvent::labels(),
            'userId' => $userId,
            'event' => $event,
            'date' => $date,
            'actorNameFor' => fn (ActivityLog $log): string => $visibility->actorNameFor($viewer, $log),
            'targetNameFor' => fn (ActivityLog $log): string => $visibility->targetNameFor($viewer, $log),
            'descriptionFor' => fn (ActivityLog $log): string => $visibility->descriptionFor($viewer, $log),
            'metadataFor' => fn (ActivityLog $log): array => $visibility->metadataFor($viewer, $log),
        ]);
    }

    private function validDate(string $date): bool
    {
        $parsed = \DateTimeImmutable::createFromFormat('!Y-m-d', $date);

        return $parsed !== false && $parsed->format('Y-m-d') === $date;
    }
}
