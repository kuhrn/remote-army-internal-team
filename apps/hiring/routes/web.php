<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\AccountController;
use App\Http\Controllers\ActivityLogController;
use App\Http\Controllers\ApplicantController;
use App\Http\Controllers\ApplicantStatusController;
use App\Http\Controllers\ApplicantStatusSettingsController;
use App\Http\Controllers\EmailSettingsController;
use App\Http\Controllers\ApplicationController;
use App\Http\Controllers\LandingController;
use App\Http\Controllers\PrivacyController;
use App\Http\Controllers\UserController;
use Illuminate\Support\Facades\Route;

Route::get('/', LandingController::class)->name('home');
Route::get('/apply', [ApplicationController::class, 'create'])->name('apply');
Route::post('/apply', [ApplicationController::class, 'store'])->name('apply.store');
Route::get('/thank-you', [ApplicationController::class, 'thankYou'])->name('thank-you');
Route::get('/privacy', PrivacyController::class)->name('privacy');

Route::get('/admin/login', [AdminController::class, 'login'])->name('admin.login');
Route::post('/admin/login', [AdminController::class, 'authenticate'])
    ->middleware('throttle:5,1')
    ->name('admin.authenticate');

Route::middleware(['active', 'auth'])->prefix('admin')->name('admin.')->group(function () {
    Route::get('/account/change-password', [AccountController::class, 'edit'])->name('account');
    Route::put('/account/change-password', [AccountController::class, 'updatePassword'])->name('account.password.update');

    Route::middleware('password.changed')->group(function () {
        Route::patch('/account/profile', [AccountController::class, 'updateProfile'])->name('account.profile.update');
        Route::get('/settings/statuses', [ApplicantStatusSettingsController::class, 'index'])->name('status-settings.index');
        Route::get('/settings/statuses/create', [ApplicantStatusSettingsController::class, 'create'])->name('status-settings.create');
        Route::post('/settings/statuses', [ApplicantStatusSettingsController::class, 'store'])->name('status-settings.store');
        Route::get('/settings/statuses/{definition}/edit', [ApplicantStatusSettingsController::class, 'edit'])->name('status-settings.edit');
        Route::put('/settings/statuses/{definition}', [ApplicantStatusSettingsController::class, 'update'])->name('status-settings.update');
        Route::post('/settings/statuses/{definition}/test', [ApplicantStatusSettingsController::class, 'test'])->middleware('throttle:3,1')->name('status-settings.test');
        Route::get('/dashboard', [AdminController::class, 'dashboard'])->name('dashboard');
        Route::get('/applications', [ApplicantController::class, 'index'])->name('applicants.index');

        Route::get('/applications/{referenceNumber}/attachments/{attachment}', [ApplicantController::class, 'download'])->name('applicants.attachments');
        Route::get('/applications/{referenceNumber}/edit', [ApplicantController::class, 'edit'])->name('applicants.edit');
        Route::put('/applications/{referenceNumber}', [ApplicantController::class, 'update'])->name('applicants.update');

        Route::middleware('role:developer,super_admin')->group(function () {
            Route::get('/applications/export', [ApplicantController::class, 'confirmExport'])->name('applicants.export.confirm');
            Route::post('/applications/export', [ApplicantController::class, 'export'])->name('applicants.export');
            Route::get('/applications/{referenceNumber}/delete', [ApplicantController::class, 'confirmDestroy'])->name('applicants.confirm-destroy');
            Route::delete('/applications/{referenceNumber}', [ApplicantController::class, 'destroy'])->name('applicants.destroy');
            Route::get('/settings/email', [EmailSettingsController::class, 'edit'])->name('email-settings.edit');
            Route::put('/settings/email', [EmailSettingsController::class, 'update'])->name('email-settings.update');
            Route::post('/settings/email/test', [EmailSettingsController::class, 'test'])->middleware('throttle:3,1')->name('email-settings.test');
            Route::get('/users', [UserController::class, 'index'])->name('users.index');
            Route::get('/users/create', [UserController::class, 'create'])->name('users.create');
            Route::post('/users', [UserController::class, 'store'])->name('users.store');
            Route::get('/users/{user}/edit', [UserController::class, 'edit'])->name('users.edit');
            Route::put('/users/{user}', [UserController::class, 'update'])->name('users.update');
            Route::patch('/users/{user}/status', [UserController::class, 'updateStatus'])->name('users.status');
            Route::get('/activity-logs', [ActivityLogController::class, 'index'])->name('activity.index');

            Route::middleware('role:developer,super_admin')->group(function () {
                Route::get('/users/{user}/delete', [UserController::class, 'confirmDestroy'])->name('users.confirm-destroy');
                Route::delete('/users/{user}', [UserController::class, 'destroy'])->name('users.destroy');
            });
        });

        Route::get('/applications/{referenceNumber}', [ApplicantController::class, 'show'])->name('applicants.show');
        Route::get('/applications/{referenceNumber}/status/confirm', [ApplicantStatusController::class, 'preview'])->name('applicants.status.preview');
        Route::get('/applications/{referenceNumber}/emails/{change}/confirm', [ApplicantStatusController::class, 'retryPreview'])->name('applicants.email.preview');
        Route::post('/applications/{referenceNumber}/emails/{change}/retry', [ApplicantStatusController::class, 'retry'])->name('applicants.email.retry');
        Route::patch('/applications/{referenceNumber}/status', [ApplicantStatusController::class, 'confirm'])->name('applicants.status');
        Route::post('/applications/{referenceNumber}/notes', [ApplicantController::class, 'addNote'])->name('applicants.notes');
    });

    Route::post('/logout', [AdminController::class, 'logout'])->name('logout');
});
