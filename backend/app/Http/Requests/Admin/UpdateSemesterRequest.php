<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdateSemesterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $semesterId = (int) $this->route('semesterId');

        return [
            'code' => ['required', 'string', 'max:20', Rule::unique('semesters', 'code')->ignore($semesterId)],
            'name' => ['required', 'string', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
            'enrollment_start_at' => ['sometimes', 'nullable', 'date'],
            'enrollment_end_at' => ['sometimes', 'nullable', 'date', 'after:enrollment_start_at'],
            'enrollment_days' => ['sometimes', 'array', 'min:1'],
            'enrollment_days.*' => ['string', 'distinct', 'in:Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday'],
            'enrollment_daily_start_time' => ['sometimes', 'required_with:enrollment_daily_end_time', 'date_format:H:i'],
            'enrollment_daily_end_time' => ['sometimes', 'required_with:enrollment_daily_start_time', 'date_format:H:i'],
            'open_class_ids' => ['sometimes', 'array'],
            'open_class_ids.*' => [
                'integer',
                Rule::exists('course_classes', 'id')->where(fn ($query) => $query->where('semester_id', $semesterId)),
            ],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $start = $this->input('enrollment_daily_start_time', '08:00');
            $end = $this->input('enrollment_daily_end_time', '16:00');

            if ($start && $end && $end <= $start) {
                $validator->errors()->add('enrollment_daily_end_time', 'Jam tutup KST harus setelah jam buka.');
            }
        });
    }
}
