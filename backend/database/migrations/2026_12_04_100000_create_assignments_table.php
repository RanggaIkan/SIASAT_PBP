<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assignments', function (Blueprint $table) {
            $table->engine = 'InnoDB';
            $table->id();
            $table->foreignId('course_class_id')->constrained('course_classes')->restrictOnDelete();
            $table->string('title', 180);
            $table->text('description')->nullable();
            $table->dateTime('due_at');
            $table->string('drive_url', 2048)->nullable();
            $table->timestamps();

            $table->index(['course_class_id', 'due_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assignments');
    }
};
