<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

/** Errors on these addresses are JSON too, whatever the browser asked for. */
class AnswerInJson
{
    public function handle(Request $request, Closure $next)
    {
        $request->headers->set('Accept', 'application/json');

        return $next($request);
    }
}
