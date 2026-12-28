<?php

namespace App\Http\Controllers;

use App\Enums\ActivityEvent;
use App\Http\Requests\ChangePasswordRequest;
use App\Http\Requests\UpdateAccountRequest;
use App\Services\ActivityLogger;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\View\View;

class AccountController extends Controller
{
    public function edit(Request $request): View
    {
        return view('admin.account', ['user' => $request->user()]);
    }

    public function updateProfile(UpdateAccountRequest $request, ActivityLogger $activityLogger): RedirectResponse
    {
        $user = $request->user();
        $validated = $request->validated();

        if ($user->name !== $validated['name']) {
            $user->forceFill(['name' => $validated['name']])->save();
            $activityLogger->log(ActivityEvent::USER_UPDATED, $user, $user, 'Updated their account profile.', ['changed_fields' => ['name']]);
        }

        return back()->with('success', 'Account profile updated.');
    }

    public function updatePassword(ChangePasswordRequest $request, ActivityLogger $activityLogger): RedirectResponse
    {
        $user = $request->user();

        $user->forceFill([
            'password' => Hash::make($request->validated('password')),
            'must_change_password' => false,
        ])->save();
        $request->session()->regenerate();
        $activityLogger->log(ActivityEvent::USER_PASSWORD_CHANGED, $user, $user, 'Changed their account password.');

        return redirect()->route('admin.dashboard')->with('success', 'Password updated successfully.');
    }
}
