<?php

namespace App\Http\Controllers;

use App\Models\ActivityLog;
use App\Models\Applicant;
use App\Models\ApplicantStatusChange;
use App\Models\ApplicantStatusDefinition;
use App\Models\User;
use App\Services\ApplicantAttachments;
use App\Services\ApplicantStatusCatalog;
use App\Services\ApplicantStatusMessages;
use App\Services\ApplicantStatusWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Gate;

/**
 * The hiring workspace as data, for the Applications tab of the internal team dashboard.
 *
 * Each method asks the existing controller for its page and returns what that page would show, so filters,
 * permissions and wording live in one place. Actions (save, delete, send) go straight to the existing controllers.
 */
class WorkspaceController extends Controller
{
    public function __construct(private ApplicantStatusCatalog $catalog)
    {
    }

    public function dashboard(): JsonResponse
    {
        $d = app()->call([app(AdminController::class), 'dashboard'])->getData();
        $next = $d['nextApplicant'];

        return response()->json([
            'metrics' => array_map(fn ($m) => ['key' => $m['key'], 'label' => $m['label'], 'value' => (int) $m['value'], 'tone' => $m['key'] === 'total' ? 'olive' : $this->badge($m['key'])['tone']], $d['metrics']),
            'queue' => ['count' => $d['newCount'], 'label' => $d['queueStatusLabel'], 'status' => $this->catalog->defaultKey()],
            'next' => $next ? $this->row($next) : null,
            'positions' => $d['positionCounts']->values(),
            'hours' => collect(config('application.options.weekly_availability'))->map(fn ($label, $key) => ['key' => $key, 'label' => $label, 'count' => (int) $d['hoursTotals']->get($key, 0)])->values(),
            'recent' => $d['recentApplicants']->map(fn ($a) => $this->row($a)),
            'apply_url' => route('apply'),
        ]);
    }

    public function applicants(): JsonResponse
    {
        $d = app()->call([app(ApplicantController::class), 'index'])->getData();
        $user = request()->user();
        // Retired stage names stay in the filter only while an applicant still has one.
        $inUse = Applicant::query()->distinct()->pluck('status')->flip();

        return response()->json([
            ...$this->page($d['applicants'], fn (Applicant $a) => $this->row($a)),
            'statuses' => collect($d['statusLabels'])->filter(fn ($label, $key) => $this->catalog->all()->has($key) || $inUse->has($key))->map(fn ($label, $key) => $this->badge($key))->values(),
            'positions' => $this->options('positions'),
            'hours' => $this->options('weekly_availability'),
            'can' => ['export' => $user->canExportApplicants(), 'delete' => $user->canManageUsers()],
        ]);
    }

