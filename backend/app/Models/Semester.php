<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Semester extends Model
{
    use HasFactory;

    protected $fillable = [
        'code',
        'name',
        'is_active',
        'enrollment_start_at',
        'enrollment_end_at',
        'enrollment_days',
        'enrollment_daily_start_time',
        'enrollment_daily_end_time',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'enrollment_start_at' => 'datetime',
            'enrollment_end_at' => 'datetime',
            'enrollment_days' => 'array',
        ];
    }

    public function courseClasses(): HasMany
    {
        return $this->hasMany(CourseClass::class);
    }

    public function studyPlans(): HasMany
    {
        return $this->hasMany(StudyPlan::class);
    }

    public function availableClasses(): BelongsToMany
    {
        return $this->belongsToMany(CourseClass::class, 'semester_available_classes')
            ->withTimestamps();
    }
}
