<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Http\Requests\StoreUserRequest;
use App\Http\Requests\UpdateUserRequest;
use App\Http\Requests\UpdateUserStatusRequest;
use App\Models\User;
use App\Services\UserManagementService;
use App\Services\UserVisibilityService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\View\View;

class UserController extends Controller
{
    public function index(Request $request, UserVisibilityService $visibility): View
    {
        Gate::authorize('viewAny', User::class);

        /** @var User $actor */
        $actor = $request->user();
        $search = trim((is_string($request->query('search')) ? $request->query('search') : ''));
        $roleOptions = $visibility->visibleRoleOptionsFor($actor);
        $role = $this->validFilter((is_string($request->query('role')) ? $request->query('role') : ''), $roleOptions);
        $status = $this->validFilter((is_string($request->query('status')) ? $request->query('status') : ''), UserStatus::values());

        $users = $visibility->visibleUsersQuery($actor)
            ->when($search !== '', function ($query) use ($search): void {
                $like = '%'.addcslashes($search, '%_\\').'%';
                $query->where(function ($query) use ($like): void {
                    $query->where('name', 'like', $like)
                        ->orWhere('email', 'like', $like);
                });
            })
            ->when($role !== '', fn ($query) => $query->where('role', $role))
            ->when($status !== '', fn ($query) => $query->where('status', $status))
            ->latest('created_at')
            ->paginate(20)
            ->withQueryString();

        return view('admin.users.index', [
            'users' => $users,
            'search' => $search,
            'role' => $role,
            'status' => $status,
            'roleOptions' => $roleOptions,
            'roleLabels' => UserRole::labels(),
            'statusOptions' => UserStatus::values(),
            'statusLabels' => UserStatus::labels(),
            'canEditUser' => fn (User $user): bool => app(UserManagementService::class)->canManageTarget($request->user(), $user),
            'canDeleteUser' => fn (User $user): bool => app(UserManagementService::class)->canDeleteTarget($request->user(), $user),
        ]);
    }

    public function create(Request $request, UserVisibilityService $visibility): View
    {
        Gate::authorize('viewAny', User::class);

        /** @var User $actor */
        $actor = $request->user();

        return view('admin.users.create', [
            'roleOptions' => $visibility->manageableRoleOptionsFor($actor),
            'roleLabels' => UserRole::labels(),
            'statusOptions' => UserStatus::values(),
            'statusLabels' => UserStatus::labels(),
        ]);
    }

    public function store(StoreUserRequest $request, UserManagementService $users): RedirectResponse
    {
        $users->create($request->user(), $request->validated());

        return redirect()->route('admin.users.index')->with('success', 'User account created.');
    }

    public function edit(Request $request, User $user, UserManagementService $users, UserVisibilityService $visibility): View
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless($visibility->canViewTarget($actor, $user), 404);

        if (! $users->canManageTarget($request->user(), $user)) {
            throw new AuthorizationException('You are not authorized to edit this account.');
        }

        return view('admin.users.edit', [
            'user' => $user,
            'roleOptions' => $visibility->manageableRoleOptionsFor($actor),
            'roleLabels' => UserRole::labels(),
            'statusOptions' => UserStatus::values(),
            'statusLabels' => UserStatus::labels(),
            'canChangeIdentity' => ! $request->user()->is($user),
            'canChangeRoleStatus' => ! $request->user()->is($user),
        ]);
    }

    public function update(UpdateUserRequest $request, User $user, UserManagementService $users, UserVisibilityService $visibility): RedirectResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless($visibility->canViewTarget($actor, $user), 404);

        $users->update($request->user(), $user, $request->validated());

        return redirect()->route('admin.users.index')->with('success', 'User account updated.');
    }

    public function updateStatus(UpdateUserStatusRequest $request, User $user, UserManagementService $users, UserVisibilityService $visibility): RedirectResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless($visibility->canViewTarget($actor, $user), 404);

        $users->updateStatus($request->user(), $user, $request->validated('status'));

        return back()->with('success', 'User status updated.');
    }

    public function confirmDestroy(Request $request, User $user, UserManagementService $users, UserVisibilityService $visibility): View
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless($visibility->canViewTarget($actor, $user), 404);

        if (! $users->canDeleteTarget($request->user(), $user)) {
            throw new AuthorizationException('You are not authorized to delete this account.');
        }

        return view('admin.users.delete', ['user' => $user]);
    }

    public function destroy(Request $request, User $user, UserManagementService $users, UserVisibilityService $visibility): RedirectResponse
    {
        /** @var User $actor */
        $actor = $request->user();
        abort_unless($visibility->canViewTarget($actor, $user), 404);

        $users->delete($request->user(), $user);

        return redirect()->route('admin.users.index')->with('success', 'User account permanently deleted.');
    }

    private function validFilter(string $value, array $allowed): string
    {
        return $value !== '' && in_array($value, $allowed, true) ? $value : '';
    }
}
