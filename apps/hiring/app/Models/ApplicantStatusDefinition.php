<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ApplicantStatusDefinition extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['enabled' => 'boolean', 'is_default' => 'boolean'];
    }
}
