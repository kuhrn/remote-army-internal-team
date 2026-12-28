<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

class ReferenceNumberGenerator
{
    public function next(): string
    {
        $year = (int) now()->format('Y');

        DB::table('application_sequences')->insertOrIgnore([
            'year' => $year,
            'next_number' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $sequence = DB::table('application_sequences')
            ->where('year', $year)
            ->lockForUpdate()
            ->first();

        $number = (int) $sequence->next_number;

        DB::table('application_sequences')
            ->where('year', $year)
            ->update([
                'next_number' => $number + 1,
                'updated_at' => now(),
            ]);

        return sprintf('RA-%d-%05d', $year, $number);
    }
}
