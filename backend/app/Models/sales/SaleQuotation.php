<?php

namespace App\Models\sales;

use App\Models\User;
use App\Models\softConfig\Company;
use App\Models\softConfig\Store;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

// One Sales Quotation (parts_bazar sell_quotation): a price offer, no stock or money moves
class SaleQuotation extends Model
{
    use SoftDeletes;

    protected $guarded = ['id'];

    protected $casts = [
        'quotation_date' => 'date:Y-m-d',
        'grand_total' => 'decimal:2',
        'overall_discount' => 'decimal:2',
        'total_with_overall_discount' => 'decimal:2',
        'vat_per' => 'decimal:2',
        'vat_amount' => 'decimal:2',
        'grand_total_with_vat' => 'decimal:2',
    ];

    public function details(): HasMany
    {
        return $this->hasMany(SaleQuotationDetail::class);
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
