<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GradeScaleRange extends Model
{
    use HasFactory;

    protected $fillable = ['course_class_id', 'grade_letter', 'min_score', 'grade_point'];

    protected function casts(): array
    {
        return ['min_score' => 'float', 'grade_point' => 'float'];
    }

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class);
    }
}