    public function applicant(string $referenceNumber): JsonResponse
    {
        $a = app()->call([app(ApplicantController::class), 'show'], compact('referenceNumber'))->getData()['applicant'];
        $files = $a->attachments ?? [];
        $option = fn (string $group, $v) => filled($v) ? (config("application.options.$group")[$v] ?? (string) $v) : null;

        return response()->json([
            ...$this->row($a),
            'answers' => collect(config('recruitment.fields'))->map(function ($def, $field) use ($a, $files, $option) {
                $value = $def['type'] === 'file' ? null : $a->getAttribute($field);

                return [
                    'field' => $field, 'label' => $def['label'], 'type' => $def['type'], 'value' => $value,
                    'text' => isset($def['options']) ? $option($def['options'], $value) : $value,
                    'file' => isset($files[$field]) && $def['type'] === 'file' ? ['name' => $files[$field]['name'], 'size' => (int) $files[$field]['size']] : null,
                    'options' => isset($def['options']) ? $this->options($def['options']) : null,
                    'required' => in_array($field, ['full_name', 'email', 'mobile_number', 'area_of_expertise'], true),
                    'max' => $def['max'] ?? null, 'accept' => $def['accept'] ?? null, 'help' => $def['help'] ?? null,
                ];
            })->values(),
            'referral' => $a->referral_source === 'other' && filled($a->referral_source_other) ? $option('referral_sources', 'other').' — '.$a->referral_source_other : $option('referral_sources', $a->referral_source),
            'consent' => [
                'privacy' => $a->privacy_consent, 'privacy_at' => $a->privacy_consent_at?->toIso8601String(), 'version' => $a->privacy_notice_version,
                'marketing' => $a->marketing_consent, 'marketing_at' => $a->marketing_consent_at?->toIso8601String(),
            ],
            'changes' => $a->statusChanges->map(fn (ApplicantStatusChange $c) => [
                ...$this->design($c->presentation ?? []),
                'id' => $c->id, 'status' => ['key' => $c->to_status, 'label' => $c->presentation['label'] ?? $this->catalog->label($c->to_status), 'tone' => $c->presentation['tone'] ?? 'gray'],
                'delivery' => $c->delivery_status, 'recipient' => $c->recipient, 'subject' => $c->subject, 'message' => $c->message,
                'actor' => $c->actor_name, 'created_at' => $c->created_at?->toIso8601String(), 'sent_at' => $c->sent_at?->toIso8601String(),
                'attempts' => (int) $c->attempts, 'can_retry' => in_array($c->delivery_status, ['pending', 'failed'], true) && $c->to_status === $a->status && $c->recipient === $a->email,
            ]),
            'notes' => $a->notes->map(fn ($n) => ['id' => $n->id, 'note' => $n->note, 'author' => $n->author_name ?? $n->user?->name ?? 'Former user', 'created_at' => $n->created_at?->toIso8601String()]),
            'statuses' => $this->catalog->active()->keys()->map(fn ($key) => $this->badge($key))->values(),
            'mail_ready' => app(ApplicantStatusWorkflow::class)->mailReady(),
            'can' => ['update' => Gate::allows('update', $a), 'delete' => Gate::allows('delete', $a)],
        ]);
    }

    /** The exact email a status change would send. Nothing is saved or sent until it is confirmed. */
    public function statusPreview(Request $request, string $referenceNumber): JsonResponse
    {
        $d = app()->call([app(ApplicantStatusController::class), 'preview'], compact('referenceNumber'))->getData();
        // The hiring app keeps the reviewed message in the browser session; the dashboard has none, so keep it here.
        Cache::put($this->intentKey($request, $d['token']), $request->session()->get('applicant_status_intents.'.$d['token']), now()->addMinutes(15));
        return response()->json([
            'confirmation' => $d['token'], 'to' => $d['applicant']->email, 'subject' => $d['message']['subject'], 'message' => $d['message']['message'],
            ...$this->design($d['message']['presentation']),
            'status' => $this->badge($d['status']), 'mail_ready' => $d['mailReady'],
        ]);
    }

    public function statusConfirm(Request $request, string $referenceNumber)
    {
        $token = is_string($request->input('confirmation')) ? $request->input('confirmation') : '';
        if ($intent = Cache::get($this->intentKey($request, $token))) {
            $request->session()->put('applicant_status_intents', [$token => $intent]);
        }

        return app()->call([app(ApplicantStatusController::class), 'confirm'], compact('referenceNumber'));
    }

    public function stages(): JsonResponse
    {
        $d = app()->call([app(ApplicantStatusSettingsController::class), 'index'])->getData();
        $fields = ['id', 'key', 'label', 'tone', 'enabled', 'is_default', 'sort_order', 'email_heading', 'email_footer', 'subject_template', 'message_template'];

        return response()->json([
            'stages' => $d['definitions']->map(fn (ApplicantStatusDefinition $s) => [
                ...$s->only($fields), 'count' => (int) $d['counts']->get($s->key, 0), 'version' => hash('sha256', json_encode($s->getAttributes())),
            ])->values(),
            'tones' => collect(ApplicantStatusCatalog::TONES)->map(fn ($t, $key) => ['key' => $key, 'label' => $t['name'], 'color' => $t['foreground']])->values(),
            'tokens' => ApplicantStatusMessages::TOKENS,
            'mail_ready' => app(ApplicantStatusWorkflow::class)->mailReady(),
            'can' => ['manage' => Gate::allows('manage-statuses')],
        ]);
    }

