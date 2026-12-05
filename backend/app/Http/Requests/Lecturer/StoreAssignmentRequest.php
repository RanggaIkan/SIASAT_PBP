<?php

namespace App\Http\Requests\Lecturer;

class StoreAssignmentRequest extends BaseLecturerRequest
{
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:180'],
            'description' => ['nullable', 'string', 'max:5000'],
            'due_at' => ['required', 'date', 'after:now'],
            'assessment_component_id' => ['nullable', 'integer'],
        ];
    }
}
