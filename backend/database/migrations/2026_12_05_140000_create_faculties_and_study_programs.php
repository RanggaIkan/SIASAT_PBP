<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('faculties', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120)->unique();
            $table->timestamps();
        });

        Schema::create('study_programs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('faculty_id')->constrained()->restrictOnDelete();
            $table->string('name', 120);
            $table->timestamps();
            $table->unique(['faculty_id', 'name']);
        });

        Schema::table('students', function (Blueprint $table) {
            $table->foreignId('study_program_id')->nullable()->after('student_number');
        });

        Schema::table('lecturers', function (Blueprint $table) {
            $table->foreignId('faculty_id')->nullable()->after('lecturer_number');
        });

        $facultyNames = DB::table('lecturers')->distinct()->pluck('faculty')
            ->map(fn ($name) => trim((string) $name))
            ->filter()->unique()->values();

        if ($facultyNames->isEmpty()) {
            $facultyNames->push('Fakultas Teknologi Informasi');
        }

        foreach ($facultyNames as $name) {
            DB::table('faculties')->updateOrInsert(
                ['name' => $name],
                ['created_at' => now(), 'updated_at' => now()]
            );
        }

        $defaultFacultyId = DB::table('faculties')
            ->where('name', 'Fakultas Teknologi Informasi')
            ->value('id') ?? DB::table('faculties')->orderBy('id')->value('id');

        foreach (DB::table('students')->select('study_program')->distinct()->get() as $student) {
            $name = trim((string) $student->study_program);
            $name = $name !== '' ? $name : 'Program Studi Belum Ditentukan';

            DB::table('study_programs')->updateOrInsert(
                ['faculty_id' => $defaultFacultyId, 'name' => $name],
                ['created_at' => now(), 'updated_at' => now()]
            );
        }

        foreach (DB::table('students')->select('id', 'study_program')->get() as $student) {
            $name = trim((string) $student->study_program);
            $name = $name !== '' ? $name : 'Program Studi Belum Ditentukan';
            $programId = DB::table('study_programs')
                ->where('faculty_id', $defaultFacultyId)
                ->where('name', $name)
                ->value('id');
            DB::table('students')->where('id', $student->id)->update(['study_program_id' => $programId]);
        }

        foreach (DB::table('lecturers')->select('id', 'faculty')->get() as $lecturer) {
            $facultyName = trim((string) $lecturer->faculty);
            $facultyId = $facultyName !== ''
                ? DB::table('faculties')->where('name', $facultyName)->value('id')
                : null;
            $facultyId ??= $defaultFacultyId;
            DB::table('lecturers')->where('id', $lecturer->id)->update(['faculty_id' => $facultyId]);
        }

        Schema::table('students', function (Blueprint $table) {
            $table->unsignedBigInteger('study_program_id')->nullable(false)->change();
            $table->foreign('study_program_id')->references('id')->on('study_programs')->restrictOnDelete();
            $table->dropColumn('study_program');
        });

        Schema::table('lecturers', function (Blueprint $table) {
            $table->unsignedBigInteger('faculty_id')->nullable(false)->change();
            $table->foreign('faculty_id')->references('id')->on('faculties')->restrictOnDelete();
            $table->dropColumn('faculty');
        });
    }

    public function down(): void
    {
        Schema::table('students', function (Blueprint $table) {
            $table->string('study_program', 100)->nullable();
        });

        Schema::table('lecturers', function (Blueprint $table) {
            $table->string('faculty', 100)->nullable();
        });

        foreach (DB::table('students')->select('id', 'study_program_id')->get() as $student) {
            $name = DB::table('study_programs')->where('id', $student->study_program_id)->value('name');
            DB::table('students')->where('id', $student->id)->update(['study_program' => $name]);
        }

        foreach (DB::table('lecturers')->select('id', 'faculty_id')->get() as $lecturer) {
            $name = DB::table('faculties')->where('id', $lecturer->faculty_id)->value('name');
            DB::table('lecturers')->where('id', $lecturer->id)->update(['faculty' => $name]);
        }

        Schema::table('students', function (Blueprint $table) {
            $table->dropForeign(['study_program_id']);
            $table->dropColumn('study_program_id');
        });

        Schema::table('lecturers', function (Blueprint $table) {
            $table->dropForeign(['faculty_id']);
            $table->dropColumn('faculty_id');
        });

        Schema::dropIfExists('study_programs');
        Schema::dropIfExists('faculties');
    }
};
