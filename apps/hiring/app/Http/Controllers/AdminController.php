<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Services\ApplicantStatusCatalog;
use App\Enums\UserStatus;
use App\Models\Applicant;
use App\Services\ApplicantRepository;
use App\Services\ActivityLogger;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\View\View;

class AdminController extends Controller
{
    public function login(): View|RedirectResponse
    {
        // Behind the internal team dashboard there is one login: the dashboard's.
        if ($teamLogin = config('app.team_login_url')) {
            return redirect()->away($teamLogin);
        }

        return view('admin.login');
    }

    public function authenticate(Request $request, ActivityLogger $activityLogger): RedirectResponse
    {
        abort_if((bool) config('app.team_login_url'), 404);

        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (! Auth::attempt([
            'email' => strtolower(trim($credentials['email'])),
            'password' => $credentials['password'],
            'status' => UserStatus::ACTIVE->value,
        ])) {
            return back()->withInput($request->only('email'))->withErrors([
                'email' => 'These credentials do not match our records.',
            ]);
        }

        $request->session()->regenerate();
        $user = $request->user();
        $user->forceFill(['last_login_at' => now()])->saveQuietly();
        $activityLogger->log(ActivityEvent::USER_LOGIN, $user, $user, 'Logged in.');

        if ($user->must_change_password) {
            return redirect()->route('admin.account')->with('info', 'Please change your temporary password before continuing.');
        }

        return redirect()->intended(route('admin.dashboard'));
    }

    public function dashboard(ApplicantRepository $applicants): View
    {
        $this->authorize('viewAny', Applicant::class);
        $counts = $applicants->query()
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $catalog = app(ApplicantStatusCatalog::class);
        $metrics = [['key' => 'total', 'label' => 'Total Applications', 'value' => $counts->sum(), 'hint' => 'Across all stages', 'tone' => 'dark', 'url' => route('admin.applicants.index')]];
        $tones = ['amber' => 'cream', 'red' => 'cream', 'blue' => 'sky', 'green' => 'green', 'purple' => 'lavender', 'olive' => 'mint', 'gray' => 'cream'];
        foreach ($catalog->all() as $definition) {
            if (! $definition->enabled && ! $counts->get($definition->key, 0)) {
                continue;
            }
            $metrics[] = ['key' => $definition->key, 'label' => $definition->label, 'value' => $counts->get($definition->key, 0),
                'hint' => $definition->enabled ? 'View applications' : 'Disabled stage', 'tone' => $tones[$definition->tone] ?? 'cream',
                'url' => route('admin.applicants.index', ['status' => $definition->key])];
        }
        $startingStatus = $catalog->defaultKey();

        $positionTotals = $applicants->query()->selectRaw('desired_position, COUNT(*) as aggregate')
            ->groupBy('desired_position')->pluck('aggregate', 'desired_position');
        $positionNew = $applicants->query()->where('status', $startingStatus)
            ->selectRaw('desired_position, COUNT(*) as aggregate')->groupBy('desired_position')->pluck('aggregate', 'desired_position');
        $positions = collect(config('application.options.positions'))->map(function ($label, $key) use ($positionTotals, $positionNew) {
            return ['key' => $key, 'label' => $label, 'total' => (int) $positionTotals->get($key, 0), 'new' => (int) $positionNew->get($key, 0)];
        })->filter(fn ($row) => $row['total'] > 0)->sortByDesc('total')->values();
        $unknownTotal = $counts->sum() - $positions->sum('total');
        if ($unknownTotal > 0) {
            $positions->push(['key' => 'unassigned', 'label' => 'Not specified / previous roles', 'total' => $unknownTotal, 'new' => $positionNew->except(array_keys(config('application.options.positions')))->sum()]);
        }
        $hoursTotals = $applicants->query()->selectRaw('weekly_availability, COUNT(*) as aggregate')
            ->groupBy('weekly_availability')->pluck('aggregate', 'weekly_availability');

        return view('admin.dashboard', [
            'metrics' => $metrics,
            'positionCounts' => $positions,
            'hoursTotals' => $hoursTotals,
            'nextApplicant' => $applicants->query()->where('status', $startingStatus)->oldest('created_at')->oldest('id')->first(),
            'queueStatusLabel' => $catalog->label($startingStatus),
            'newCount' => (int) $counts->get($startingStatus, 0),
            'recentApplicants' => $applicants->query()->latest('created_at')->limit(5)->get(),
            'statusLabels' => $catalog->labels(),
        ]);
    }

    public function logout(Request $request, ActivityLogger $activityLogger): RedirectResponse
    {
        $user = $request->user();

        if ($user) {
            $activityLogger->log(ActivityEvent::USER_LOGOUT, $user, $user, 'Logged out.');
        }

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('admin.login')->with('success', 'You have been signed out.');
    }
}
