<?php

namespace App\Http\Controllers\api\inventory;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\inventory\ProductAssemblyRequest;
use App\Models\inventory\ProductAssembly;
use App\Services\inventory\ProductAssemblyService;
use App\Services\inventory\StockTransferService;
use App\Services\purchase\PurchaseService;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;

class ProductAssemblyController extends Controller
{
    public function __construct(private ProductAssemblyService $service)
    {
        $this->middleware('permission:product-assembly.create|product-assembly.view|product-assembly.edit|product-assembly.delete|product-assembly.approve|product-assembly.reverse')
            ->only('index', 'show');
        $this->middleware('permission:product-assembly.create|product-assembly.edit')->only('searchBarcodes', 'searchProducts');
        $this->middleware('permission:product-assembly.create')->only('store');
        $this->middleware('permission:product-assembly.edit')->only('update');
        $this->middleware('permission:product-assembly.delete')->only('destroy');
        $this->middleware('permission:product-assembly.approve')->only('approve');
        $this->middleware('permission:product-assembly.reverse')->only('reverse');
    }

    public function index(Request $request)
    {
        $filters = $request->only('type', 'entry_no', 'entry_date', 'product_name', 'barcode', 'status');
        $rows = $this->service->getRows($filters, $request->get('per_page'));

        return ApiResponse::success(['data' => $rows->items(), 'total' => $rows->total()], 'Entries retrieve successfully');
    }

    // barcodes of the company with stock (assemble parts / the product to disassemble)
    public function searchBarcodes(Request $request, StockTransferService $transfers)
    {
        $term = trim((string) $request->get('term'));
        if (mb_strlen($term) < 2) {
            return ApiResponse::success([], 'Type at least 2 characters');
        }
        $companyId = $request->integer('company_id') ?: null;

        return ApiResponse::success($transfers->searchBarcodes($term, $companyId), 'Barcodes');
    }

    // products by part number (the product to assemble / disassembled parts)
    public function searchProducts(Request $request, PurchaseService $purchases)
    {
        $term = trim((string) $request->get('term', ''));
        if ($term === '') {
            return ApiResponse::success([], 'Products');
        }
        return ApiResponse::success($purchases->searchProducts($term), 'Products');
    }

    public function store(ProductAssemblyRequest $request)
    {
        try {
            $entry = $this->service->create($request->validated());
            return ApiResponse::success(['id' => $entry->id], 'Saved Successfully.', 201);
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function show(int $id)
    {
        try {
            return ApiResponse::success($this->service->getEntry($id), 'Entry retrieve successfully');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function update(ProductAssemblyRequest $request, ProductAssembly $productAssembly)
    {
        try {
            $entry = $this->service->update($productAssembly, $request->validated());
            return ApiResponse::success(['id' => $entry->id], 'Updated Successfully.');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function approve(ProductAssembly $productAssembly)
    {
        try {
            $this->service->approve($productAssembly);
            return ApiResponse::success(null, 'Approved Successfully');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function reverse(Request $request, ProductAssembly $productAssembly)
    {
        $request->validate(
            ['reverse_remarks' => ['required', 'string', 'max:255']],
            ['reverse_remarks.required' => 'Please Enter Remarks']
        );

        try {
            $this->service->reverse($productAssembly, $request->input('reverse_remarks'));
            return ApiResponse::success(null, 'Reversed Successfully');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function destroy(ProductAssembly $productAssembly)
    {
        try {
            $this->service->delete($productAssembly);
            return ApiResponse::success(null, 'Deleted successfully');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    // Not found goes back as 404, a business rule error as 422 with its message,
    // any other error is logged and a general message is sent
    private function errorResponse(\Exception $e)
    {
        if ($e instanceof ModelNotFoundException) {
            return ApiResponse::error('Entry not found', 404);
        }
        if ($e instanceof \RuntimeException) {
            return ApiResponse::error($e->getMessage(), 422);
        }

        report($e);
        return ApiResponse::serverError('Something went wrong, please try again');
    }
}
