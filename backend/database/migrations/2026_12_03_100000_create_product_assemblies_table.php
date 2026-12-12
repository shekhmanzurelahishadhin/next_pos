<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Assemble / Disassemble, like erp assemble_product and product_disassembly in one module:
// Assemble    = parts (barcodes) go out, one new product comes in under a new barcode
// Disassemble = one product (barcode) goes out, its parts come in under new barcodes
// The stock moves only on approve; an approved entry can be reversed while its new stock is untouched.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('product_assemblies', function (Blueprint $table) {
            $table->id();
            $table->tinyInteger('type')->comment('1 = assemble, 2 = disassemble');
            $table->unsignedInteger('max_sl_no')->comment('serial inside the type');
            $table->string('entry_no')->unique()->comment('ASM-00001 / DSA-00001');
            $table->date('entry_date');
            $table->foreignId('company_id')->nullable()->constrained('companies');
            $table->foreignId('product_id')->constrained('products')->comment('the main product');
            $table->string('barcode')->nullable()->comment('assemble: new barcode made on approve, disassemble: the barcode taken apart');
            $table->foreignId('store_id')->constrained('stores')->comment('assemble: where the made product goes, disassemble: where the parts go');
            $table->foreignId('location_id')->nullable()->constrained('locations');
            $table->decimal('qty', 15, 2);
            $table->decimal('unit_price', 15, 2)->default(0)->comment('purchase price of one main product');
            $table->decimal('total_price', 15, 2)->default(0);
            $table->string('remarks')->nullable();
            $table->tinyInteger('status')->default(0)->comment('0 = pending, 1 = approved, 2 = reversed');
            $table->string('reverse_remarks')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users');
            $table->foreignId('updated_by')->nullable()->constrained('users');
            $table->foreignId('approved_by')->nullable()->constrained('users');
            $table->timestamp('approved_at')->nullable();
            $table->foreignId('reversed_by')->nullable()->constrained('users');
            $table->timestamp('reversed_at')->nullable();
            $table->timestamps();
            $table->unique(['type', 'max_sl_no']);
        });

        Schema::create('product_assembly_details', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_assembly_id')->constrained('product_assemblies')->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('products');
            $table->string('barcode')->nullable()->comment('assemble: the part barcode used, disassemble: new barcode made on approve');
            $table->foreignId('store_id')->nullable()->constrained('stores')->comment('assemble: store of the part barcode');
            $table->foreignId('location_id')->nullable()->constrained('locations');
            $table->decimal('qty', 15, 2);
            $table->decimal('unit_price', 15, 2)->default(0);
            $table->decimal('total_price', 15, 2)->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_assembly_details');
        Schema::dropIfExists('product_assemblies');
    }
};
