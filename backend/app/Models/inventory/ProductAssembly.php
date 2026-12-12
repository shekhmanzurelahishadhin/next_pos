<?php

namespace App\Models\inventory;

use App\Models\User;
use App\Models\softConfig\Company;
use App\Models\softConfig\Location;
use App\Models\softConfig\Product;
use App\Models\softConfig\Store;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

// One Assemble or Disassemble entry
class ProductAssembly extends Model
{
    const ASSEMBLE = 1;
    const DISASSEMBLE = 2;

    const PENDING = 0;
    const APPROVED = 1;
    const REVERSED = 2;

    protected $guarded = ['id'];

    protected $casts = [
        'entry_date' => 'date:Y-m-d',
        'qty' => 'decimal:2',
        'unit_price' => 'decimal:2',
        'total_price' => 'decimal:2',
        'approved_at' => 'datetime',
        'reversed_at' => 'datetime',
    ];

    // entry_point of the inventories rows
    public function entryPoint(): string
    {
        if ($this->type == self::ASSEMBLE) {
            return 'assemble';
        }
        return 'disassemble';
    }

    public function details(): HasMany
    {
        return $this->hasMany(ProductAssemblyDetail::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function location(): BelongsTo
    {
        return $this->belongsTo(Location::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }

    public function reversedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reversed_by');
    }
}
