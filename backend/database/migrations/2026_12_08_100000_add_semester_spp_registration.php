<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('billing_settings', function (Blueprint $table) {
            $table->decimal('base_spp', 12, 2)->default(0)->after('rate_per_credit');
        });
        Schema::table('invoices', function (Blueprint $table) {
            $table->foreignId('study_plan_id')->nullable()->change();
            $table->decimal('base_spp', 12, 2)->default(0)->after('study_plan_id');
        });
    }

    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropColumn('base_spp');
            $table->foreignId('study_plan_id')->nullable(false)->change();
        });
        Schema::table('billing_settings', fn (Blueprint $table) => $table->dropColumn('base_spp'));
    }
};
