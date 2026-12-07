<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Invoice extends Model
{
    protected $fillable = ['student_id', 'semester_id', 'study_plan_id', 'base_spp', 'credits', 'rate_per_credit', 'amount', 'late_fee', 'due_at'];

    protected function casts(): array
    {
        return ['due_at' => 'datetime', 'amount' => 'decimal:2', 'base_spp' => 'decimal:2', 'rate_per_credit' => 'decimal:2', 'late_fee' => 'decimal:2'];
    }

    public function payments(): HasMany { return $this->hasMany(InvoicePayment::class); }
    public function student(): BelongsTo { return $this->belongsTo(Student::class); }
    public function semester(): BelongsTo { return $this->belongsTo(Semester::class); }
}
