<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Http\Requests\Student\SubmitAssignmentRequest;
use App\Services\AssignmentService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AssignmentController extends Controller
{
    public function __construct(private readonly AssignmentService $assignmentService) {}

    public function index(Request $request): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->studentIndex($request->user()),
            'Daftar tugas berhasil dimuat.'
        );
    }

    public function submit(SubmitAssignmentRequest $request, int $assignmentId): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->submit($request->user(), $assignmentId, $request->validated('drive_url')),
            'Link proyek berhasil dikirim.'
        );
    }
}
