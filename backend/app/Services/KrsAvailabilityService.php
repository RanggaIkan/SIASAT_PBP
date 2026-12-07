<?php

namespace App\Services;

use App\Models\Semester;
use Carbon\CarbonImmutable;

class KrsAvailabilityService
{
    public const DEFAULT_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
    public const DEFAULT_START_TIME = '08:00';
    public const DEFAULT_END_TIME = '16:00';

    public function schedule(Semester $semester): array
    {
        return [
            'enrollment_days' => $semester->enrollment_days ?: self::DEFAULT_DAYS,
            'enrollment_daily_start_time' => $semester->enrollment_daily_start_time
                ? substr((string) $semester->enrollment_daily_start_time, 0, 5)
                : self::DEFAULT_START_TIME,
            'enrollment_daily_end_time' => $semester->enrollment_daily_end_time
                ? substr((string) $semester->enrollment_daily_end_time, 0, 5)
                : self::DEFAULT_END_TIME,
        ];
    }

    public function status(?Semester $semester, ?CarbonImmutable $now = null): array
    {
        if ($semester === null || ! $semester->is_active) {
            return ['is_open' => false, 'reason' => 'NO_ACTIVE_SEMESTER'];
        }

        if (! $semester->enrollment_start_at || ! $semester->enrollment_end_at) {
            return ['is_open' => false, 'reason' => 'NOT_CONFIGURED'];
        }

        $nowWib = ($now ?? CarbonImmutable::now('Asia/Jakarta'))->setTimezone('Asia/Jakarta');
        $startWib = $semester->enrollment_start_at->copy()->timezone('Asia/Jakarta');
        $endWib = $semester->enrollment_end_at->copy()->timezone('Asia/Jakarta');

        if ($nowWib->lt($startWib)) {
            return ['is_open' => false, 'reason' => 'BEFORE_PERIOD'];
        }

        if ($nowWib->gt($endWib)) {
            return ['is_open' => false, 'reason' => 'AFTER_PERIOD'];
        }

        $schedule = $this->schedule($semester);
        $dayName = $nowWib->format('l');
        if (! in_array($dayName, $schedule['enrollment_days'], true)) {
            return ['is_open' => false, 'reason' => 'DAY_CLOSED', ...$schedule];
        }

        $currentTime = $nowWib->format('H:i');
        if (
            $currentTime < $schedule['enrollment_daily_start_time']
            || $currentTime >= $schedule['enrollment_daily_end_time']
        ) {
            return ['is_open' => false, 'reason' => 'TIME_CLOSED', ...$schedule];
        }

        return ['is_open' => true, 'reason' => null, ...$schedule];
    }
}
