<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('semesters', function (Blueprint $table) {
            $table->dateTime('enrollment_start_at')->nullable()->change();
            $table->dateTime('enrollment_end_at')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('semesters', function (Blueprint $table) {
            $table->dateTime('enrollment_start_at')->nullable(false)->change();
            $table->dateTime('enrollment_end_at')->nullable(false)->change();
        });
    }
};
