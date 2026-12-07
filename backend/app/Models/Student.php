<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Student extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'student_number',
        'study_program_id',
        'cohort_year',
        'max_credits',
    ];

    protected $appends = ['study_program'];

    protected function casts(): array
    {
        return [
            'cohort_year' => 'integer',
            'max_credits' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function program(): BelongsTo
    {
        return $this->belongsTo(StudyProgram::class, 'study_program_id');
    }

    public function getStudyProgramAttribute(): ?string
    {
        if ($this->relationLoaded('program')) {
            return $this->getRelation('program')?->name;
        }

        return $this->program()->value('name');
    }

    public function studyPlans(): HasMany
    {
        return $this->hasMany(StudyPlan::class);
    }

    public function attendances(): HasMany
    {
        return $this->hasMany(Attendance::class);
    }

    public function assignmentSubmissions(): HasMany
    {
        return $this->hasMany(AssignmentSubmission::class);
    }

    public function profile(): HasOne
    {
        return $this->hasOne(StudentProfile::class);
    }
}
