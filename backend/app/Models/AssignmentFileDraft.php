<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AssignmentFileDraft extends Model
{
    public $timestamps = false;

    protected $fillable = ['assignment_id', 'student_id', 'storage_file_id', 'file_name', 'file_mime_type', 'file_size'];

    protected $hidden = ['storage_file_id', 'student_id'];
}
