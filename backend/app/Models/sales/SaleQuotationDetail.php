<?php

namespace App\Models\sales;

use App\Models\softConfig\Location;
use App\Models\softConfig\Product;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

// One product line of a Sales Quotation
class SaleQuotationDetail extends Model
{
    protected $guarded = ['id'];

    protected $casts = [
        'qty' => 'decimal:2',
        'purchase_price' => 'decimal:2',
        'sell_price' => 'decimal:2',
        'discount' => 'decimal:2',
        'total_amount' => 'decimal:2',
    ];

    public function quotation(): BelongsTo
    {
        return $this->belongsTo(SaleQuotation::class, 'sale_quotation_id');
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }
}
