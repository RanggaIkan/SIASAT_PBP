<?php

namespace App\Http\Requests\Student;

use App\Services\AssignmentUploadPolicy;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class BeginAssignmentUploadRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null && $this->user()->role === 'student';
    }

    public function rules(): array
    {
        $allowedMimes = [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-powerpoint',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'image/jpeg',
            'image/png',
            'image/webp',
            'video/mp4',
        ];

        return [
            'file_name' => ['required', 'string', 'max:255'],
            'mime_type' => ['required', 'string', 'max:120', Rule::in($allowedMimes)],
            'size' => ['required', 'integer', 'min:1', 'max:524288000'],
        ];
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('file_name'))) {
            $this->merge(['file_name' => basename($this->input('file_name'))]);
        }
    }
}
