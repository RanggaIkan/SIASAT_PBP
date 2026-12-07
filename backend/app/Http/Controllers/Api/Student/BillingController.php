<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Models\InvoicePayment;
use App\Services\BillingService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BillingController extends Controller
{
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
