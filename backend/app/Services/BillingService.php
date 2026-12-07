<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\InvoicePayment;
use App\Models\StudyPlan;
use App\Models\Student;
use App\Support\ApiResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

class BillingService
{
    public function issueForStudyPlan(StudyPlan $studyPlan): Invoice
    {
        $settings = DB::table('billing_settings')->first();
        if (! $settings || (float) $settings->rate_per_credit <= 0 || ! $settings->due_at) {
            ApiResponse::throwError('BILLING_NOT_CONFIGURED', 'Tarif SKS dan tenggat pembayaran belum diatur admin.', 409);
        }
        $invoice = Invoice::firstOrCreate(
            ['student_id' => $studyPlan->student_id, 'semester_id' => $studyPlan->semester_id],
            ['study_plan_id' => $studyPlan->id, 'base_spp' => 0, 'credits' => $studyPlan->total_credits, 'rate_per_credit' => $settings->rate_per_credit,
                'amount' => round($studyPlan->total_credits * (float) $settings->rate_per_credit, 2), 'due_at' => $settings->due_at]
        );
        if ($invoice->study_plan_id === null) {
            $invoice->update(['study_plan_id' => $studyPlan->id, 'credits' => $studyPlan->total_credits,
                'rate_per_credit' => $settings->rate_per_credit,
                'amount' => round((float) $invoice->base_spp + $studyPlan->total_credits * (float) $settings->rate_per_credit, 2)]);
        }
        return $invoice;
    }

    public function openPayment(Invoice $invoice, float $amount): array
    {
        $balance = $this->balance($invoice);
        if ($amount <= 0 || $amount > $balance) {
            ApiResponse::throwError('INVALID_PAYMENT_AMOUNT', 'Nominal pembayaran harus lebih dari 0 dan tidak melebihi sisa tagihan.', 422);
        }
        $orderId = 'SIASAT-'.$invoice->id.'-'.str()->uuid();
        $payment = $invoice->payments()->create(['order_id' => $orderId, 'amount' => $amount, 'status' => 'pending']);
        $response = Http::withBasicAuth((string) config('services.midtrans.server_key'), '')
            ->acceptJson()->post(rtrim(config('services.midtrans.base_url'), '/').'/snap/v1/transactions', [
                'transaction_details' => ['order_id' => $orderId, 'gross_amount' => (int) round($amount)],
                'customer_details' => ['first_name' => $invoice->student->user->name],
                'callbacks' => ['finish' => config('app.frontend_url', config('app.url')).'/student/billing'],
            ]);
        if (! $response->successful() || ! $response->json('token')) {
            $payment->update(['status' => 'failed']);
            ApiResponse::throwError('PAYMENT_GATEWAY_ERROR', 'Midtrans tidak dapat membuat transaksi. Coba lagi.', 502);
        }
        $payment->update(['gateway_payload' => ['token' => $response->json('token'), 'redirect_url' => $response->json('redirect_url')]]);
        return ['payment' => $payment->fresh(), 'token' => $response->json('token'), 'redirect_url' => $response->json('redirect_url')];
    }

    public function handleNotification(array $data): void
    {
        $payment = InvoicePayment::where('order_id', $data['order_id'] ?? '')->first();
        if (! $payment) return;
        $expected = hash('sha512', ($data['order_id'] ?? '').($data['status_code'] ?? '').($data['gross_amount'] ?? '').config('services.midtrans.signature_secret'));
        if (! hash_equals($expected, (string) ($data['signature_key'] ?? ''))) {
            ApiResponse::throwError('INVALID_PAYMENT_SIGNATURE', 'Signature notifikasi Midtrans tidak valid.', 403);
        }
        DB::transaction(function () use ($payment, $data) {
            $payment = InvoicePayment::whereKey($payment->id)->lockForUpdate()->firstOrFail();
            if ($payment->status === 'settlement') return;
            $status = $data['transaction_status'] ?? 'pending';
            if (in_array($status, ['settlement', 'capture'], true) && ($data['status_code'] ?? null) === '200' && ($data['fraud_status'] ?? 'accept') === 'accept') {
                if ((int) round((float) $data['gross_amount']) !== (int) round((float) $payment->amount)) return;
                $payment->update(['status' => 'settlement', 'transaction_id' => $data['transaction_id'] ?? null, 'payment_type' => $data['payment_type'] ?? null, 'paid_at' => now(), 'gateway_payload' => $data]);
            } elseif (in_array($status, ['deny', 'cancel', 'expire'], true)) {
                $payment->update(['status' => $status, 'gateway_payload' => $data]);
            }
        });
    }

    public function verifyWithGateway(InvoicePayment $payment): void
    {
        $response = Http::withBasicAuth((string) config('services.midtrans.server_key'), '')
            ->get(rtrim(config('services.midtrans.core_url'), '/').'/v2/'.$payment->order_id.'/status');
        if (! $response->successful()) {
            ApiResponse::throwError('PAYMENT_STATUS_UNAVAILABLE', 'Status pembayaran belum dapat diverifikasi. Coba lagi.', 502);
        }
        $data = $response->json();
        $data['signature_key'] = hash('sha512', ($data['order_id'] ?? '').($data['status_code'] ?? '').($data['gross_amount'] ?? '').config('services.midtrans.signature_secret'));
        $this->handleNotification($data);
    }

    public function balance(Invoice $invoice): float
    {
        $paid = $invoice->payments()->where('status', 'settlement')->sum('amount');
        return max(0, round((float) $invoice->amount + (float) $invoice->late_fee - (float) $paid, 2));
    }

    public function applyLateFee(Invoice $invoice): void
    {
        if (now()->lessThanOrEqualTo($invoice->due_at)) return;
        $months = max(1, $invoice->due_at->diffInMonths(now()));
        $base = max(0, (float) $invoice->amount - (float) $invoice->payments()->where('status', 'settlement')->sum('amount'));
        $fee = min($base * 0.05, $base * 0.01 * $months);
        $invoice->update(['late_fee' => round($fee, 2)]);
    }
}
