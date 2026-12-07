<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InvoicePayment extends Model
{
    protected $fillable = ['invoice_id', 'order_id', 'transaction_id', 'amount', 'status', 'payment_type', 'paid_at', 'gateway_payload'];

    protected function casts(): array { return ['gateway_payload' => 'array', 'paid_at' => 'datetime', 'amount' => 'decimal:2']; }
    public function invoice(): BelongsTo { return $this->belongsTo(Invoice::class); }
}
