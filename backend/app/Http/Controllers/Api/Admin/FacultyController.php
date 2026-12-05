<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreFacultyRequest;
use App\Http\Requests\Admin\UpdateFacultyRequest;
use App\Models\Faculty;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FacultyController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $search = trim((string) $request->query('search', ''));

        $faculties = Faculty::query()
            ->withCount(['studyPrograms', 'lecturers'])
            ->when($search !== '', fn ($query) => $query->where('name', 'like', "%{$search}%"))
            ->orderBy('name')
            ->get();

        return ApiResponse::success($faculties, 'Daftar fakultas dimuat.');
    }

    public function store(StoreFacultyRequest $request): JsonResponse
    {
        $faculty = Faculty::create($request->validated());

        return ApiResponse::success($faculty, 'Fakultas ditambahkan.', 201);
    }

    public function update(UpdateFacultyRequest $request, int $facultyId): JsonResponse
    {
        $faculty = Faculty::findOrFail($facultyId);
        $faculty->update($request->validated());

        return ApiResponse::success($faculty->fresh(), 'Fakultas diperbarui.');
    }

    public function destroy(int $facultyId): JsonResponse
    {
        $faculty = Faculty::findOrFail($facultyId);
        if ($faculty->studyPrograms()->exists() || $faculty->lecturers()->exists()) {
            ApiResponse::throwError(
                'MASTER_RECORD_IN_USE',
                'Fakultas masih dipakai oleh program studi atau dosen.',
                409
            );
        }

        $faculty->delete();

        return ApiResponse::success(null, 'Fakultas dihapus.');
    }
}
