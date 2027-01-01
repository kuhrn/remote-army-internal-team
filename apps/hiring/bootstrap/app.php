<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Support\Facades\Route;
use App\Http\Middleware\EnsurePasswordChanged;
use App\Http\Middleware\EnsureRole;
use App\Http\Middleware\EnsureUserIsActive;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        then: function (): void {
            Route::group([], base_path('routes/internal.php'));
            Route::group([], base_path('routes/form.php'));
        },
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Dokploy terminates TLS upstream. Trust only the immediate proxy address
        // by default; override TRUSTED_PROXIES explicitly when the topology requires it.
        $middleware->trustProxies(at: env('TRUSTED_PROXIES', 'REMOTE_ADDR'));
        $middleware->web(append: [\App\Http\Middleware\ConfigureOutgoingEmail::class]);
        $middleware->redirectGuestsTo(fn () => route('admin.login'));
        $middleware->alias([
            'active' => EnsureUserIsActive::class,
            'password.changed' => EnsurePasswordChanged::class,
            'role' => EnsureRole::class,
        ]);
        $middleware->prependToPriorityList(
            \Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests::class,
            EnsureUserIsActive::class,
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontFlash(['password', 'password_confirmation', 'current_password', 'temporary_password', 'temporary_password_confirmation']);
    })->create();
