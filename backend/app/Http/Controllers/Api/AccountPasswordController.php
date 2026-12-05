<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Account\ChangeAccountPasswordRequest;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class AccountPasswordController extends Controller
{
    public function update(ChangeAccountPasswordRequest $request): JsonResponse
    {
        $request->user()->update([
            'password' => $request->validated('password'),
        ]);

        return ApiResponse::success(null, 'Kata sandi berhasil diubah.');
    }
}
