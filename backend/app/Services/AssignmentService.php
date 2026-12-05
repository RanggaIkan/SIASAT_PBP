<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\CourseClass;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Support\Facades\Gate;

class AssignmentService
{
    public function lecturerIndex(User $user, int $classId): array
    {
        $courseClass = $this->findClassAndAuthorize($user, $classId);

        return [
            'course_class' => $courseClass,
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

        return $courseClass->assignments()->create($data);
    }

    public function update(User $user, int $assignmentId, array $data): Assignment
    {
        $assignment = Assignment::query()->find($assignmentId);
        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan.', 404);
        }

        $this->findClassAndAuthorize($user, (int) $assignment->course_class_id);
        $assignment->update($data);

        return $assignment->fresh();
    }

    public function delete(User $user, int $assignmentId): void
    {
        $assignment = Assignment::query()->find($assignmentId);
        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan.', 404);
        }

        $this->findClassAndAuthorize($user, (int) $assignment->course_class_id);
        $assignment->delete();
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

        $submission->update([
            'score' => $data['score'],
            'feedback' => $data['feedback'] ?? null,
            'graded_by' => $user->id,
            'graded_at' => now(),
        ]);

        return $submission->fresh();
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
                'submissions' => fn ($query) => $query->where('student_id', $student->id),
            ])
            ->whereHas('courseClass.studyPlanItems.studyPlan', fn ($query) => $query
                ->where('student_id', $student->id)
                ->where('status', 'confirmed'))
            ->orderBy('due_at')
            ->get()
            ->all();
    }

    public function submit(User $user, int $assignmentId, string $driveUrl): Assignment
    {
        $student = $user->student;
        if (! $student) {
            ApiResponse::throwError('FORBIDDEN_ROLE', 'Profil mahasiswa tidak ditemukan.', 403);
        }

        $assignment = Assignment::query()
            ->whereHas('courseClass.studyPlanItems.studyPlan', fn ($query) => $query
                ->where('student_id', $student->id)
                ->where('status', 'confirmed'))
            ->find($assignmentId);

        if (! $assignment) {
            ApiResponse::throwError('RESOURCE_NOT_FOUND', 'Tugas tidak ditemukan untuk KRS Anda.', 404);
        }

        if (now()->greaterThan($assignment->due_at)) {
            ApiResponse::throwError('ASSIGNMENT_DEADLINE_PASSED', 'Tenggat tugas sudah lewat.', 422);
        }

        $submission = $assignment->submissions()->firstOrNew(['student_id' => $student->id]);
        if (! $submission->exists || $submission->drive_url !== $driveUrl) {
            $submission->drive_url = $driveUrl;
            $submission->score = null;
            $submission->feedback = null;
            $submission->graded_by = null;
            $submission->graded_at = null;
            $submission->save();
        }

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
}
