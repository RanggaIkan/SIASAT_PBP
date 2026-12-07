<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Models\InvoicePayment;
use App\Models\Semester;
use App\Services\BillingService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BillingController extends Controller
{
    public function registration(Request $request): JsonResponse
    {
        $semester = Semester::where('is_active', true)->first();
        $settings = \Illuminate\Support\Facades\DB::table('billing_settings')->first();
        $invoice = $semester ? Invoice::where('student_id', $request->user()->student->id)->where('semester_id', $semester->id)->first() : null;
        if ($invoice) $invoice->balance = app(BillingService::class)->balance($invoice);
        return ApiResponse::success(['semester' => $semester, 'base_spp' => (float) ($settings->base_spp ?? 0), 'invoice' => $invoice]);
    }

    public function registerSemester(Request $request): JsonResponse
    {
        $semester = Semester::where('is_active', true)->firstOrFail();
        $settings = \Illuminate\Support\Facades\DB::table('billing_settings')->first();
        if (! $settings || (float) $settings->base_spp <= 0 || ! $settings->due_at) return ApiResponse::error('SPP_NOT_CONFIGURED', 'SPP semester aktif belum diatur admin.', 409);
        $invoice = Invoice::firstOrCreate(['student_id' => $request->user()->student->id, 'semester_id' => $semester->id],
            ['study_plan_id' => null, 'base_spp' => $settings->base_spp, 'credits' => 0, 'rate_per_credit' => $settings->rate_per_credit, 'amount' => $settings->base_spp, 'due_at' => $settings->due_at]);
        return ApiResponse::success(['invoice' => $invoice, 'semester' => $semester], 'Registrasi semester dibuat.', 201);
    }

    public function index(Request $request, BillingService $billing): JsonResponse
    {
        $student = $request->user()->student;
        $invoices = Invoice::with(['semester', 'payments' => fn ($q) => $q->latest()])->where('student_id', $student->id)->latest()->get();
        foreach ($invoices as $invoice) {
            $billing->applyLateFee($invoice);
            $invoice->balance = $billing->balance($invoice);
        }
        return ApiResponse::success(['invoices' => $invoices, 'client_key' => config('services.midtrans.client_key'), 'snap_url' => config('services.midtrans.base_url').'/snap/snap.js']);
    }

    public function pay(Request $request, int $invoiceId, BillingService $billing): JsonResponse
    {
        $data = $request->validate(['amount' => ['required', 'numeric', 'gt:0']]);
        $invoice = Invoice::where('student_id', $request->user()->student->id)->findOrFail($invoiceId);
        $billing->applyLateFee($invoice);
        return ApiResponse::success($billing->openPayment($invoice->load('student.user'), (float) $data['amount']));
    }

    public function verifyPayment(Request $request, string $orderId, BillingService $billing): JsonResponse
    {
        $payment = InvoicePayment::where('order_id', $orderId)
            ->whereHas('invoice', fn ($q) => $q->where('student_id', $request->user()->student->id))
            ->firstOrFail();
        $billing->verifyWithGateway($payment);
        return ApiResponse::success(['payment' => $payment->fresh(), 'balance' => $billing->balance($payment->invoice)]);
    }

    public function resumePayment(Request $request, string $orderId): JsonResponse
    {
        $payment = InvoicePayment::where('order_id', $orderId)
            ->where('status', 'pending')
            ->whereHas('invoice', fn ($q) => $q->where('student_id', $request->user()->student->id))
            ->firstOrFail();
        $token = $payment->gateway_payload['token'] ?? null;
        if (! $token) {
            return ApiResponse::error('PAYMENT_TOKEN_EXPIRED', 'Transaksi ini tidak bisa dilanjutkan. Buat pembayaran baru.', 409);
        }
        return ApiResponse::success(['order_id' => $payment->order_id, 'token' => $token]);
    }
}
