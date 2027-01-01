<?php

return [
    // Shared secret for the internal team dashboard's Applications page. Empty = the summary is switched off.
    'dashboard' => ['token' => env('DASHBOARD_API_TOKEN', '')],
];
