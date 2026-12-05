<?php

namespace App\Http\Requests\Admin;

use App\Models\StudyProgram;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateStudyProgramRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $program = StudyProgram::findOrFail($this->route('programId'));

        return [
            'faculty_id' => ['required', 'integer', 'exists:faculties,id'],
            'name' => [
                'required', 'string', 'max:120',
                Rule::unique('study_programs', 'name')
                    ->where('faculty_id', $this->input('faculty_id'))
                    ->ignore($program->id),
            ],
        ];
    }
}