    public function email(): JsonResponse
    {
        $s = app()->call([app(EmailSettingsController::class), 'edit'])->getData()['settings'];

        return response()->json([
            'host' => $s?->host ?? '', 'port' => $s?->port ?? 587, 'encryption' => $s?->encryption ?? 'tls', 'username' => $s?->username ?? '',
            'from_address' => $s?->from_address ?? '', 'from_name' => $s?->from_name ?? 'Remote Army PH Hiring Team', 'reply_to' => $s?->reply_to ?? '',
            'enabled' => (bool) $s?->enabled, 'has_password' => filled($s?->getRawOriginal('password')), // never the password itself
        ]);
    }

    public function users(): JsonResponse
    {
        $d = app()->call([app(UserController::class), 'index'])->getData();
        $choices = fn (array $keys, array $labels) => array_map(fn ($k) => ['key' => $k, 'label' => $labels[$k] ?? $k], $keys);

        return response()->json([
            ...$this->page($d['users'], fn (User $u) => [
                'id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role->value, 'role_label' => $u->role->label(), 'status' => $u->status->value,
                'last_login_at' => $u->last_login_at?->toIso8601String(), 'created_at' => $u->created_at?->toIso8601String(), 'me' => $u->is(request()->user()),
                'can' => ['edit' => $d['canEditUser']($u), 'delete' => $d['canDeleteUser']($u)],
            ]),
            'roles' => $choices($d['roleOptions'], $d['roleLabels']),
            'assignable_roles' => $choices(app(\App\Services\UserVisibilityService::class)->manageableRoleOptionsFor(request()->user()), $d['roleLabels']),
            'statuses' => $choices($d['statusOptions'], $d['statusLabels']),
        ]);
    }

    public function activity(): JsonResponse
    {
        $d = app()->call([app(ActivityLogController::class), 'index'])->getData();

        return response()->json([
            ...$this->page($d['logs'], fn (ActivityLog $l) => [
                'id' => $l->id, 'at' => $l->created_at?->toIso8601String(), 'actor' => $d['actorNameFor']($l), 'event' => $d['eventLabels'][$l->event] ?? $l->event,
                'target' => $d['targetNameFor']($l), 'description' => $d['descriptionFor']($l),
                'details' => collect($d['metadataFor']($l))->map(fn ($v, $k) => str_replace('_', ' ', $k).': '.(is_array($v) ? implode(', ', $v) : (is_bool($v) ? ($v ? 'yes' : 'no') : $v)))->values(),
            ]),
            'users' => $d['users']->map(fn ($u) => ['key' => (string) $u->id, 'label' => $u->name]),
            'events' => collect($d['eventLabels'])->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values(),
        ]);
    }

    private function row(Applicant $a): array
    {
        $label = fn (string $group, $v) => filled($v) ? (config("application.options.$group")[$v] ?? (string) $v) : null;

        return [
            'reference' => $a->reference_number, 'name' => $a->full_name, 'email' => $a->email, 'mobile' => $a->mobile_number,
            'position' => $label('positions', $a->desired_position), 'hours' => $label('weekly_availability', $a->weekly_availability),
            'rate' => $a->expected_hourly_rate, 'status' => $this->badge($a->status), 'applied_at' => $a->created_at?->toIso8601String(),
        ];
    }

    private function badge(string $key): array
    {
        return ['key' => $key, 'label' => $this->catalog->label($key), 'tone' => $this->catalog->all()->get($key)?->tone ?? 'gray'];
    }

    /** What the email looks like around its message; the defaults are the ones in emails/applicant-status.blade.php. */
    private function design(array $p): array
    {
        return [
            'heading' => $p['heading'] ?? 'Remote Army PH', 'footer' => $p['footer'] ?? '', 'links' => array_values($p['links'] ?? []),
            'color' => (ApplicantStatusCatalog::TONES[$p['tone'] ?? 'olive'] ?? ApplicantStatusCatalog::TONES['olive'])['foreground'],
        ];
    }

    private function options(string $group): array
    {
        return collect(config("application.options.$group"))->map(fn ($label, $key) => ['key' => $key, 'label' => $label])->values()->all();
    }

    private function page(LengthAwarePaginator $p, callable $map): array
    {
        return ['rows' => collect($p->items())->map($map)->values(), 'total' => $p->total(), 'page' => $p->currentPage(), 'pages' => $p->lastPage()];
    }

    private function intentKey(Request $request, string $token): string
    {
        return 'dashboard-status-intent:'.$request->user()->id.':'.hash('sha256', $token);
    }
}
