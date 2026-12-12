<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Overall discount and VAT of a sale, like parts_bazar sell_items:
// total_with_overall_discount = grand_total - overall_discount
// vat_amount = total_with_overall_discount x vat_per / 100
// grand_total_with_vat = total_with_overall_discount + vat_amount (what the customer pays)
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->decimal('overall_discount', 14, 2)->default(0)->after('grand_total');
            $table->decimal('total_with_overall_discount', 14, 2)->default(0)->after('overall_discount');
            $table->decimal('vat_per', 6, 2)->default(0)->after('total_with_overall_discount');
            $table->decimal('vat_amount', 14, 2)->default(0)->after('vat_per');
            $table->decimal('grand_total_with_vat', 14, 2)->default(0)->after('vat_amount');
        });

        // old sales had no discount or VAT: the customer pays the grand total
        DB::table('sales')->update([
            'total_with_overall_discount' => DB::raw('grand_total'),
            'grand_total_with_vat' => DB::raw('grand_total'),
        ]);
    }

    public function down(): void
    {
        Schema::table('sales', function (Blueprint $table) {
            $table->dropColumn(['overall_discount', 'total_with_overall_discount', 'vat_per', 'vat_amount', 'grand_total_with_vat']);
        });
    }
};
