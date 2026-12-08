<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Assignment extends Model
{
    use HasFactory;

    protected $hidden = ['attachment_storage_file_id'];

    protected $fillable = [
        'course_class_id',
        'assessment_component_id',
        'title',
        'description',
        'due_at',
        'attachment_storage_file_id',
        'attachment_file_name',
        'attachment_file_mime_type',
        'attachment_file_size',
    ];

    protected function casts(): array
    {
        return ['due_at' => 'datetime'];
    }

    public function courseClass(): BelongsTo
    {
        return $this->belongsTo(CourseClass::class);
    }

    public function assessmentComponent(): BelongsTo
    {
        return $this->belongsTo(AssessmentComponent::class);
    }

    public function fileDrafts(): HasMany
    {
        return $this->hasMany(AssignmentFileDraft::class);
    }

    public function submissions(): HasMany
    {
        return $this->hasMany(AssignmentSubmission::class);
    }
}
