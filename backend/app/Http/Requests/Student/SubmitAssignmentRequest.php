<?php

namespace App\Http\Requests\Student;

use Illuminate\Foundation\Http\FormRequest;

class SubmitAssignmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null && $this->user()->role === 'student';
    }

    public function rules(): array
    {
        return [
            'drive_url' => [
                'required',
                'url',
                'max:2048',
                'regex:/^https:\/\/(drive\.google\.com|docs\.google\.com)(\/|$)/i',
            ],
        ];
    }
}
