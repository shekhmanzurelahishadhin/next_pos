<?php

namespace App\Http\Controllers\api\sales;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Http\Requests\sales\SaleQuotationRequest;
use App\Models\sales\SaleQuotation;
use App\Services\sales\SaleQuotationService;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Request;

class SaleQuotationController extends Controller
{
    public function __construct(private SaleQuotationService $service)
    {
        $this->middleware('permission:sale-quotation.create|sale-quotation.view|sale-quotation.edit|sale-quotation.delete')
            ->only('index', 'show');
        $this->middleware('permission:sale-quotation.create|sale-quotation.edit')->only('searchProducts', 'searchCustomers');
        $this->middleware('permission:sale-quotation.create')->only('store');
        $this->middleware('permission:sale-quotation.edit')->only('update');
        $this->middleware('permission:sale-quotation.delete')->only('destroy');
    }

    // Manage Sales Quotation: one row per product line
    public function index(Request $request)
    {
        $filters = $request->only('quotation_no', 'memo_no', 'company_id', 'customer_name', 'store_id', 'location_name',
            'car_no', 'quotation_date', 'product_name', 'part_number');
        $rows = $this->service->getRows($filters, $request->get('per_page'));

        return ApiResponse::success(['data' => $rows->items(), 'total' => $rows->total()], 'Quotations retrieve successfully');
    }

    // products by part number with the stock of the store / location
    public function searchProducts(Request $request)
    {
        $term = trim((string) $request->get('term', ''));
        if (mb_strlen($term) < 2) {
            return ApiResponse::success([], 'Type at least 2 characters');
        }
        $storeId = $request->integer('store_id') ?: null;
        $locationId = $request->integer('location_id') ?: null;

        return ApiResponse::success($this->service->searchProducts($term, $storeId, $locationId), 'Products');
    }

    // customers by name or phone
    public function searchCustomers(Request $request)
    {
        $term = trim((string) $request->get('term', ''));
        return ApiResponse::success($this->service->searchCustomers($term), 'Customers');
    }

    public function store(SaleQuotationRequest $request)
    {
        try {
            $quotation = $this->service->create($request->validated());
            return ApiResponse::success(['id' => $quotation->id, 'quotation_no' => $quotation->quotation_no], 'Data saved successfully.', 201);
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function show(int $id)
    {
        try {
            return ApiResponse::success($this->service->getQuotation($id), 'Quotation retrieve successfully');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function update(SaleQuotationRequest $request, SaleQuotation $saleQuotation)
    {
        try {
            $quotation = $this->service->update($saleQuotation, $request->validated());
            return ApiResponse::success(['id' => $quotation->id, 'quotation_no' => $quotation->quotation_no], 'Quotation updated successfully.');
        } catch (\Exception $e) {
            return $this->errorResponse($e);
        }
    }

    public function destroy(SaleQuotation $saleQuotation)
    {
        try {
            $this->service->delete($saleQuotation);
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
            return ApiResponse::error('Quotation not found', 404);
        }
        if ($e instanceof \RuntimeException) {
            return ApiResponse::error($e->getMessage(), 422);
        }

        report($e);
        return ApiResponse::serverError('Something went wrong, please try again');
    }
}
