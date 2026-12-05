<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('lecturer_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lecturer_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('email', 254)->nullable();
            $table->string('bank_name', 80)->nullable();
            $table->string('bank_account_name', 120)->nullable();
            $table->text('bank_account_number')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lecturer_profiles');
    }
};
