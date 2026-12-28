<?php

namespace App\Http\Requests;

use App\Enums\UserStatus;
use App\Models\User;
use App\Services\UserVisibilityService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateUserStatusRequest extends FormRequest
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
        return [
            'status' => ['required', Rule::enum(UserStatus::class)],
        ];
    }
}
