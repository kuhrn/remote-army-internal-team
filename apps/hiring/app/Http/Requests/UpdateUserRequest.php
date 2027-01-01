<?php

namespace App\Http\Requests;

use App\Enums\UserRole;
use App\Enums\UserStatus;
use App\Models\User;
use App\Services\UserVisibilityService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        $actor = $this->user();
        $target = $this->route('user');

        return ($actor?->canManageUsers() ?? false)
            && ! ($actor instanceof User
                && $target instanceof User
                && ! app(UserVisibilityService::class)->canViewTarget($actor, $target));
    }

    protected function failedAuthorization(): void
    {
        $actor = $this->user();
        $target = $this->route('user');

        if ($actor instanceof User && $target instanceof User
            && ! app(UserVisibilityService::class)->canViewTarget($actor, $target)
            && $actor->isSuperAdmin()
            && $target->isDeveloper()) {
            abort(404);
        }

        throw new AuthorizationException;
    }

    public function rules(): array
    {
        $user = $this->route('user');

        return [
            'name' => ['required', 'string', 'max:120'],
            'email' => [
                'required',
                'email',
                'max:160',
                Rule::unique(User::class, 'email')->ignore($user instanceof User ? $user->id : null),
            ],
            'role' => ['required', Rule::enum(UserRole::class)],
            'status' => ['required', Rule::enum(UserStatus::class)],
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'email' => strtolower(trim((string) $this->input('email'))),
        ]);
    }
}
