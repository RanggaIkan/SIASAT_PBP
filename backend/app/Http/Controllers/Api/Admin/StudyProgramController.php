<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreStudyProgramRequest;
use App\Http\Requests\Admin\UpdateStudyProgramRequest;
use App\Models\StudyProgram;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class StudyProgramController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));
        $facultyId = $request->query('faculty_id');

        $programs = StudyProgram::with('faculty:id,name')
            ->withCount('students')
            ->when($facultyId, fn ($query) => $query->where('faculty_id', $facultyId))
            ->when($search !== '', function ($query) use ($search) {
                $query->where(function ($filtered) use ($search) {
                    $filtered->where('name', 'like', "%{$search}%")
                        ->orWhereHas('faculty', fn ($faculty) => $faculty->where('name', 'like', "%{$search}%"));
                });
            })
            ->orderBy('name')
            ->get();

        return ApiResponse::success($programs, 'Daftar program studi dimuat.');
    }

    public function store(StoreStudyProgramRequest $request): JsonResponse
    {
        $program = StudyProgram::create($request->validated())->load('faculty:id,name');

        return ApiResponse::success($program, 'Program studi ditambahkan.', 201);
    }

    public function update(UpdateStudyProgramRequest $request, int $programId): JsonResponse
    {
        $program = StudyProgram::findOrFail($programId);
        $program->update($request->validated());

        return ApiResponse::success($program->fresh('faculty:id,name'), 'Program studi diperbarui.');
    }

    public function destroy(int $programId): JsonResponse
    {
        $program = StudyProgram::findOrFail($programId);
        if ($program->students()->exists()) {
            ApiResponse::throwError(
                'MASTER_RECORD_IN_USE',
                'Program studi masih dipakai oleh mahasiswa.',
                409
            );
        }

        $program->delete();

        return ApiResponse::success(null, 'Program studi dihapus.');
    }
}
