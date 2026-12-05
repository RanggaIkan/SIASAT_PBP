<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Http\Requests\Student\ChangeStudentPasswordRequest;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class StudentPasswordController extends Controller
{
    public function update(ChangeStudentPasswordRequest $request): JsonResponse
    {
        $request->user()->update([
            'password' => $request->validated('password'),
        ]);

        return ApiResponse::success(null, 'Kata sandi berhasil diubah.');
    }
}
