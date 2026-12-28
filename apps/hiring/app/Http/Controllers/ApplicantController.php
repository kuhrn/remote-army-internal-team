<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Services\ApplicantStatusCatalog;
use App\Http\Requests\UpdateApplicantRequest;
use App\Models\Applicant;
use App\Services\ApplicantRepository;
use App\Services\ApplicantAttachments;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Throwable;
use App\Services\ActivityLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ApplicantController extends Controller
{
    public function index(Request $request, ApplicantRepository $applicants): View
    {
        $this->authorize('viewAny', Applicant::class);
        $filters = $this->filters($request);
        $query = $this->filteredQuery($request, $applicants);

        $paginated = $query
            ->orderBy('created_at', $filters['sort'] === 'oldest' ? 'asc' : 'desc')
            ->orderBy('id', $filters['sort'] === 'oldest' ? 'asc' : 'desc')
            ->paginate(20)
            ->withQueryString();

        return view('admin.applicants.index', [
            'applicants' => $paginated,
            ...$filters,
            'statusOptions' => array_keys(app(ApplicantStatusCatalog::class)->labels()),
            'statusLabels' => app(ApplicantStatusCatalog::class)->labels(),
            'formOptions' => config('application.options'),
        ]);
    }

    public function confirmExport(Request $request, ApplicantRepository $applicants): View
    {
        $this->authorize('viewAny', Applicant::class);
        abort_unless($request->user()->canExportApplicants(), 403);

        return view('admin.applicants.confirm-export', [
            ...$this->filters($request),
            'exportCount' => $this->filteredQuery($request, $applicants)->count(),
            'statusLabels' => app(ApplicantStatusCatalog::class)->labels(),
        ]);
    }

    public function export(Request $request, ApplicantRepository $applicants, ActivityLogger $activityLogger): StreamedResponse
    {
        $this->authorize('viewAny', Applicant::class);
        abort_unless($request->user()->canExportApplicants(), 403);
        $request->validateWithBag('export', ['confirm_export' => ['required', 'accepted']]);
        $filters = $this->filters($request);
        $query = $this->filteredQuery($request, $applicants)->orderBy('id');
        $filename = 'remote-army-applications-'.now()->format('Y-m-d_H-i-s').'.csv';
        $activityLogger->log(ActivityEvent::APPLICANT_CSV_EXPORTED, $request->user(), null, 'Exported applicant CSV.', [
            'search_filter_applied' => $filters['search'] !== '',
            'status_filter_applied' => $filters['status'] !== '',
            'position_filter_applied' => $filters['position'] !== '',
            'hours_filter_applied' => $filters['hours'] !== '',
        ]);

        return response()->streamDownload(function () use ($query): void {
            $handle = fopen('php://output', 'wb');

            if ($handle === false) {
                return;
            }

            fwrite($handle, "\xEF\xBB\xBF");
            $fields = array_keys(config('recruitment.fields'));
            fputcsv($handle, array_merge(['reference_number'], $fields, ['status', 'created_at']));

            $query->chunkById(250, function ($applicants) use ($handle): void {
                foreach ($applicants as $applicant) {
                    fputcsv($handle, array_map(
                        fn (mixed $value): string => $this->csvValue($value),
                        array_merge([$applicant->reference_number], collect(config('recruitment.fields'))->map(function ($definition, $field) use ($applicant) {
                            if ($definition['type'] === 'file') {
                                return isset(($applicant->attachments ?? [])[$field])
                                    ? (($team = config('app.team_login_url')) // behind the dashboard, files open from the applicant's page there
                                        ? $team.'/applicants?ref='.$applicant->reference_number
                                        : route('admin.applicants.attachments', [$applicant->reference_number, $field])) : '';
                            }
                            $value = $applicant->getAttribute($field);
                            return isset($definition['options'])
                                ? (config('application.options.'.$definition['options'])[$value ?? ''] ?? $value) : $value;
                        })->values()->all(), [$applicant->status, $applicant->created_at?->format('Y-m-d H:i:s')])
                    ));
                }
            });

            fclose($handle);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function download(string $referenceNumber, string $attachment, ApplicantRepository $applicants): BinaryFileResponse
    {
        $applicant = $applicants->findByReference($referenceNumber);
        abort_unless($applicant, 404);
        $this->authorize('view', $applicant);
        abort_unless(in_array($attachment, ApplicantAttachments::FIELDS, true), 404);
        $file = ($applicant->attachments ?? [])[$attachment] ?? null;
        abort_unless($file && Storage::disk('local')->exists($file['path']), 404);

        return response()->download(Storage::disk('local')->path($file['path']), $file['name'], [
            'Content-Type' => 'application/octet-stream',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    public function show(string $referenceNumber, ApplicantRepository $applicants): View
    {
        $applicant = $applicants->findByReference($referenceNumber);

        abort_unless($applicant, 404);
        $this->authorize('view', $applicant);

        return view('admin.applicants.show', [
            'applicant' => $applicant,
            'statusOptions' => app(ApplicantStatusCatalog::class)->values(),
            'statusLabels' => app(ApplicantStatusCatalog::class)->labels(),
            'formOptions' => config('application.options'),
        ]);
    }

    public function edit(string $referenceNumber, ApplicantRepository $applicants): View
    {
        $applicant = $applicants->findByReference($referenceNumber);

        abort_unless($applicant, 404);
        $this->authorize('update', $applicant);

        return view('admin.applicants.edit', [
            'applicant' => $applicant,
            'formOptions' => config('application.options'),
        ]);
    }

    public function update(UpdateApplicantRequest $request, string $referenceNumber, ApplicantRepository $applicants, ActivityLogger $activityLogger, ApplicantAttachments $files): RedirectResponse
    {
        $applicant = $applicants->findByReference($referenceNumber);

        abort_unless($applicant, 404);
        $this->authorize('update', $applicant);

        $validated = Arr::except($request->validated(), ApplicantAttachments::FIELDS);
        $replacements = $files->store($request);
        $oldAttachments = $applicant->attachments ?? [];
        if ($replacements !== []) {
            $validated['attachments'] = array_replace($oldAttachments, $replacements);
        }
        $changedFields = collect($validated)
            ->filter(fn (mixed $value, string $field): bool => $applicant->getAttribute($field) != $value)
            ->keys()
            ->values()
            ->all();
        try {
            $updated = $applicants->update($applicant, $validated);
        } catch (Throwable $exception) {
            $files->delete($replacements);
            throw $exception;
        }
        $files->delete(array_intersect_key($oldAttachments, $replacements));

        if ($changedFields !== []) {
            $activityLogger->log(
                ActivityEvent::APPLICANT_UPDATED,
                $request->user(),
                $updated,
                'Updated applicant information.',
                ['changed_fields' => $changedFields]
            );
        }

        return redirect()->route('admin.applicants.show', $updated->reference_number)
            ->with('success', 'Applicant information updated.');
    }

    public function addNote(Request $request, string $referenceNumber, ApplicantRepository $applicants, ActivityLogger $activityLogger): RedirectResponse
    {
        $validated = $request->validate([
            'note' => ['required', 'string', 'max:1000'],
        ]);

        $applicant = $applicants->findByReference($referenceNumber);
        abort_unless($applicant, 404);
        $this->authorize('update', $applicant);

        $note = $applicants->addNote($referenceNumber, $validated['note'], $request->user());
        abort_unless($note, 404);
        $note->load('applicant');
        $activityLogger->log(
            ActivityEvent::APPLICANT_NOTE_ADDED,
            $request->user(),
            $note->applicant,
            'Added an internal applicant note.',
            ['note_id' => $note->id]
        );

        return back()->with('success', 'Internal note added.');
    }

    public function confirmDestroy(string $referenceNumber, ApplicantRepository $applicants): View
    {
        $applicant = $applicants->findByReference($referenceNumber);

        abort_unless($applicant, 404);
        $this->authorize('delete', $applicant);

        return view('admin.applicants.delete', compact('applicant'));
    }

    public function destroy(string $referenceNumber, ApplicantRepository $applicants, ActivityLogger $activityLogger, Request $request, ApplicantAttachments $files): RedirectResponse
    {
        $applicant = $applicants->findByReference($referenceNumber);

        abort_unless($applicant, 404);
        $this->authorize('delete', $applicant);
        $actor = $request->user();

        DB::transaction(function () use ($applicant, $actor, $activityLogger, $applicants): void {
            $activityLogger->log(
                ActivityEvent::APPLICANT_DELETED,
                $actor,
                $applicant,
                'Permanently deleted an applicant.',
                [
                    'reference_number' => $applicant->reference_number,
                    'target_name' => $applicant->full_name,
                    'actor_user_id' => $actor->id,
                    'actor_name' => $actor->name,
                    'actor_role' => $actor->role?->value ?? (string) $actor->role,
                    'deleted_at' => now()->toISOString(),
                ]
            );
            $applicants->delete($applicant);
        });

        $files->delete($applicant->attachments ?? []);

        return redirect()->route('admin.applicants.index')->with('success', 'Application permanently deleted.');
    }

    private function filters(Request $request): array
    {
        $string = fn (string $key): string => is_string($request->query($key)) ? trim($request->query($key)) : '';
        $status = $string('status');
        $position = $string('position');
        $hours = $string('hours');

        return [
            'search' => mb_substr($string('search'), 0, 160),
            'status' => array_key_exists($status, app(ApplicantStatusCatalog::class)->labels()) ? $status : '',
            'position' => $position === 'unassigned' || array_key_exists($position, config('application.options.positions')) ? $position : '',
            'hours' => array_key_exists($hours, config('application.options.weekly_availability')) ? $hours : '',
            'sort' => $string('sort') === 'oldest' ? 'oldest' : 'newest',
        ];
    }

    private function filteredQuery(Request $request, ApplicantRepository $applicants): Builder
    {
        $filters = $this->filters($request);
        ['search' => $search, 'status' => $status, 'position' => $position, 'hours' => $hours] = $filters;
        $query = $applicants->query();

        if ($search !== '') {
            $like = '%'.addcslashes($search, '%_\\').'%';

            $positionKeys = collect(config('application.options.positions'))
                ->filter(fn (string $label): bool => str_contains(mb_strtolower($label), mb_strtolower($search)))
                ->keys()->all();

            $query->where(function (Builder $query) use ($like, $positionKeys): void {
                $query->where('full_name', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('reference_number', 'like', $like)
                    ->orWhere('mobile_number', 'like', $like)
                    ->orWhere('area_of_expertise', 'like', $like)
                    ->orWhere('software_tools', 'like', $like)
                    ->orWhere('job_preferences', 'like', $like)
                    ->orWhere('work_experience', 'like', $like)
                    ->orWhere('current_work', 'like', $like)
                    ->orWhere('desired_position', 'like', $like)
                    ->orWhereIn('desired_position', $positionKeys)
                    ->orWhere('company_organization', 'like', $like)
                    ->orWhere('city', 'like', $like)
                    ->orWhere('province', 'like', $like)
                    ->orWhere('region', 'like', $like);
            });
        }

        if ($status !== '') {
            $query->where('status', $status);
        }

        if ($position === 'unassigned') {
            $query->where(fn (Builder $q) => $q->whereNull('desired_position')->orWhereNotIn('desired_position', array_keys(config('application.options.positions'))));
        } elseif ($position !== '') {
            $query->where('desired_position', $position);
        }
        if ($hours !== '') {
            $query->where('weekly_availability', $hours);
        }

        return $query;
    }

    private function csvValue(mixed $value): string
    {
        $value = $value === null ? '' : (string) $value;

        return preg_match('/^[=+\-@]/', $value) === 1 ? "\t$value" : $value;
    }
}
