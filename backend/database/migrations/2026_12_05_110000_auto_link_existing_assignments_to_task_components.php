<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function () {
            $classIds = DB::table('assessment_components')->distinct()->pluck('course_class_id');

            foreach ($classIds as $classId) {
                $components = DB::table('assessment_components')
                    ->where('course_class_id', $classId)
                    ->orderBy('position')
                    ->get()
                    ->filter(fn (object $component) => preg_match('/^Tugas\s+\d+$/i', trim($component->name)) === 1);
                $assignments = DB::table('assignments')
                    ->where('course_class_id', $classId)
                    ->orderBy('id')
                    ->get();

                foreach ($components as $component) {
                    $componentIsLinked = DB::table('assignments')
                        ->where('assessment_component_id', $component->id)
                        ->exists();
                    if ($componentIsLinked) {
                        continue;
                    }

                    $assignment = $assignments->first(fn (object $candidate) => $candidate->assessment_component_id === null);
                    if (! $assignment) {
                        break;
                    }

                    DB::table('assignments')->where('id', $assignment->id)->update([
                        'assessment_component_id' => $component->id,
                        'updated_at' => now(),
                    ]);
                    $assignment->assessment_component_id = $component->id;

                    $submissions = DB::table('assignment_submissions')
                        ->where('assignment_id', $assignment->id)
                        ->whereNotNull('score')
                        ->get();

                    foreach ($submissions as $submission) {
                        $studyPlanItem = DB::table('study_plan_items as spi')
                            ->join('study_plans as sp', 'sp.id', '=', 'spi.study_plan_id')
                            ->leftJoin('grades as g', 'g.study_plan_item_id', '=', 'spi.id')
                            ->where('spi.course_class_id', $classId)
                            ->where('sp.student_id', $submission->student_id)
                            ->where('sp.status', 'confirmed')
                            ->where(fn ($query) => $query->whereNull('g.id')->orWhere('g.is_published', false))
                            ->select('spi.id')
                            ->first();

                        if (! $studyPlanItem) {
                            continue;
                        }

                        $existingScore = DB::table('assessment_scores')
                            ->where('assessment_component_id', $component->id)
                            ->where('study_plan_item_id', $studyPlanItem->id)
                            ->exists();
                        if ($existingScore) {
                            continue;
                        }

                        DB::table('assessment_scores')->insert([
                            'assessment_component_id' => $component->id,
                            'study_plan_item_id' => $studyPlanItem->id,
                            'score' => $submission->score,
                            'updated_by' => $submission->graded_by,
                            'created_at' => now(),
                            'updated_at' => now(),
                        ]);
                    }
                }
            }
        });
    }

    public function down(): void
    {
        // Backfilled links and scores are preserved to avoid deleting academic records.
    }
};
