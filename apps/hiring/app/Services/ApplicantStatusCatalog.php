<?php

namespace App\Services;

use App\Enums\ApplicantStatus;
use App\Models\ApplicantStatusDefinition;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Schema;

class ApplicantStatusCatalog
{
    public const TONES = [
        'amber' => ['name' => 'Amber', 'foreground' => '#77510e', 'background' => '#fff5df'],
        'red' => ['name' => 'Rose', 'foreground' => '#913c3c', 'background' => '#fff0f0'],
        'blue' => ['name' => 'Blue', 'foreground' => '#285c85', 'background' => '#e8f2fa'],
        'green' => ['name' => 'Green', 'foreground' => '#17613e', 'background' => '#dcf3e6'],
        'purple' => ['name' => 'Purple', 'foreground' => '#645087', 'background' => '#f0ebf8'],
        'olive' => ['name' => 'Olive', 'foreground' => '#4b5524', 'background' => '#edf0e3'],
        'gray' => ['name' => 'Gray', 'foreground' => '#4e5851', 'background' => '#eef2ef'],
    ];

    private ?Collection $definitions = null;

    public function all(): Collection
    {
        return $this->definitions ??= Schema::hasTable('applicant_status_definitions')
            ? ApplicantStatusDefinition::orderBy('sort_order')->orderBy('id')->get()->keyBy('key')
            : collect(config('applicant_statuses'))->map(fn ($row) => new ApplicantStatusDefinition($row))->keyBy('key');
    }

    public function active(): Collection
    {
        return $this->all()->filter(fn ($status) => $status->enabled);
    }

    public function values(): array
    {
        return $this->active()->keys()->all();
    }

    public function labels(): array
    {
        return array_replace(ApplicantStatus::labels(), $this->all()->pluck('label', 'key')->all());
    }

    public function label(string $key): string
    {
        return $this->labels()[$key] ?? $key;
    }

    public function defaultKey(): string
    {
        return $this->active()->first(fn ($status) => $status->is_default)?->key ?? $this->active()->first()?->key ?? 'reviewing';
    }

    public function presentation(string $key): array
    {
        $status = $this->all()->get($key);
        return [
            'label' => $this->label($key),
            'tone' => $status?->tone ?? 'gray',
            'heading' => $status?->email_heading ?? 'Remote Army PH',
            'footer' => $status?->email_footer ?? '',
        ];
    }
}
