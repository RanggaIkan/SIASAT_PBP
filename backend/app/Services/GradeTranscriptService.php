<?php

namespace App\Services;

use App\Models\AuditLog;
use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\AssessmentComponent;
use App\Models\AssessmentScore;
use App\Models\CourseClass;
use App\Models\Grade;
use App\Models\GradeScaleRange;
use App\Models\Semester;
use App\Models\Student;
use App\Models\StudyPlan;
use App\Models\StudyPlanItem;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class GradeTranscriptService
{
    public const GRADE_POINTS = [
        'A' => 4.00,
        'AB' => 3.50,
        'B' => 3.00,
        'BC' => 2.50,
        'C' => 2.00,
        'D' => 1.00,
        'E' => 0.00,
    ];

    public const DEFAULT_COMPONENTS = [
        ['name' => 'Tugas 1', 'weight' => 10],
        ['name' => 'Tugas 2', 'weight' => 10],
        ['name' => 'Kuis', 'weight' => 10],
        ['name' => 'UTS', 'weight' => 30],
        ['name' => 'UAS', 'weight' => 40],
    ];

    public const DEFAULT_GRADE_SCALE = [
        ['grade_letter' => 'A', 'min_score' => 85, 'grade_point' => 4.00],
        ['grade_letter' => 'AB', 'min_score' => 80, 'grade_point' => 3.50],
        ['grade_letter' => 'B', 'min_score' => 70, 'grade_point' => 3.00],
        ['grade_letter' => 'BC', 'min_score' => 65, 'grade_point' => 2.50],
        ['grade_letter' => 'C', 'min_score' => 55, 'grade_point' => 2.00],
        ['grade_letter' => 'D', 'min_score' => 40, 'grade_point' => 1.00],
        ['grade_letter' => 'E', 'min_score' => 0, 'grade_point' => 0.00],
    ];

    /**
     * Convert numeric score (0-100) to [grade_letter, grade_point] per BR-13.
     *
     * @return array{0: string, 1: float}
     */
    public function convertScoreToGrade(float $score, ?array $gradeScale = null): array
    {
        $scale = $gradeScale ?? self::DEFAULT_GRADE_SCALE;
        usort($scale, fn (array $a, array $b) => (float) $b['min_score'] <=> (float) $a['min_score']);

        foreach ($scale as $range) {
            if ($score >= (float) $range['min_score']) {
                return [$range['grade_letter'], (float) $range['grade_point']];
            }
        }

        return ['E', self::GRADE_POINTS['E']];
    }

    /**
     * List all confirmed class participants and their draft/published grades.
     */
    public function getClassGrades(User $user, int $classId): array
    {
        $courseClass = $this->findClassAndAuthorizeLecturer($user, $classId);
        $this->ensureActiveSemester($courseClass);
        $this->ensureAssignmentComponents($courseClass);

        $storedComponents = AssessmentComponent::query()
            ->where('course_class_id', $courseClass->id)
            ->with('assignment:id,assessment_component_id,title')
            ->withCount('scores')
            ->orderBy('position')
            ->get();
        $componentsConfigured = $storedComponents->isNotEmpty();
        $components = $componentsConfigured
            ? $storedComponents->map(fn (AssessmentComponent $component) => [
                'id' => $component->id,
                'name' => $component->name,
                'weight' => (float) $component->weight,
                'position' => (int) $component->position,
                'assignment_id' => $component->assignment?->id,
                'assignment_title' => $component->assignment?->title,
                'has_scores' => $component->scores_count > 0,
            ])->all()
            : array_map(fn (array $component, int $position) => [
                'id' => null,
                'assignment_id' => null,
                'assignment_title' => null,
                'has_scores' => false,
                ...$component,
                'position' => $position,
            ], self::DEFAULT_COMPONENTS, array_keys(self::DEFAULT_COMPONENTS));

        $storedScale = GradeScaleRange::query()
            ->where('course_class_id', $courseClass->id)
            ->orderByDesc('min_score')
            ->get();
        $gradingScale = $storedScale->isNotEmpty()
            ? $storedScale->map(fn (GradeScaleRange $range) => [
                'grade_letter' => $range->grade_letter,
                'min_score' => (float) $range->min_score,
                'grade_point' => (float) $range->grade_point,
            ])->all()
            : self::DEFAULT_GRADE_SCALE;

        $componentIds = $storedComponents->pluck('id')->all();
        $linkedAssignmentIds = $storedComponents->map(fn (AssessmentComponent $component) => $component->assignment?->id)->filter()->values();
        $assignmentSubmissions = $linkedAssignmentIds->isNotEmpty()
            ? AssignmentSubmission::query()->whereIn('assignment_id', $linkedAssignmentIds)->get()->groupBy('assignment_id')
            : collect();
        $items = StudyPlanItem::query()
            ->with(['studyPlan.student.user', 'grade', 'assessmentScores'])
            ->where('course_class_id', $courseClass->id)
            ->whereHas('studyPlan', fn ($query) => $query->where('status', 'confirmed'))
            ->get()
            ->sortBy(fn (StudyPlanItem $item) => $item->studyPlan->student->student_number)
            ->values();

        $allPublished = $items->isNotEmpty() && $items->every(
            fn (StudyPlanItem $item) => $item->grade !== null && $item->grade->is_published
        );

        $participants = $items->map(function (StudyPlanItem $item) use ($components, $componentsConfigured, $gradingScale, $assignmentSubmissions) {
            $student = $item->studyPlan->student;
            $grade = $item->grade;
            $scoreMap = $item->assessmentScores->keyBy('assessment_component_id');
            $assessmentScores = array_map(function (array $component) use ($scoreMap, $assignmentSubmissions, $item) {
                $score = $component['id'] !== null ? $scoreMap->get($component['id']) : null;
                $assignmentScore = $component['assignment_id'] !== null
                    ? collect($assignmentSubmissions->get($component['assignment_id'], []))
                        ->first(fn (AssignmentSubmission $submission) => (int) $submission->student_id === (int) $item->studyPlan->student_id && $submission->score !== null)
                    : null;
                $isSynced = $assignmentScore !== null
                    && $score !== null
                    && (float) $score->score === (float) $assignmentScore->score;

                return [
                    'assessment_component_id' => $component['id'],
                    'score' => $score ? round((float) $score->score, 2) : null,
                    'synced_from_assignment' => $isSynced,
                ];
            }, $components);
            $complete = $componentsConfigured && collect($assessmentScores)->every(fn (array $score) => $score['score'] !== null);
            $weightedTotal = $complete
                ? round(collect($components)->values()->map(function (array $component, int $index) use ($assessmentScores) {
                    return (float) $assessmentScores[$index]['score'] * (float) $component['weight'] / 100;
                })->sum(), 2)
                : null;
            [$recommendedLetter, $recommendedPoint] = $weightedTotal !== null
                ? $this->convertScoreToGrade($weightedTotal, $gradingScale)
                : [null, null];

            return [
                'study_plan_item_id' => $item->id,
                'student_id' => $student->id,
                'student_number' => $student->student_number,
                'name' => $student->user->name,
                'study_program' => $student->study_program,
                'assessment_scores' => $assessmentScores,
                'weighted_total' => $weightedTotal,
                'recommended_grade_letter' => $recommendedLetter,
                'recommended_grade_point' => $recommendedPoint,
                'assessment_complete' => $complete,
                'grade' => $grade !== null ? [
                    'id' => $grade->id,
                    'score' => $grade->score !== null ? round((float) $grade->score, 2) : null,
                    'grade_letter' => $grade->grade_letter,
                    'recommended_grade_letter' => $grade->recommended_grade_letter ?? $recommendedLetter ?? $grade->grade_letter,
                    'override_reason' => $grade->override_reason,
                    'grade_point' => round((float) $grade->grade_point, 2),
                    'is_published' => (bool) $grade->is_published,
                    'published_at' => $this->toIsoUtc($grade->published_at),
                ] : null,
            ];
        })->all();

        return [
            'course_class' => $courseClass,
            'assessment_components' => $components,
            'grading_scale' => $gradingScale,
            'grading_setup_configured' => $componentsConfigured && $storedScale->isNotEmpty(),
            'grading_setup_locked' => false,
            'all_published' => $allPublished,
            'participants' => $participants,
        ];
    }

    public function saveClassGradingSetup(User $user, int $classId, array $setup): array
    {
        $courseClass = $this->findClassAndAuthorizeLecturer($user, $classId);
        $this->ensureActiveSemester($courseClass);
        $this->validateGradingSetup($setup);

        DB::transaction(function () use ($user, $courseClass, $setup) {
            CourseClass::query()->whereKey($courseClass->id)->lockForUpdate()->firstOrFail();
            $existingComponents = AssessmentComponent::query()
                ->where('course_class_id', $courseClass->id)
                ->lockForUpdate()
                ->get()
                ->keyBy('id');
            $componentIds = $existingComponents->keys();
            $submittedIds = collect($setup['assessment_components'])
                ->pluck('id')
                ->filter(fn ($id) => $id !== null && $id !== '')
                ->map(fn ($id) => (int) $id);

            if ($submittedIds->duplicates()->isNotEmpty() || $submittedIds->contains(fn (int $id) => ! $existingComponents->has($id))) {
                $this->abortError('VALIDATION_ERROR', 'Daftar komponen berisi ID yang tidak valid.', 422);
            }

            $removedComponentIds = $componentIds->diff($submittedIds);
            $removedLinkedComponent = Assignment::query()
                ->whereIn('assessment_component_id', $removedComponentIds)
                ->exists();
            if ($removedLinkedComponent) {
                $this->abortError('ASSESSMENT_COMPONENT_IN_USE', 'Komponen ini masih dipakai tugas. Hapus tugasnya terlebih dahulu.', 409);
            }
            if ($removedComponentIds->isNotEmpty() && AssessmentScore::query()->whereIn('assessment_component_id', $removedComponentIds)->exists()) {
                $this->abortError('ASSESSMENT_COMPONENT_HAS_SCORES', 'Komponen yang sudah berisi nilai tidak dapat dihapus. Nama dan bobotnya tetap bisa diubah.', 409);
            }

            if ($componentIds->isNotEmpty()) {
                AssessmentComponent::query()
                    ->where('course_class_id', $courseClass->id)
                    ->update(['position' => DB::raw('position + 100')]);
            }
            AssessmentComponent::query()
                ->where('course_class_id', $courseClass->id)
                ->whereNotIn('id', $submittedIds->all())
                ->delete();
            GradeScaleRange::query()->where('course_class_id', $courseClass->id)->delete();

            foreach (array_values($setup['assessment_components']) as $position => $component) {
                $values = [
                    'name' => trim($component['name']),
                    'weight' => round((float) $component['weight'], 2),
                    'position' => $position,
                ];
                $componentId = (int) ($component['id'] ?? 0);
                if ($componentId > 0) {
                    $existingComponents->get($componentId)->update($values);
                } else {
                    AssessmentComponent::query()->create([
                        'course_class_id' => $courseClass->id,
                        ...$values,
                    ]);
                }
            }

            $this->autoLinkTaskComponents($courseClass);

            foreach ($setup['grading_scale'] as $range) {
                $letter = strtoupper($range['grade_letter']);
                GradeScaleRange::query()->create([
                    'course_class_id' => $courseClass->id,
                    'grade_letter' => $letter,
                    'min_score' => round((float) $range['min_score'], 2),
                    'grade_point' => self::GRADE_POINTS[$letter],
                ]);
            }

            $this->recalculateDraftGradesAfterSetupChange($user, $courseClass);

            AuditLog::query()->create([
                'user_id' => $user->id,
                'action' => 'class_grading_setup_updated',
                'entity' => 'course_classes',
                'entity_id' => $courseClass->id,
                'details' => [
                    'course_class_id' => $courseClass->id,
                    'assessment_components' => $setup['assessment_components'],
                    'grading_scale' => $setup['grading_scale'],
                ],
                'created_at' => now('UTC'),
            ]);
        });

        return $this->getClassGrades($user, $classId);
    }

    /** Save component scores, calculate weighted totals and handle grade overrides. */
    public function saveClassGrades(User $user, int $classId, array $gradesPayload): array
    {
        $courseClass = $this->findClassAndAuthorizeLecturer($user, $classId);
        $this->ensureActiveSemester($courseClass);

        DB::transaction(function () use ($user, $courseClass, $gradesPayload) {
            CourseClass::query()->whereKey($courseClass->id)->lockForUpdate()->firstOrFail();
            $components = AssessmentComponent::query()
                ->where('course_class_id', $courseClass->id)
                ->with('assignment')
                ->orderBy('position')
                ->get()
                ->keyBy('id');
            if ($components->isEmpty()) {
                $this->abortError('GRADING_SETUP_REQUIRED', 'Simpan komponen dan skala nilai sebelum mengisi nilai mahasiswa.', 409);
            }

            $scale = GradeScaleRange::query()
                ->where('course_class_id', $courseClass->id)
                ->get()
                ->map(fn (GradeScaleRange $range) => [
                    'grade_letter' => $range->grade_letter,
                    'min_score' => (float) $range->min_score,
                    'grade_point' => (float) $range->grade_point,
                ])->all();
            if (count($scale) !== count(self::GRADE_POINTS)) {
                $scale = self::DEFAULT_GRADE_SCALE;
            }

            $itemsByStudent = StudyPlanItem::query()
                ->with('studyPlan')
                ->where('course_class_id', $courseClass->id)
                ->whereHas('studyPlan', fn ($query) => $query->where('status', 'confirmed'))
                ->get()
                ->keyBy(fn (StudyPlanItem $item) => (int) $item->studyPlan->student_id);

            foreach ($gradesPayload as $index => $entry) {
                $studentId = (int) $entry['student_id'];
                $item = $itemsByStudent->get($studentId);
                if ($item === null) {
                    $this->abortError('VALIDATION_ERROR', "Mahasiswa dengan ID {$studentId} bukan peserta terdaftar pada kelas ini.", 422, ["grades.{$index}.student_id" => ['Mahasiswa bukan peserta terdaftar pada kelas ini.']]);
                }

                $existing = Grade::query()->where('study_plan_item_id', $item->id)->lockForUpdate()->first();
                $published = $existing !== null && $existing->is_published;
                $revisionReason = trim((string) ($entry['revision_reason'] ?? ''));
                if ($published && mb_strlen($revisionReason) < 10) {
                    $this->abortError('REVISION_REASON_REQUIRED', 'Revisi nilai terpublikasi wajib menyertakan alasan minimal 10 karakter.', 422, ["grades.{$index}.revision_reason" => ['Alasan revisi minimal 10 karakter.']]);
                }

                $componentScores = $entry['component_scores'] ?? [];
                $seenComponentIds = [];
                foreach ($componentScores as $scoreIndex => $scoreEntry) {
                    $componentId = (int) $scoreEntry['assessment_component_id'];
                    if (! $components->has($componentId)) {
                        $this->abortError('VALIDATION_ERROR', 'Komponen nilai tidak sesuai dengan kelas ini.', 422, ["grades.{$index}.component_scores.{$scoreIndex}.assessment_component_id" => ['Komponen bukan bagian dari kelas ini.']]);
                    }
                    if (isset($seenComponentIds[$componentId])) {
                        $this->abortError('VALIDATION_ERROR', 'Komponen nilai dikirim lebih dari satu kali.', 422);
                    }
                    $seenComponentIds[$componentId] = true;
                    $value = $scoreEntry['score'];
                    if ($value === null || $value === '') {
                        if ($published) {
                            $this->abortError('PUBLISHED_ASSESSMENT_REQUIRED', 'Nilai komponen terpublikasi tidak dapat dikosongkan.', 409);
                        }
                        AssessmentScore::query()
                            ->where('assessment_component_id', $componentId)
                            ->where('study_plan_item_id', $item->id)
                            ->delete();
                        $linkedSubmission = $components[$componentId]->assignment?->submissions()
                            ->where('student_id', $studentId)
                            ->first();
                        if ($linkedSubmission) {
                            $linkedSubmission->update([
                                'score' => null,
                                'feedback' => null,
                                'graded_by' => null,
                                'graded_at' => null,
                            ]);
                        }
                        continue;
                    }

                    AssessmentScore::query()->updateOrCreate(
                        ['assessment_component_id' => $componentId, 'study_plan_item_id' => $item->id],
                        ['score' => round((float) $value, 2), 'updated_by' => $user->id]
                    );
                    $linkedSubmission = $components[$componentId]->assignment?->submissions()
                        ->where('student_id', $studentId)
                        ->first();
                    if ($linkedSubmission) {
                        $linkedSubmission->update([
                            'score' => round((float) $value, 2),
                            'graded_by' => $user->id,
                            'graded_at' => now(),
                        ]);
                    }
                }

                $scores = AssessmentScore::query()
                    ->where('study_plan_item_id', $item->id)
                    ->whereIn('assessment_component_id', $components->keys())
                    ->get()
                    ->keyBy('assessment_component_id');
                if ($scores->count() !== $components->count()) {
                    if ($published) {
                        $this->abortError('INCOMPLETE_ASSESSMENT', 'Nilai terpublikasi harus memiliki nilai untuk semua komponen.', 409);
                    }
                    continue;
                }

                $total = round($components->sum(fn (AssessmentComponent $component) => (float) $scores[$component->id]->score * (float) $component->weight / 100), 2);
                [$recommendedLetter] = $this->convertScoreToGrade($total, $scale);
                $providedLetter = isset($entry['grade_letter']) && $entry['grade_letter'] !== ''
                    ? strtoupper(trim((string) $entry['grade_letter']))
                    : null;
                $wasOverridden = $existing !== null
                    && $existing->grade_letter !== ($existing->recommended_grade_letter ?? $existing->grade_letter);
                $gradeLetter = $providedLetter ?? ($wasOverridden ? $existing->grade_letter : $recommendedLetter);
                if (! isset(self::GRADE_POINTS[$gradeLetter])) {
                    $this->abortError('VALIDATION_ERROR', 'Nilai huruf tidak valid.', 422, ["grades.{$index}.grade_letter" => ['Pilih nilai huruf yang tersedia.']]);
                }

                $overrideReason = trim((string) ($entry['override_reason'] ?? ($wasOverridden ? $existing->override_reason : '')));
                if ($gradeLetter !== $recommendedLetter && mb_strlen($overrideReason) < 10) {
                    $this->abortError('GRADE_OVERRIDE_REASON_REQUIRED', 'Perubahan nilai huruf dari rekomendasi sistem wajib disertai alasan minimal 10 karakter.', 422, ["grades.{$index}.override_reason" => ['Alasan perubahan minimal 10 karakter.']]);
                }
                if ($gradeLetter === $recommendedLetter) {
                    $overrideReason = '';
                }

                $values = [
                    'score' => $total,
                    'grade_letter' => $gradeLetter,
                    'recommended_grade_letter' => $recommendedLetter,
                    'override_reason' => $overrideReason !== '' ? $overrideReason : null,
                    'grade_point' => self::GRADE_POINTS[$gradeLetter],
                    'is_published' => $published,
                    'published_at' => $published ? ($existing->published_at ?? now('UTC')) : null,
                    'updated_by' => $user->id,
                ];

                if ($published) {
                    $old = [
                        'score' => $existing->score,
                        'grade_letter' => $existing->grade_letter,
                        'recommended_grade_letter' => $existing->recommended_grade_letter,
                        'grade_point' => $existing->grade_point,
                    ];
                    $existing->update($values);
                    AuditLog::query()->create([
                        'user_id' => $user->id,
                        'action' => 'published_grade_revised',
                        'entity' => 'grades',
                        'entity_id' => $existing->id,
                        'details' => [
                            'course_class_id' => $courseClass->id,
                            'student_id' => $studentId,
                            'old' => $old,
                            'new' => $values,
                            'revision_reason' => $revisionReason,
                        ],
                        'created_at' => now('UTC'),
                    ]);
                } else {
                    $draftGrade = Grade::query()->updateOrCreate(['study_plan_item_id' => $item->id], $values);
                    if ($gradeLetter !== $recommendedLetter) {
                        AuditLog::query()->create([
                            'user_id' => $user->id,
                            'action' => 'draft_grade_overridden',
                            'entity' => 'grades',
                            'entity_id' => $draftGrade->id,
                            'details' => [
                                'course_class_id' => $courseClass->id,
                                'student_id' => $studentId,
                                'weighted_score' => $total,
                                'recommended_grade_letter' => $recommendedLetter,
                                'selected_grade_letter' => $gradeLetter,
                                'override_reason' => $overrideReason,
                            ],
                            'created_at' => now('UTC'),
                        ]);
                    }
                }
            }
        });

        return $this->getClassGrades($user, $classId);
    }

    /**
     * Publish all grades for a class after verifying every confirmed participant has a grade row.
     */
    public function publishClassGrades(User $user, int $classId): array
    {
        $this->ensureActiveSemester($this->findClassAndAuthorizeLecturer($user, $classId));

        DB::transaction(function () use ($user, $classId) {
            CourseClass::query()->where('id', $classId)->lockForUpdate()->firstOrFail();

            $components = AssessmentComponent::query()->where('course_class_id', $classId)->get();
            if ($components->isEmpty()) {
                $this->abortError('GRADING_SETUP_REQUIRED', 'Simpan komponen dan skala nilai sebelum memublikasikan nilai.', 409);
            }

            $items = StudyPlanItem::query()
                ->with(['studyPlan.student.user', 'grade', 'assessmentScores'])
                ->where('course_class_id', $classId)
                ->whereHas('studyPlan', fn ($query) => $query->where('status', 'confirmed'))
                ->get()
                ->sortBy(fn (StudyPlanItem $item) => $item->studyPlan->student->student_number)
                ->values();

            if ($items->isEmpty()) {
                $this->abortError(
                    'VALIDATION_ERROR',
                    'Tidak ada peserta terdaftar pada kelas ini untuk dipublikasikan.',
                    422
                );
            }

            $ungradedStudents = $items
                ->filter(function (StudyPlanItem $item) use ($components) {
                    $scoredIds = $item->assessmentScores
                        ->pluck('assessment_component_id')
                        ->map(fn ($id) => (int) $id)
                        ->all();
                    return $item->grade === null
                        || $components->contains(fn (AssessmentComponent $component) => ! in_array((int) $component->id, $scoredIds, true));
                })
                ->map(fn (StudyPlanItem $item) => [
                    'student_id' => $item->studyPlan->student->id,
                    'student_number' => $item->studyPlan->student->student_number,
                    'name' => $item->studyPlan->student->user->name,
                    'missing_components' => $components
                        ->reject(fn (AssessmentComponent $component) => $item->assessmentScores->contains('assessment_component_id', $component->id))
                        ->pluck('name')->values()->all(),
                ])
                ->values()
                ->all();

            if (!empty($ungradedStudents)) {
                $count = count($ungradedStudents);
                $this->abortError(
                    'INCOMPLETE_CLASS_GRADES',
                    "Publikasi nilai gagal. Masih terdapat {$count} peserta kelas yang belum memiliki nilai.",
                    422,
                    ['ungraded_students' => $ungradedStudents]
                );
            }

            $now = now('UTC');
            $itemIds = $items->pluck('id')->all();

            $publishedCount = Grade::query()
                ->whereIn('study_plan_item_id', $itemIds)
                ->where('is_published', false)
                ->update([
                    'is_published' => true,
                    'published_at' => $now,
                    'updated_by' => $user->id,
                    'updated_at' => $now,
                ]);

            AuditLog::query()->create([
                'user_id' => $user->id,
                'action' => 'grades_published',
                'entity' => 'course_classes',
                'entity_id' => $classId,
                'details' => [
                    'course_class_id' => $classId,
                    'newly_published_count' => $publishedCount,
                    'total_participants' => $items->count(),
                ],
                'created_at' => $now,
            ]);
        });

        return $this->getClassGrades($user, $classId);
    }

    /**
     * Compile semester transcript (KHS) for the authenticated student.
     */
    public function getStudentTranscript(User $user, ?int $semesterId = null): array
    {
        $student = $user->student;
        if ($student === null) {
            $this->abortError('FORBIDDEN_CLASS_ACCESS', 'Akses ditolak. Profil mahasiswa tidak ditemukan.', 403);
        }

        $student->loadMissing('user');
        $semester = $this->resolveSemester($semesterId);

        return $this->compileTranscriptForStudent($student, $semester);
    }

    /**
     * Compile semester transcript (KHS) for a given student and semester, censoring unpublished grades (NFR-06).
     */
    public function compileTranscriptForStudent(Student $student, Semester $semester): array
    {
        $student->loadMissing('user');

        $studyPlan = StudyPlan::query()
            ->with([
                'items.courseClass.course',
                'items.courseClass.assessmentComponents.assignment',
                'items.grade',
                'items.assessmentScores.component',
            ])
            ->where('student_id', $student->id)
            ->where('semester_id', $semester->id)
            ->where('status', 'confirmed')
            ->first();

        $totalEnrolledCredits = 0;
        $totalPublishedCredits = 0;
        $sumQualityPoints = 0.0;
        $formattedItems = [];

        if ($studyPlan !== null) {
            $sortedItems = $studyPlan->items
                ->sortBy(fn (StudyPlanItem $item) => $item->courseClass->course->course_code)
                ->values();

            foreach ($sortedItems as $item) {
                $course = $item->courseClass->course;
                $credits = (int) $course->credits;
                $totalEnrolledCredits += $credits;

                $grade = $item->grade;
                $isPublished = $grade !== null && (bool) $grade->is_published;

                if ($isPublished) {
                    $scoresByComponent = $item->assessmentScores->keyBy('assessment_component_id');
                    $assessmentBreakdown = $item->courseClass->assessmentComponents
                        ->sortBy('position')
                        ->map(function (AssessmentComponent $component) use ($scoresByComponent) {
                            $score = $scoresByComponent->get($component->id);
                            $numericScore = $score?->score !== null ? round((float) $score->score, 2) : null;
                            $weight = round((float) $component->weight, 2);

                            return [
                                'name' => $component->assignment?->title ?: $component->name,
                                'component_name' => $component->name,
                                'weight' => $weight,
                                'score' => $numericScore,
                                'weighted_score' => $numericScore !== null
                                    ? round($numericScore * $weight / 100, 2)
                                    : null,
                            ];
                        })->values()->all();

                    $gradePoint = round((float) $grade->grade_point, 2);
                    $qualityPoints = round($credits * $gradePoint, 2);
                    $totalPublishedCredits += $credits;
                    $sumQualityPoints += $qualityPoints;

                    $formattedItems[] = [
                        'study_plan_item_id' => $item->id,
                        'course_code' => $course->course_code,
                        'course_name' => $course->course_name,
                        'class_code' => $item->courseClass->class_code,
                        'credits' => $credits,
                        'is_published' => true,
                        'score' => $grade->score !== null ? round((float) $grade->score, 2) : null,
                        'grade_letter' => $grade->grade_letter,
                        'recommended_grade_letter' => $grade->recommended_grade_letter ?? $grade->grade_letter,
                        'override_reason' => $grade->override_reason,
                        'assessment_breakdown' => $assessmentBreakdown,
                        'grade_point' => $gradePoint,
                        'quality_points' => $qualityPoints,
                        'published_at' => $this->toIsoUtc($grade->published_at),
                    ];
                } else {
                    // NFR-06: strictly censor draft grades at server serializer level.
                    $formattedItems[] = [
                        'study_plan_item_id' => $item->id,
                        'course_code' => $course->course_code,
                        'course_name' => $course->course_name,
                        'class_code' => $item->courseClass->class_code,
                        'credits' => $credits,
                        'is_published' => false,
                        'score' => null,
                        'grade_letter' => null,
                        'recommended_grade_letter' => null,
                        'override_reason' => null,
                        'assessment_breakdown' => [],
                        'grade_point' => null,
                        'quality_points' => null,
                        'published_at' => null,
                    ];
                }
            }
        }

        $gpa = $totalPublishedCredits > 0
            ? round($sumQualityPoints / $totalPublishedCredits, 2)
            : 0.00;

        return [
            'semester' => [
                'id' => $semester->id,
                'code' => $semester->code,
                'name' => $semester->name,
            ],
            'student' => [
                'id' => $student->id,
                'student_number' => $student->student_number,
                'name' => $student->user->name,
                'study_program' => $student->study_program,
                'cohort_year' => $student->cohort_year,
            ],
            'items' => $formattedItems,
            'summary' => [
                'total_enrolled_credits' => $totalEnrolledCredits,
                'total_published_credits' => $totalPublishedCredits,
                'gpa' => $gpa,
            ],
        ];
    }

    private function validateGradingSetup(array $setup): void
    {
        $components = array_values($setup['assessment_components'] ?? []);
        $names = array_map(fn (array $component) => mb_strtolower(trim($component['name'])), $components);
        $weightTotal = round(array_sum(array_map(fn (array $component) => (float) $component['weight'], $components)), 2);

        if (count(array_unique($names)) !== count($names)) {
            $this->abortError('VALIDATION_ERROR', 'Nama komponen penilaian tidak boleh duplikat.', 422, [
                'assessment_components' => ['Gunakan nama unik untuk setiap komponen.'],
            ]);
        }

        if ($weightTotal !== 100.0) {
            $this->abortError('INVALID_ASSESSMENT_WEIGHTS', "Total bobot komponen harus 100% (saat ini {$weightTotal}%).", 422, [
                'assessment_components' => ['Jumlah seluruh bobot harus tepat 100%.'],
            ]);
        }

        $scale = collect($setup['grading_scale'] ?? [])->keyBy(fn (array $range) => strtoupper($range['grade_letter']));
        if ($scale->count() !== count(self::GRADE_POINTS) || $scale->keys()->sort()->values()->all() !== collect(array_keys(self::GRADE_POINTS))->sort()->values()->all()) {
            $this->abortError('INVALID_GRADING_SCALE', 'Skala harus mengatur setiap nilai huruf dari A sampai E tepat satu kali.', 422, [
                'grading_scale' => ['Lengkapi rentang A, AB, B, BC, C, D, dan E.'],
            ]);
        }

        $letters = array_keys(self::GRADE_POINTS);
        for ($index = 0; $index < count($letters) - 1; $index++) {
            $current = (float) $scale[$letters[$index]]['min_score'];
            $next = (float) $scale[$letters[$index + 1]]['min_score'];
            if ($current <= $next) {
                $this->abortError('INVALID_GRADING_SCALE', 'Ambang nilai harus menurun dari A hingga E.', 422, [
                    'grading_scale' => ['Setiap nilai huruf harus memiliki ambang lebih rendah dari nilai di atasnya.'],
                ]);
            }
        }

        if ((float) $scale['E']['min_score'] !== 0.0) {
            $this->abortError('INVALID_GRADING_SCALE', 'Ambang nilai E harus dimulai dari 0.', 422, [
                'grading_scale' => ['Nilai minimum untuk E harus 0.'],
            ]);
        }
    }

    private function autoLinkTaskComponents(CourseClass $courseClass): void
    {
        $taskComponents = AssessmentComponent::query()
            ->where('course_class_id', $courseClass->id)
            ->orderBy('position')
            ->get()
            ->filter(fn (AssessmentComponent $component) => preg_match('/^Tugas\s+\d+$/i', trim($component->name)) === 1);
        $assignments = Assignment::query()
            ->where('course_class_id', $courseClass->id)
            ->orderBy('id')
            ->get();

        foreach ($taskComponents as $component) {
            if ($component->assignment()->exists()) {
                continue;
            }

            $assignment = $assignments->first(fn (Assignment $candidate) =>
                $candidate->assessment_component_id === null
            );
            if (! $assignment) {
                break;
            }

            $assignment->update(['assessment_component_id' => $component->id]);
            $studyPlanItems = StudyPlanItem::query()
                ->with(['studyPlan', 'grade'])
                ->where('course_class_id', $courseClass->id)
                ->whereHas('studyPlan', fn ($query) => $query->where('status', 'confirmed'))
                ->get()
                ->keyBy(fn (StudyPlanItem $item) => $item->studyPlan->student_id);

            foreach ($assignment->submissions()->whereNotNull('score')->get() as $submission) {
                $item = $studyPlanItems->get($submission->student_id);
                if (! $item || $item->grade?->is_published) {
                    continue;
                }

                AssessmentScore::query()->firstOrCreate(
                    ['assessment_component_id' => $component->id, 'study_plan_item_id' => $item->id],
                    ['score' => round((float) $submission->score, 2), 'updated_by' => $submission->graded_by]
                );
            }
        }
    }

    private function ensureAssignmentComponents(CourseClass $courseClass): void
    {
        DB::transaction(function () use ($courseClass) {
            $components = AssessmentComponent::query()
                ->where('course_class_id', $courseClass->id)
                ->lockForUpdate()
                ->orderBy('position')
                ->get();
            $unlinkedAssignments = Assignment::query()
                ->where('course_class_id', $courseClass->id)
                ->whereNull('assessment_component_id')
                ->orderBy('id')
                ->lockForUpdate()
                ->get();

            if ($unlinkedAssignments->isEmpty()) {
                return;
            }

            if ($components->isEmpty()) {
                foreach (self::DEFAULT_COMPONENTS as $position => $component) {
                    AssessmentComponent::query()->create([
                        'course_class_id' => $courseClass->id,
                        ...$component,
                        'position' => $position,
                    ]);
                }
                $components = AssessmentComponent::query()
                    ->where('course_class_id', $courseClass->id)
                    ->orderBy('position')
                    ->get();
            }

            $position = ((int) $components->max('position')) + 1;
            $componentCount = $components->count();
            foreach ($unlinkedAssignments as $assignment) {
                if ($componentCount >= 20) {
                    break;
                }

                $component = AssessmentComponent::query()->create([
                    'course_class_id' => $courseClass->id,
                    'name' => mb_substr(trim($assignment->title), 0, 120),
                    'weight' => 0,
                    'position' => $position++,
                ]);
                $assignment->update(['assessment_component_id' => $component->id]);
                $componentCount++;
            }
        });
    }

    private function recalculateDraftGradesAfterSetupChange(User $user, CourseClass $courseClass): void
    {
        $components = AssessmentComponent::query()
            ->where('course_class_id', $courseClass->id)
            ->orderBy('position')
            ->get();
        $scale = GradeScaleRange::query()
            ->where('course_class_id', $courseClass->id)
            ->get()
            ->map(fn (GradeScaleRange $range) => [
                'grade_letter' => $range->grade_letter,
                'min_score' => (float) $range->min_score,
                'grade_point' => (float) $range->grade_point,
            ])->all();

        $items = StudyPlanItem::query()
            ->with('grade')
            ->where('course_class_id', $courseClass->id)
            ->whereHas('studyPlan', fn ($query) => $query->where('status', 'confirmed'))
            ->get();

        foreach ($items as $item) {
            $grade = $item->grade;
            if (! $grade || $grade->is_published) {
                continue;
            }

            $scores = AssessmentScore::query()
                ->where('study_plan_item_id', $item->id)
                ->whereIn('assessment_component_id', $components->pluck('id'))
                ->get()
                ->keyBy('assessment_component_id');
            if ($scores->count() !== $components->count()) {
                continue;
            }

            $total = round($components->sum(fn (AssessmentComponent $component) =>
                (float) $scores[$component->id]->score * (float) $component->weight / 100
            ), 2);
            [$recommendedLetter] = $this->convertScoreToGrade($total, $scale);
            $wasOverridden = $grade->grade_letter !== ($grade->recommended_grade_letter ?? $grade->grade_letter);
            $gradeLetter = $wasOverridden ? $grade->grade_letter : $recommendedLetter;
            $overrideReason = $gradeLetter === $recommendedLetter ? null : $grade->override_reason;

            $grade->update([
                'score' => $total,
                'grade_letter' => $gradeLetter,
                'recommended_grade_letter' => $recommendedLetter,
                'override_reason' => $overrideReason,
                'grade_point' => self::GRADE_POINTS[$gradeLetter],
                'updated_by' => $user->id,
            ]);
        }
    }

    private function findClassAndAuthorizeLecturer(User $user, int $classId): CourseClass
    {
        $courseClass = CourseClass::query()
            ->with(['course', 'semester', 'lecturer.user'])
            ->find($classId);

        if ($courseClass === null) {
            $this->abortError('RESOURCE_NOT_FOUND', 'Data kelas yang diminta tidak ditemukan.', 404);
        }

        $auth = Gate::forUser($user)->inspect('manage', $courseClass);
        if ($auth->denied()) {
            $this->abortError('FORBIDDEN_CLASS_ACCESS', $auth->message(), 403);
        }

        return $courseClass;
    }

    private function ensureActiveSemester(CourseClass $courseClass): void
    {
        if (! $courseClass->semester?->is_active) {
            $this->abortError('INACTIVE_SEMESTER', 'Penilaian hanya dapat dikelola pada semester aktif.', 409);
        }
    }

    private function resolveSemester(?int $semesterId): Semester
    {
        if ($semesterId !== null) {
            $semester = Semester::query()->find($semesterId);
            if ($semester === null) {
                $this->abortError('RESOURCE_NOT_FOUND', 'Data semester yang diminta tidak ditemukan.', 404);
            }

            return $semester;
        }

        $semester = Semester::query()->where('is_active', true)->first()
            ?? Semester::query()->orderByDesc('id')->first();

        if ($semester === null) {
            $this->abortError('RESOURCE_NOT_FOUND', 'Belum ada data semester yang tersedia.', 404);
        }

        return $semester;
    }

    private function toIsoUtc(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        if ($value instanceof Carbon) {
            return $value->copy()->utc()->toIso8601ZuluString();
        }

        return Carbon::parse((string) $value, 'UTC')->utc()->toIso8601ZuluString();
    }

    private function abortError(string $errorCode, string $message, int $status, mixed $errors = null): never
    {
        throw new HttpResponseException(response()->json([
            'success' => false,
            'error_code' => $errorCode,
            'message' => $message,
            'errors' => $errors,
        ], $status));
    }
}
