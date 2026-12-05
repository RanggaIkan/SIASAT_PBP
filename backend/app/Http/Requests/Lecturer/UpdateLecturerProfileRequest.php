<?php

namespace App\Http\Requests\Lecturer;

use Illuminate\Foundation\Http\FormRequest;

class UpdateLecturerProfileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->role === 'lecturer';
    }

    public function rules(): array
    {
        return [
            'email' => ['nullable', 'email:rfc', 'max:254'],
            'bank_name' => ['nullable', 'string', 'max:80', 'required_with:bank_account_name,bank_account_number'],
            'bank_account_name' => ['nullable', 'string', 'max:120', 'required_with:bank_name,bank_account_number'],
            'bank_account_number' => ['nullable', 'string', 'regex:/^\\d{6,30}$/', 'required_with:bank_name,bank_account_name'],
        ];
    }
}
