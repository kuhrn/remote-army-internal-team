<?php

namespace App\Http\Middleware;

use App\Services\OutgoingEmailSettings;
use Closure;
use Illuminate\Http\Request;

class ConfigureOutgoingEmail
{
    public function handle(Request $request, Closure $next)
    {
        app(OutgoingEmailSettings::class)->apply();
        return $next($request);
    }
}
