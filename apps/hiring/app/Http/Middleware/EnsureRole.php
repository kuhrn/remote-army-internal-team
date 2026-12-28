<?php

namespace App\Http\Middleware;

use App\Enums\UserRole;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureRole
{
    public function handle(Request $request, Closure $next, string ...$roles): Response
    {
        $role = $request->user()?->role;
        $roleValue = $role instanceof UserRole ? $role->value : (string) $role;

        abort_unless(in_array($roleValue, $roles, true), 403);

        return $next($request);
    }
}
