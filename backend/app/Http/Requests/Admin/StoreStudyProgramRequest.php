<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreStudyProgramRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'faculty_id' => ['required', 'integer', 'exists:faculties,id'],
            'name' => [
                'required', 'string', 'max:120',
                Rule::unique('study_programs', 'name')->where('faculty_id', $this->input('faculty_id')),
            ],
        ];
    }
}
