<?php

namespace App\Http\Controllers\Api\Lecturer;

use App\Http\Controllers\Controller;
use App\Http\Requests\Lecturer\GradeAssignmentSubmissionRequest;
use App\Http\Requests\Lecturer\StoreAssignmentRequest;
use App\Http\Requests\Lecturer\UpdateAssignmentRequest;
use App\Services\AssignmentService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AssignmentController extends Controller
{
    public function __construct(private readonly AssignmentService $assignmentService) {}

    public function lecturerIndex(Request $request, int $classId): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->lecturerIndex($request->user(), $classId),
            'Daftar tugas kelas berhasil dimuat.'
        );
    }

    public function studentIndex(Request $request): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->studentIndex($request->user()),
            'Daftar tugas berhasil dimuat.'
        );
    }

    public function store(StoreAssignmentRequest $request, int $classId): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->create($request->user(), $classId, $request->validated()),
            'Tugas berhasil dibuat.',
            201
        );
    }

    public function update(UpdateAssignmentRequest $request, int $assignmentId): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->update($request->user(), $assignmentId, $request->validated()),
            'Tugas berhasil diperbarui.'
        );
    }

    public function grade(GradeAssignmentSubmissionRequest $request, int $submissionId): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->grade($request->user(), $submissionId, $request->validated()),
            'Nilai tugas berhasil disimpan.'
        );
    }

    public function destroy(Request $request, int $assignmentId): JsonResponse
    {
        $this->assignmentService->delete($request->user(), $assignmentId);

        return ApiResponse::success(null, 'Tugas berhasil dihapus.');
    }
}
