<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// The product lines of a Sales Quotation
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sale_quotation_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sale_quotation_id')->constrained('sale_quotations')->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('products');
            $table->foreignId('location_id')->nullable()->constrained('locations');
            $table->string('unit')->nullable();
            $table->decimal('qty', 15, 2);
            $table->decimal('purchase_price', 15, 2)->default(0);
            $table->decimal('sell_price', 15, 2)->default(0);
            $table->decimal('discount', 15, 2)->default(0)->comment('amount off the line');
            $table->decimal('total_amount', 15, 2)->default(0)->comment('qty x sell price - discount');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sale_quotation_details');
    }
};
