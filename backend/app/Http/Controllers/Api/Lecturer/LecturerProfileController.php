<?php

namespace App\Http\Controllers\Api\Lecturer;

use App\Http\Controllers\Controller;
use App\Http\Requests\Lecturer\UpdateLecturerProfileRequest;
use App\Models\Lecturer;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LecturerProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $lecturer = $this->lecturerFor($request);
        $lecturer->loadMissing(['profile', 'facultyRecord']);

        return ApiResponse::success($this->profileData($lecturer), 'Profil dosen dimuat.');
    }

    public function update(UpdateLecturerProfileRequest $request): JsonResponse
    {
        $lecturer = $this->lecturerFor($request);
        $lecturer->profile()->updateOrCreate([], $request->validated());
        $lecturer->load('profile');

        return ApiResponse::success($this->profileData($lecturer), 'Profil dosen disimpan.');
    }

    private function lecturerFor(Request $request): Lecturer
    {
        $lecturer = $request->user()?->lecturer;
        if (! $lecturer) {
            ApiResponse::throwError('LECTURER_PROFILE_NOT_FOUND', 'Profil dosen tidak ditemukan.', 404);
        }

        return $lecturer;
    }

    private function profileData(Lecturer $lecturer): array
    {
        return [
            'name' => $lecturer->user->name,
            'lecturer_number' => $lecturer->lecturer_number,
            'faculty' => $lecturer->faculty,
            'email' => $lecturer->profile?->email,
            'bank_name' => $lecturer->profile?->bank_name,
            'bank_account_name' => $lecturer->profile?->bank_account_name,
            'bank_account_number' => $lecturer->profile?->bank_account_number,
        ];
    }
}
