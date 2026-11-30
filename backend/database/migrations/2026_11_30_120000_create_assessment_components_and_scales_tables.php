<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assessment_components', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignId('course_class_id')->constrained('course_classes')->cascadeOnDelete();
            $table->string('name', 120);
            $table->decimal('weight', 5, 2);
            $table->unsignedSmallInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['course_class_id', 'position'], 'ac_class_position_unique');
        });

        Schema::create('assessment_scores', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignId('assessment_component_id')->constrained('assessment_components')->cascadeOnDelete();
            $table->foreignId('study_plan_item_id')->constrained('study_plan_items')->cascadeOnDelete();
            $table->decimal('score', 5, 2);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['assessment_component_id', 'study_plan_item_id'], 'as_component_plan_item_unique');
        });

        Schema::create('grade_scale_ranges', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignId('course_class_id')->constrained('course_classes')->cascadeOnDelete();
            $table->string('grade_letter', 2);
            $table->decimal('min_score', 5, 2);
            $table->decimal('grade_point', 3, 2);
            $table->timestamps();
            $table->unique(['course_class_id', 'grade_letter'], 'gsr_class_letter_unique');
        });

        Schema::table('grades', function (Blueprint $table) {
            $table->string('recommended_grade_letter', 2)->nullable()->after('grade_letter');
            $table->string('override_reason', 500)->nullable()->after('recommended_grade_letter');
        });
    }

    public function down(): void
    {
        Schema::table('grades', function (Blueprint $table) {
            $table->dropColumn(['recommended_grade_letter', 'override_reason']);
        });

        Schema::dropIfExists('grade_scale_ranges');
        Schema::dropIfExists('assessment_scores');
        Schema::dropIfExists('assessment_components');
    }
};
