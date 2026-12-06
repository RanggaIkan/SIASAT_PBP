<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('assignment_submissions', function (Blueprint $table) {
            $table->string('drive_url', 2048)->nullable()->change();
            $table->string('storage_file_id', 255)->nullable()->unique();
            $table->string('file_name', 255)->nullable();
            $table->string('file_mime_type', 120)->nullable();
            $table->unsignedBigInteger('file_size')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('assignment_submissions', function (Blueprint $table) {
            $table->dropUnique(['storage_file_id']);
            $table->dropColumn(['storage_file_id', 'file_name', 'file_mime_type', 'file_size']);
            $table->string('drive_url', 2048)->nullable(false)->change();
        });
    }
};
