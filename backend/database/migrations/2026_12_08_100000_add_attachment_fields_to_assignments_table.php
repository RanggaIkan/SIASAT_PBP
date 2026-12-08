<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('assignments', function (Blueprint $table) {
            $table->string('attachment_storage_file_id', 255)->nullable();
            $table->string('attachment_file_name', 255)->nullable();
            $table->string('attachment_file_mime_type', 127)->nullable();
            $table->unsignedBigInteger('attachment_file_size')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('assignments', function (Blueprint $table) {
            $table->dropColumn([
                'attachment_storage_file_id',
                'attachment_file_name',
                'attachment_file_mime_type',
                'attachment_file_size',
            ]);
        });
    }
};
