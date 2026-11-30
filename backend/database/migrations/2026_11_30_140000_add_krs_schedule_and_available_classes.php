<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('semesters', function (Blueprint $table) {
            $table->json('enrollment_days')->nullable()->after('enrollment_end_at');
            $table->time('enrollment_daily_start_time')->nullable()->after('enrollment_days');
            $table->time('enrollment_daily_end_time')->nullable()->after('enrollment_daily_start_time');
        });

        Schema::create('semester_available_classes', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->foreignId('semester_id')->constrained('semesters')->cascadeOnDelete();
            $table->foreignId('course_class_id')->constrained('course_classes')->cascadeOnDelete();
            $table->timestamps();
            $table->primary(['semester_id', 'course_class_id'], 'semester_available_classes_pk');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('semester_available_classes');

        Schema::table('semesters', function (Blueprint $table) {
            $table->dropColumn([
                'enrollment_days',
                'enrollment_daily_start_time',
                'enrollment_daily_end_time',
            ]);
        });
    }
};
