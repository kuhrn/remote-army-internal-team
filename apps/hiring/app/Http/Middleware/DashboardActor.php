<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Models\User;
use App\Services\OutgoingEmailSettings;
use Closure;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Session\ArraySessionHandler;
use Illuminate\Session\Store;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Lets the internal team dashboard use this app for a signed-in dashboard admin.
 *
 * Called server to server only: the shared token proves the caller is the dashboard, and the actor headers say
 * which admin is acting (the dashboard checked their login). From there the normal roles, policies and activity log
 * apply. The existing controllers answer with redirects and flash messages; those become JSON here.
 */
class DashboardActor
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = (string) config('services.dashboard.token');
        abort_if($token === '', 404);
        $request->headers->set('Accept', 'application/json');
        abort_unless(hash_equals($token, (string) $request->bearerToken()), 401);

        $user = $this->actor($request);
        abort_unless($user->isActive(), 403, 'Your hiring access is switched off. Ask another admin to turn it on in Hiring team.');
        Auth::setUser($user);

        // A session for this one request: the controllers flash their messages into it.
        $session = new Store('dashboard', new ArraySessionHandler(5));
        $request->setLaravelSession($session);
        app('redirect')->setSession($session);
        URL::forceRootUrl((string) config('app.url')); // links in exports use the public address, not the internal one
        URL::forceScheme(parse_url((string) config('app.url'), PHP_URL_SCHEME) ?: 'https');
        app(OutgoingEmailSettings::class)->apply();

        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store, private');

        return $response instanceof RedirectResponse ? $this->toJson($session) : $response;
    }

    private function actor(Request $request): User
    {
        $email = strtolower(trim((string) $request->header('X-Actor-Email')));
        abort_unless((bool) filter_var($email, FILTER_VALIDATE_EMAIL), 400, 'The dashboard did not say who is signed in.');
        if ($user = User::where('email', $email)->first()) {
            return $user;
        }
        // First visit: a hiring account under the same email. Its random password is unknown to everyone, so it works
        // only through the dashboard. The hiring app always needs one Developer, so the very first person gets that role.
        $hasDeveloper = User::where('role', UserRole::DEVELOPER->value)->where('status', UserStatus::ACTIVE->value)->exists();
        $name = trim(rawurldecode((string) $request->header('X-Actor-Name')));

        try {
            return User::create([
                'name' => mb_substr($name !== '' ? $name : $email, 0, 120), 'email' => $email,
                'password' => Hash::make(Str::random(64)), 'must_change_password' => true,
                'role' => $hasDeveloper ? UserRole::SUPER_ADMIN : UserRole::DEVELOPER, 'status' => UserStatus::ACTIVE,
            ]);
        } catch (UniqueConstraintViolationException) { // two first requests at once (two tabs): the other one made the account
            return User::where('email', $email)->firstOrFail();
        }
    }

    private function toJson(Store $session): Response
    {
        $errors = $session->get('errors')?->getBag('default');
        if ($errors?->any()) {
            return response()->json(['message' => $errors->first(), 'errors' => $errors->messages()], 422);
        }
        if ($test = $session->get('status_test_result')) {
            return response()->json(['ok' => $test['outcome'] === 'sent', 'message' => $test['message']]);
        }

        return response()->json(['ok' => true, 'message' => $session->get('success') ?? $session->get('info') ?? 'Saved.', 'attention' => ! $session->has('success')]);
    }
}
