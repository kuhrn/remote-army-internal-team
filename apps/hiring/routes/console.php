<?php

use Illuminate\Support\Facades\Artisan;

Artisan::command('demo:about', function () {
    $this->comment('Remote Army PH demo is ready.');
})->purpose('Show the demo application status');
