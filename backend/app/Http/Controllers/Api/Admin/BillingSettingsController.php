<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BillingSettingsController extends Controller
{
    public function show(): JsonResponse
    {
        return ApiResponse::success(['settings' => DB::table('billing_settings')->first()]);
    }

    public function update(Request $request): JsonResponse
    {
        $data = $request->validate(['rate_per_credit' => ['required', 'numeric', 'gt:0'], 'due_at' => ['required', 'date', 'after:now']]);
        DB::table('billing_settings')->updateOrInsert(['id' => 1], [...$data, 'updated_at' => now(), 'created_at' => now()]);
        return ApiResponse::success(['settings' => DB::table('billing_settings')->first()]);
    }
}
