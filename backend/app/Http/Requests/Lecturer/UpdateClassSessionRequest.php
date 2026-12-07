<?php

namespace App\Http\Requests\Lecturer;

use Illuminate\Validation\Validator;

class UpdateClassSessionRequest extends BaseLecturerRequest
{
    public function rules(): array
    {
        return [
            'session_date' => ['required', 'date'],
            'topic' => ['required', 'string', 'min:3', 'max:255'],
            'material_url' => ['nullable', 'url', 'regex:~^https?://~i', 'max:2048'],
            'remove_material' => ['sometimes', 'boolean'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            if ($this->boolean('remove_material') && $this->filled('material_url')) {
                $validator->errors()->add('material_url', 'Pilih tautan materi atau hapus materi, jangan keduanya.');
            }
        });
    }

    public function messages(): array
    {
        return [
            'session_date.required' => 'Tanggal pertemuan wajib diisi.',
            'session_date.date' => 'Format tanggal pertemuan tidak valid.',
            'topic.required' => 'Topik pertemuan wajib diisi.',
            'topic.min' => 'Topik pertemuan minimal 3 karakter.',
            'topic.max' => 'Topik pertemuan maksimal 255 karakter.',
            'material_url.url' => 'Tautan materi harus berupa URL yang valid.',
            'material_url.regex' => 'Tautan materi harus dimulai dengan http:// atau https://.',
            'material_url.max' => 'Tautan materi maksimal 2048 karakter.',
        ];
    }
}
