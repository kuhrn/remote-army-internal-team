<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

class ApplicantAttachments
{
    public const FIELDS = ['internet_speed', 'resume', 'portfolio'];

    public function store(Request $request): array
    {
        $stored = [];
        try {
            foreach (self::FIELDS as $field) {
                if ($request->hasFile($field)) {
                    $file = $request->file($field);
                    $stored[$field] = [
                        'path' => $file->store('applications/'.Str::uuid(), 'local'),
                        'name' => Str::limit(preg_replace('/[\x00-\x1F\x7F]/u', '', basename(str_replace('\\', '/', $file->getClientOriginalName()))), 180, ''),
                        'size' => $file->getSize(),
                        'mime' => $file->getMimeType(),
                    ];
                }
            }
        } catch (Throwable $exception) {
            $this->delete($stored);
            throw $exception;
        }

        return $stored;
    }

    public function delete(array $attachments): void
    {
        foreach ($attachments as $attachment) {
            if (! empty($attachment['path'])) {
                Storage::disk('local')->delete($attachment['path']);
            }
        }
    }
}
