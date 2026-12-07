<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Lecturer extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'lecturer_number',
        'faculty_id',
    ];

    protected $appends = ['faculty'];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function courseClasses(): HasMany
    {
        return $this->hasMany(CourseClass::class);
    }

    public function facultyRecord(): BelongsTo
    {
        return $this->belongsTo(Faculty::class, 'faculty_id');
    }

    public function getFacultyAttribute(): ?string
    {
        if ($this->relationLoaded('facultyRecord')) {
            return $this->getRelation('facultyRecord')?->name;
        }

        return $this->facultyRecord()->value('name');
    }

    public function profile(): HasOne
    {
        return $this->hasOne(LecturerProfile::class);
    }
}
