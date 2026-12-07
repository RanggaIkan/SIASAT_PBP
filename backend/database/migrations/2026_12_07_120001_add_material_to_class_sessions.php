<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('class_sessions', function (Blueprint $table) {
            $table->string('material_storage_file_id')->nullable()->after('topic');
            $table->string('material_file_name')->nullable()->after('material_storage_file_id');
            $table->string('material_file_mime_type', 127)->nullable()->after('material_file_name');
            $table->unsignedBigInteger('material_file_size')->nullable()->after('material_file_mime_type');
            $table->string('material_url', 2048)->nullable()->after('material_file_size');
        });
    }

    public function down(): void
    {
        Schema::table('class_sessions', function (Blueprint $table) {
            $table->dropColumn([
                'material_storage_file_id',
                'material_file_name',
                'material_file_mime_type',
                'material_file_size',
                'material_url',
            ]);
        });
    }
};
