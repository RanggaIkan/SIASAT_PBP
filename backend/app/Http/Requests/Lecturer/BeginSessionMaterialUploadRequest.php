<?php

namespace App\Http\Requests\Lecturer;

use Illuminate\Validation\Rule;

class BeginSessionMaterialUploadRequest extends BaseLecturerRequest
{
    public function rules(): array
    {
        return [
            'file_name' => ['required', 'string', 'max:255'],
            'mime_type' => ['required', 'string', 'max:120', Rule::in([
                'application/pdf',
                'application/msword',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                'application/vnd.ms-powerpoint',
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                'image/jpeg',
                'image/png',
                'image/webp',
                'video/mp4',
            ])],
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
