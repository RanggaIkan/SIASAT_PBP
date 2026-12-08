<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\AssessmentComponent;
use App\Models\AssessmentScore;
use App\Models\CourseClass;
use App\Models\Grade;
use App\Models\StudyPlanItem;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\DB;

class AssignmentService
{
    public function __construct(private readonly GoogleDriveStorageService $driveStorage) {}

    public function lecturerIndex(User $user, int $classId): array
    {
        $courseClass = $this->findClassAndAuthorize($user, $classId);
        $this->ensureActiveSemester($courseClass);

        return [
            'course_class' => $courseClass,
            'assessment_components' => AssessmentComponent::query()
                ->where('course_class_id', $courseClass->id)
                ->with('assignment:id,assessment_component_id,title')
                ->orderBy('position')
                ->get(['id', 'course_class_id', 'name', 'weight', 'position'])
                ->map(fn (AssessmentComponent $component) => [
                    'id' => $component->id,
                    'name' => $component->name,
                    'weight' => (float) $component->weight,
                    'assignment_id' => $component->assignment?->id,
                    'assignment_title' => $component->assignment?->title,
                ])->all(),
            'assignments' => Assignment::query()
                ->with(['submissions.student.user'])
                ->where('course_class_id', $courseClass->id)
                ->orderBy('due_at')
                ->get(),
        ];
    }

    public function create(User $user, int $classId, array $data): Assignment
    {
        $courseClass = $this->findClassAndAuthorize($user, $classId);
        $this->ensureActiveSemester($courseClass);

        return DB::transaction(function () use ($courseClass, $data) {
            $components = AssessmentComponent::query()
                ->where('course_class_id', $courseClass->id)
                ->lockForUpdate()
                ->orderBy('position')
                ->get();

            // Seed the standard composition so a class without a saved setup can
            // still see its new task alongside the usual grading components.
            if ($components->isEmpty()) {
                foreach (GradeTranscriptService::DEFAULT_COMPONENTS as $position => $component) {
                    $components->push(AssessmentComponent::query()->create([
                        'course_class_id' => $courseClass->id,
                        ...$component,
                        'position' => $position,
                    ]));
                }
                $components = AssessmentComponent::query()
                    ->where('course_class_id', $courseClass->id)
                    ->lockForUpdate()
                    ->orderBy('position')
                    ->get();
            }

            if ($components->count() >= 20) {
                ApiResponse::throwError('ASSESSMENT_COMPONENT_LIMIT', 'Kelas sudah memiliki batas 20 komponen penilaian.', 422);
            }

            $component = AssessmentComponent::query()->create([
                'course_class_id' => $courseClass->id,
                'name' => mb_substr(trim($data['title']), 0, 120),
                'weight' => 0,
                'position' => ((int) $components->max('position')) + 1,
            ]);

            return $courseClass->assignments()->create([
                ...$data,
                'assessment_component_id' => $component->id,
            ]);
        });
    }

    public function update(User $user, int $assignmentId, array $data): Assignment
    {
        $assignment = Assignment::query()->find($assignmentId);
        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan.', 404);
        }

        $this->findClassAndAuthorize($user, (int) $assignment->course_class_id);

        DB::transaction(function () use ($assignment, $data) {
            $componentId = $data['assessment_component_id'] ?? null;
            if (array_key_exists('assessment_component_id', $data) && (int) ($componentId ?? 0) !== (int) ($assignment->assessment_component_id ?? 0)) {
                if ($assignment->submissions()->whereNotNull('score')->exists()) {
                    ApiResponse::throwError('ASSIGNMENT_COMPONENT_LOCKED', 'Komponen tidak dapat diganti setelah tugas memiliki nilai. Ubah bobot atau nilainya melalui Penilaian Kelas.', 409);
                }
                $this->validateComponentSelection($assignment->courseClass, $componentId, (int) $assignment->id);
            }

            $assignment->update($data);
            if (array_key_exists('title', $data) && $assignment->assessment_component_id) {
                AssessmentComponent::query()
                    ->whereKey($assignment->assessment_component_id)
                    ->whereDoesntHave('scores')
                    ->update(['name' => mb_substr(trim($data['title']), 0, 120)]);
            }
        });

