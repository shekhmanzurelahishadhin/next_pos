<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Sales Quotation, like parts_bazar sell_quotation (the header; its lines are in sale_quotation_details).
// A quotation is only a price offer: no stock moves, no journal, no customer due.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sale_quotations', function (Blueprint $table) {
            $table->id();
            $table->unsignedInteger('max_sl_no');
            $table->unsignedInteger('company_sl_no');
            $table->string('quotation_no')->unique();
            $table->date('quotation_date');
            $table->string('memo_no')->nullable();
            $table->foreignId('company_id')->constrained('companies');
            $table->foreignId('store_id')->constrained('stores');
            $table->foreignId('customer_id')->constrained('customers');
            $table->string('mobile_no')->nullable();
            $table->string('car_name')->nullable();
            $table->string('car_no')->nullable();
            $table->decimal('grand_total', 15, 2)->default(0)->comment('sum of the line totals');
            $table->decimal('overall_discount', 15, 2)->default(0);
            $table->decimal('total_with_overall_discount', 15, 2)->default(0);
            $table->decimal('vat_per', 6, 2)->default(0);
            $table->decimal('vat_amount', 15, 2)->default(0);
            $table->decimal('grand_total_with_vat', 15, 2)->default(0)->comment('net total');
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->foreignId('updated_by')->nullable()->constrained('users');
            $table->timestamps();
            $table->softDeletes();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sale_quotations');
    }
};
