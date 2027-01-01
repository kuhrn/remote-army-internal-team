<?php

use App\Http\Controllers\ApplicationController;
use App\Http\Middleware\AnswerInJson;
use App\Http\Middleware\ConfigureOutgoingEmail;
use Illuminate\Support\Facades\Route;

// The public application form (src/careers in the repository's front-end). No login or session.
Route::prefix('form-api')->middleware(AnswerInJson::class)->group(function () {
    Route::get('form', [ApplicationController::class, 'form'])->middleware('throttle:120,1,form-read');
    Route::post('apply', [ApplicationController::class, 'store'])->middleware(['throttle:10,1,form-send', ConfigureOutgoingEmail::class])->name('form.store');
});
