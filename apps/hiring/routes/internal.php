<?php

use App\Http\Controllers\ApplicantController;
use App\Http\Controllers\ApplicantStatusController;
use App\Http\Controllers\ApplicantStatusSettingsController;
use App\Http\Controllers\EmailSettingsController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\WorkspaceController;
use App\Http\Middleware\DashboardActor;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Support\Facades\Route;

// The Applications tab of the internal team dashboard. Server to server only, with a shared token; the web server
// also blocks /internal/* from the internet. Same roles and limits as routes/web.php.
Route::prefix('internal/workspace')->middleware([DashboardActor::class, 'throttle:300,1', SubstituteBindings::class])->group(function () {
    Route::get('dashboard', [WorkspaceController::class, 'dashboard']);
    Route::get('applicants', [WorkspaceController::class, 'applicants']);
    Route::get('applicants/{referenceNumber}', [WorkspaceController::class, 'applicant']);
    Route::put('applicants/{referenceNumber}', [ApplicantController::class, 'update']);
    Route::get('applicants/{referenceNumber}/files/{attachment}', [ApplicantController::class, 'download']);
    Route::post('applicants/{referenceNumber}/notes', [ApplicantController::class, 'addNote']);
    Route::get('applicants/{referenceNumber}/status', [WorkspaceController::class, 'statusPreview']);
    Route::post('applicants/{referenceNumber}/status', [WorkspaceController::class, 'statusConfirm']);
    Route::post('applicants/{referenceNumber}/emails/{change}/retry', [ApplicantStatusController::class, 'retry']);
    Route::get('stages', [WorkspaceController::class, 'stages']);
    Route::post('stages', [ApplicantStatusSettingsController::class, 'store']);
    Route::put('stages/{definition}', [ApplicantStatusSettingsController::class, 'update']);
    Route::post('stages/{definition}/test', [ApplicantStatusSettingsController::class, 'test'])->middleware('throttle:3,1,stage-test');

    Route::middleware('role:developer,super_admin')->group(function () {
        Route::post('export', [ApplicantController::class, 'export']);
        Route::delete('applicants/{referenceNumber}', [ApplicantController::class, 'destroy']);
        Route::get('email', [WorkspaceController::class, 'email']);
        Route::put('email', [EmailSettingsController::class, 'update']);
        Route::post('email/test', [EmailSettingsController::class, 'test'])->middleware('throttle:3,1,email-test');
        Route::get('users', [WorkspaceController::class, 'users']);
        Route::post('users', [UserController::class, 'store']);
        Route::put('users/{user}', [UserController::class, 'update']);
        Route::delete('users/{user}', [UserController::class, 'destroy']);
        Route::get('activity', [WorkspaceController::class, 'activity']);
    });
});
