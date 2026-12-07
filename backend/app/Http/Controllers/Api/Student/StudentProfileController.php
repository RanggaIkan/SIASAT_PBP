<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Http\Requests\Student\UpdateStudentProfileRequest;
use App\Models\Student;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StudentProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $student = $this->studentFor($request);
        $student->loadMissing(['profile', 'program']);

        return ApiResponse::success($this->profileData($student), 'Profil mahasiswa dimuat.');
    }

    public function update(UpdateStudentProfileRequest $request): JsonResponse
    {
        $student = $this->studentFor($request);
        $student->profile()->updateOrCreate([], $request->validated());
        $student->load('profile');

        return ApiResponse::success($this->profileData($student), 'Profil mahasiswa disimpan.');
    }

    private function studentFor(Request $request): Student
    {
        $student = $request->user()?->student;
        if (! $student) {
            ApiResponse::throwError('STUDENT_PROFILE_NOT_FOUND', 'Profil mahasiswa tidak ditemukan.', 404);
        }

        return $student;
    }

    private function profileData(Student $student): array
    {
        return [
            'name' => $student->user->name,
            'student_number' => $student->student_number,
            'study_program' => $student->study_program,
            'email' => $student->profile?->email,
            'bank_name' => $student->profile?->bank_name,
            'bank_account_name' => $student->profile?->bank_account_name,
            'bank_account_number' => $student->profile?->bank_account_number,
        ];
    }
}