        return $assignment->fresh();
    }

    public function delete(User $user, int $assignmentId): void
    {
        $assignment = Assignment::query()->find($assignmentId);
        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan.', 404);
        }

        $this->findClassAndAuthorize($user, (int) $assignment->course_class_id);
        $fileIds = $assignment->submissions()->whereNotNull('storage_file_id')->pluck('storage_file_id')
            ->concat($assignment->fileDrafts()->pluck('storage_file_id'))
            ->when($assignment->attachment_storage_file_id, fn ($ids) => $ids->push($assignment->attachment_storage_file_id));
        $assignment->delete();
        foreach ($fileIds as $fileId) {
            try {
                $this->driveStorage->delete($fileId);
            } catch (\Throwable $exception) {
                report($exception);
            }
        }
    }

    public function grade(User $user, int $submissionId, array $data): AssignmentSubmission
    {
        $submission = AssignmentSubmission::query()
            ->with('assignment')
            ->find($submissionId);

        if (! $submission) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Pengumpulan tugas tidak ditemukan.', 404);
        }

        $this->findClassAndAuthorize($user, (int) $submission->assignment->course_class_id);

        return DB::transaction(function () use ($user, $submission, $data) {
            $assignment = $submission->assignment;
            $componentId = $assignment->assessment_component_id;
            $studyPlanItem = null;
            if ($componentId) {
                $studyPlanItem = StudyPlanItem::query()
                    ->where('course_class_id', $assignment->course_class_id)
                    ->whereHas('studyPlan', fn ($query) => $query
                        ->where('student_id', $submission->student_id)
                        ->where('status', 'confirmed'))
                    ->lockForUpdate()
                    ->first();

                if (! $studyPlanItem) {
                    ApiResponse::throwError('ASSIGNMENT_COMPONENT_SYNC_FAILED', 'Pengumpulan ini tidak lagi memiliki KST terkonfirmasi pada kelasnya.', 409);
                }

                if (Grade::query()->where('study_plan_item_id', $studyPlanItem->id)->where('is_published', true)->exists()) {
                    ApiResponse::throwError('PUBLISHED_GRADE_LOCKED', 'Nilai akhir sudah dipublikasikan. Revisi komponen dilakukan melalui Penilaian Kelas.', 409);
                }
            }

            $submission->update([
                'score' => $data['score'],
                'feedback' => $data['feedback'] ?? null,
                'graded_by' => $user->id,
                'graded_at' => now(),
            ]);

            if ($componentId && $studyPlanItem) {
                AssessmentScore::query()->updateOrCreate(
                    ['assessment_component_id' => $componentId, 'study_plan_item_id' => $studyPlanItem->id],
                    ['score' => round((float) $data['score'], 2), 'updated_by' => $user->id]
                );
            }

            return $submission->fresh();
        });
    }

    public function studentIndex(User $user): array
    {
        $student = $user->student;
        if (! $student) {
            ApiResponse::throwError('FORBIDDEN_ROLE', 'Profil mahasiswa tidak ditemukan.', 403);
        }

        return Assignment::query()
            ->with([
                'courseClass.course',
                'courseClass.lecturer.user',
                'courseClass.semester',
                'fileDrafts' => fn ($query) => $query->where('student_id', $student->id),
                'submissions' => fn ($query) => $query->where('student_id', $student->id),
            ])
            ->whereHas('courseClass.studyPlanItems.studyPlan', fn ($query) => $query
                ->where('student_id', $student->id)
                ->where('status', 'confirmed'))
            ->whereHas('courseClass.semester', fn ($query) => $query->where('is_active', true))
            ->orderBy('due_at')
            ->get()
            ->all();
    }

    public function assertStudentCanSubmit(User $user, int $assignmentId): Assignment
    {
        $student = $user->student;
        if (! $student) {
            ApiResponse::throwError('FORBIDDEN_ROLE', 'Profil mahasiswa tidak ditemukan.', 403);
        }

        $assignment = Assignment::query()
            ->whereHas('courseClass.studyPlanItems.studyPlan', fn ($query) => $query
                ->where('student_id', $student->id)
                ->where('status', 'confirmed'))
            ->whereHas('courseClass.semester', fn ($query) => $query->where('is_active', true))
            ->find($assignmentId);

        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan untuk KST Anda.', 404);
        }

        if (now()->greaterThan($assignment->due_at)) {
            ApiResponse::throwError('ASSIGNMENT_DEADLINE_PASSED', 'Tenggat tugas sudah lewat.', 422);
        }

        return $assignment;
    }

    public function submit(User $user, int $assignmentId, string $driveUrl): Assignment
    {
        $assignment = $this->assertStudentCanSubmit($user, $assignmentId);
        $student = $user->student;

        return $this->saveSubmission($assignment, $student, ['drive_url' => $driveUrl]);
    }

    public function submitFile(User $user, int $assignmentId, array $file): Assignment
    {
        $assignment = $this->assertStudentCanSubmit($user, $assignmentId);
        $student = $user->student;

        return $this->saveSubmission($assignment, $student, [
            'drive_url' => null,
            'storage_file_id' => $file['id'],
            'file_name' => $file['name'],
            'file_mime_type' => $file['mime_type'],
            'file_size' => $file['size'],
        ]);
    }

    public function submissionFileFor(User $user, int $submissionId): AssignmentSubmission
    {
        $query = AssignmentSubmission::query()->with('assignment')->whereKey($submissionId);

        if ($user->role === 'student') {
            $studentId = $user->student?->id;
            if (! $studentId) {
                ApiResponse::throwError('FORBIDDEN_ROLE', 'Profil mahasiswa tidak ditemukan.', 403);
            }
            $query->where('student_id', $studentId)
                ->whereHas('assignment.courseClass.studyPlanItems.studyPlan', fn ($builder) => $builder
                    ->where('student_id', $studentId)
                    ->where('status', 'confirmed'));
        } elseif ($user->role === 'lecturer') {
            $lecturerId = $user->lecturer?->id;
            if (! $lecturerId) {
                ApiResponse::throwError('FORBIDDEN_ROLE', 'Profil dosen tidak ditemukan.', 403);
            }
            $query->whereHas('assignment.courseClass', fn ($builder) => $builder
                ->where('lecturer_id', $lecturerId));
        } else {
            ApiResponse::throwError('FORBIDDEN_ROLE', 'Peran ini tidak dapat membuka berkas tugas.', 403);
        }

        $submission = $query->first();
        if (! $submission) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Pengumpulan tidak ditemukan atau Anda tidak memiliki akses.', 404);
        }

        return $submission;
    }

    public function authorizeLecturerAssignment(User $user, int $assignmentId): Assignment
    {
        $assignment = Assignment::query()->with('courseClass.semester')->find($assignmentId);
        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan.', 404);
        }

        $courseClass = $this->findClassAndAuthorize($user, (int) $assignment->course_class_id);
        $this->ensureActiveSemester($courseClass);

        return $assignment;
    }

    public function assignmentAttachmentFor(User $user, int $assignmentId): Assignment
    {
        if ($user->role === 'lecturer') {
            return $this->authorizeLecturerAssignment($user, $assignmentId);
        }

        $studentId = $user->student?->id;
        if ($user->role !== 'student' || ! $studentId) {
            ApiResponse::throwError('FORBIDDEN_ROLE', 'Peran ini tidak dapat membuka lampiran tugas.', 403);
        }

        $assignment = Assignment::query()
            ->with('courseClass')
            ->whereHas('courseClass.studyPlanItems.studyPlan', fn ($query) => $query
                ->where('student_id', $studentId)
                ->where('status', 'confirmed'))
            ->whereHas('courseClass.semester', fn ($query) => $query->where('is_active', true))
            ->find($assignmentId);
        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan untuk KST Anda.', 404);
        }

        return $assignment;
    }

    public function saveAssignmentAttachment(User $user, int $assignmentId, array $file): Assignment
    {
        $assignment = $this->authorizeLecturerAssignment($user, $assignmentId);
        $oldFileId = $assignment->attachment_storage_file_id;
        $assignment->update([
            'attachment_storage_file_id' => $file['id'],
            'attachment_file_name' => $file['name'],
            'attachment_file_mime_type' => $file['mime_type'],
            'attachment_file_size' => $file['size'],
        ]);

        if ($oldFileId && $oldFileId !== $file['id']) {
            try { $this->driveStorage->delete($oldFileId); } catch (\Throwable $exception) { report($exception); }
        }

        return $assignment->fresh();
    }

    public function removeAssignmentAttachment(User $user, int $assignmentId): Assignment
    {
        $assignment = $this->authorizeLecturerAssignment($user, $assignmentId);
        $oldFileId = $assignment->attachment_storage_file_id;
        $assignment->update([
            'attachment_storage_file_id' => null,
            'attachment_file_name' => null,
            'attachment_file_mime_type' => null,
            'attachment_file_size' => null,
        ]);
        if ($oldFileId) {
            try { $this->driveStorage->delete($oldFileId); } catch (\Throwable $exception) { report($exception); }
        }

        return $assignment->fresh();
    }

    private function saveSubmission(Assignment $assignment, \App\Models\Student $student, array $payload): Assignment
    {
        $driveUrl = $payload['drive_url'] ?? null;
        $storageFileId = $payload['storage_file_id'] ?? null;

        DB::transaction(function () use ($assignment, $student, $driveUrl, $storageFileId, $payload) {
            $submission = $assignment->submissions()
                ->where('student_id', $student->id)
                ->lockForUpdate()
                ->first();
            $isNewSubmission = ! $submission;
            $contentChanged = $isNewSubmission
                || $submission->drive_url !== $driveUrl
                || $submission->storage_file_id !== $storageFileId;

            if (! $contentChanged) {
                return;
            }

            $studyPlanItem = null;
            if ($assignment->assessment_component_id) {
                $studyPlanItem = StudyPlanItem::query()
                    ->where('course_class_id', $assignment->course_class_id)
                    ->whereHas('studyPlan', fn ($query) => $query
                        ->where('student_id', $student->id)
                        ->where('status', 'confirmed'))
                    ->lockForUpdate()
                    ->first();

                if ($studyPlanItem && Grade::query()
                    ->where('study_plan_item_id', $studyPlanItem->id)
                    ->where('is_published', true)
                    ->exists()) {
                    ApiResponse::throwError('PUBLISHED_GRADE_LOCKED', 'KST sudah memiliki nilai akhir terpublikasi. Perubahan pengumpulan tidak dapat menghapus nilai yang sudah final.', 409);
                }
            }

            $submission ??= $assignment->submissions()->make(['student_id' => $student->id]);
            $submission->fill([
                'drive_url' => $driveUrl,
                'storage_file_id' => $storageFileId,
                'file_name' => $payload['file_name'] ?? null,
                'file_mime_type' => $payload['file_mime_type'] ?? null,
                'file_size' => $payload['file_size'] ?? null,
                'score' => null,
                'feedback' => null,
                'graded_by' => null,
                'graded_at' => null,
            ])->save();

            if ($assignment->assessment_component_id && $studyPlanItem) {
                AssessmentScore::query()
                    ->where('assessment_component_id', $assignment->assessment_component_id)
                    ->where('study_plan_item_id', $studyPlanItem->id)
                    ->delete();
            }
        });

        return $assignment->load(['submissions' => fn ($query) => $query->where('student_id', $student->id)]);
    }

    private function findClassAndAuthorize(User $user, int $classId): CourseClass
    {
        $courseClass = CourseClass::query()
            ->with(['course', 'semester'])
            ->find($classId);

        if (! $courseClass) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Kelas tidak ditemukan.', 404);
        }

        $authorization = Gate::forUser($user)->inspect('manage', $courseClass);
        if ($authorization->denied()) {
            ApiResponse::throwError('FORBIDDEN_CLASS_ACCESS', $authorization->message(), 403);
        }

        return $courseClass;
    }

    private function ensureActiveSemester(CourseClass $courseClass): void
    {
        if (! $courseClass->semester?->is_active) {
            ApiResponse::throwError('INACTIVE_SEMESTER', 'Tugas hanya dapat dikelola pada semester aktif.', 409);
        }
    }

    private function validateComponentSelection(CourseClass $courseClass, mixed $componentId, ?int $ignoreAssignmentId = null): void
    {
        if ($componentId === null || $componentId === '') {
            return;
        }

        $component = AssessmentComponent::query()
            ->where('course_class_id', $courseClass->id)
            ->lockForUpdate()
            ->find((int) $componentId);
        if (! $component) {
            ApiResponse::throwError('VALIDATION_ERROR', 'Komponen nilai bukan bagian dari kelas ini.', 422, [
                'assessment_component_id' => ['Pilih komponen nilai dari kelas ini.'],
            ]);
        }

        $alreadyUsed = Assignment::query()
            ->where('assessment_component_id', $component->id)
            ->when($ignoreAssignmentId, fn ($query) => $query->where('id', '!=', $ignoreAssignmentId))
            ->exists();
        if ($alreadyUsed) {
            ApiResponse::throwError('ASSESSMENT_COMPONENT_ALREADY_LINKED', 'Komponen ini sudah dipakai tugas lain.', 422, [
                'assessment_component_id' => ['Pilih komponen nilai lain.'],
            ]);
        }

    }
}
