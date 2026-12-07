<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use App\Models\StudyPlan;
use App\Services\BillingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Carbon\CarbonImmutable;

class BillingSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        return ApiResponse::success(['settings' => DB::table('billing_settings')->first()]);
    }

    public function update(Request $request, BillingService $billing): JsonResponse
    {
        $data = $request->validate(['rate_per_credit' => ['required', 'numeric', 'gt:0'], 'base_spp' => ['required', 'numeric', 'min:0'], 'due_at' => ['required', 'date', 'after:now']]);
        $dueAt = CarbonImmutable::parse($data['due_at'])->utc()->format('Y-m-d H:i:s');
        DB::table('billing_settings')->updateOrInsert(['id' => 1], [
            'rate_per_credit' => $data['rate_per_credit'],
            'base_spp' => $data['base_spp'],
            'due_at' => $dueAt,
            'updated_at' => now(),
            'created_at' => now(),
        ]);
        StudyPlan::query()->where('status', 'confirmed')->whereNotExists(fn ($query) => $query->selectRaw('1')->from('invoices')
            ->whereColumn('invoices.student_id', 'study_plans.student_id')->whereColumn('invoices.semester_id', 'study_plans.semester_id'))
            ->each(fn (StudyPlan $plan) => $billing->issueForStudyPlan($plan));
        return ApiResponse::success(['settings' => DB::table('billing_settings')->first()]);
    }
}
