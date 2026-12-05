<?php

namespace App\Http\Requests\Lecturer;

class UpdateClassGradingSetupRequest extends BaseLecturerRequest
{
    public function rules(): array
    {
        return [
            'assessment_components' => ['required', 'array', 'min:1', 'max:20'],
            'assessment_components.*.name' => ['required', 'string', 'max:120'],
            'assessment_components.*.weight' => ['required', 'numeric', 'gt:0', 'lte:100'],
            'assessment_components.*.id' => ['nullable', 'integer'],
            'grading_scale' => ['required', 'array', 'size:7'],
            'grading_scale.*.grade_letter' => ['required', 'string', 'in:A,AB,B,BC,C,D,E'],
            'grading_scale.*.min_score' => ['required', 'numeric', 'min:0', 'max:100'],
        ];
    }
}
