<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('assignments', function (Blueprint $table) {
            $table->foreignId('assessment_component_id')
                ->nullable()
                ->after('course_class_id')
                ->constrained('assessment_components')
                ->restrictOnDelete();
            $table->unique('assessment_component_id', 'assignments_component_unique');
        });
    }

    public function down(): void
    {
        Schema::table('assignments', function (Blueprint $table) {
            $table->dropUnique('assignments_component_unique');
            $table->dropConstrainedForeignId('assessment_component_id');
        });
    }
};
