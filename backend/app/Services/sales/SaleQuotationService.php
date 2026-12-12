<?php

namespace App\Services\sales;

use App\Models\sales\SaleQuotation;
use App\Models\softConfig\Store;
use App\Services\purchase\PurchaseService;
use App\Services\softConfig\ScrollCodeService;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

// Sales Quotation like parts_bazar SellQuotationController.
// Only a price offer: no stock, journal or customer due is touched.
class SaleQuotationService
{
    public function __construct(
        private ScrollCodeService $scrollCodes,
        private SaleService $sales,
        private PurchaseService $purchases
    ) {
    }

    // Manage Sales Quotation: one row per product line, the header is merged on the page
    public function getRows(array $filters = [], $perPage = 10)
    {
        $query = DB::table('sale_quotation_details')
            ->join('sale_quotations', 'sale_quotations.id', '=', 'sale_quotation_details.sale_quotation_id')
            ->join('products', 'products.id', '=', 'sale_quotation_details.product_id')
            ->leftJoin('companies', 'companies.id', '=', 'sale_quotations.company_id')
            ->leftJoin('customers', 'customers.id', '=', 'sale_quotations.customer_id')
            ->leftJoin('stores', 'stores.id', '=', 'sale_quotations.store_id')
            ->leftJoin('locations', 'locations.id', '=', 'sale_quotation_details.location_id')
            ->whereNull('sale_quotations.deleted_at')
            ->select(
                'sale_quotation_details.id',
                'sale_quotation_details.sale_quotation_id',
                'sale_quotation_details.qty',
                'sale_quotation_details.sell_price',
                'sale_quotation_details.discount',
                'sale_quotation_details.total_amount',
                'sale_quotations.quotation_no',
                'sale_quotations.quotation_date',
                'sale_quotations.memo_no',
                'sale_quotations.car_no',
                'sale_quotations.grand_total_with_vat',
                'companies.name as company_name',
                'customers.name as customer_name',
                'customers.phone as customer_phone',
                'stores.name as store_name',
                'locations.name as location_name',
                'products.name as product_name',
                'products.part_number'
            );

        // a company user can only see the quotations of own company
        $ownCompanyId = $this->ownCompanyId();
        if ($ownCompanyId) {
            $query->where('sale_quotations.company_id', $ownCompanyId);
        }

        if (!empty($filters['quotation_no'])) {
            $query->where('sale_quotations.quotation_no', 'like', '%' . $filters['quotation_no'] . '%');
        }
        if (!empty($filters['memo_no'])) {
            $query->where('sale_quotations.memo_no', 'like', '%' . $filters['memo_no'] . '%');
        }
        if (!empty($filters['company_id'])) {
            $query->where('sale_quotations.company_id', $filters['company_id']);
        }
        if (!empty($filters['customer_name'])) {
            // one box searches the customer name and phone
            $customer = $filters['customer_name'];
            $query->where(function ($where) use ($customer) {
                $where->where('customers.name', 'like', '%' . $customer . '%')
                    ->orWhere('customers.phone', 'like', '%' . $customer . '%');
            });
        }
        if (!empty($filters['store_id'])) {
            $query->where('sale_quotations.store_id', $filters['store_id']);
        }
        if (!empty($filters['location_name'])) {
            $query->where('locations.name', 'like', '%' . $filters['location_name'] . '%');
        }
        if (!empty($filters['car_no'])) {
            $query->where('sale_quotations.car_no', 'like', '%' . $filters['car_no'] . '%');
        }
        if (!empty($filters['quotation_date'])) {
            $query->whereDate('sale_quotations.quotation_date', $filters['quotation_date']);
        }
        if (!empty($filters['product_name'])) {
            $query->where('products.name', 'like', '%' . $filters['product_name'] . '%');
        }
        if (!empty($filters['part_number'])) {
            $query->where('products.part_number', 'like', '%' . $filters['part_number'] . '%');
        }

        if (!$perPage) {
            $perPage = 10;
        }

        return $query->orderByDesc('sale_quotations.id')->orderBy('sale_quotation_details.id')->paginate($perPage);
    }

    public function getQuotation(int $id): SaleQuotation
    {
        $query = SaleQuotation::with([
            'details.product:id,name,part_number',
            'details.location:id,name',
            'customer:id,name,phone,address',
            'company:id,name,address,phone,email',
            'store:id,name',
            'createdBy:id,name',
        ]);

        $ownCompanyId = $this->ownCompanyId();
        if ($ownCompanyId) {
            $query->where('company_id', $ownCompanyId);
        }

        return $query->findOrFail($id);
    }

    // products by part number with the stock of the picked store / location (parts_bazar jquery_showprodCodeSearch)
    public function searchProducts(string $term, ?int $storeId, ?int $locationId): array
    {
        return $this->purchases->searchProducts($term, $storeId, $locationId);
    }

    // customer autocomplete by name or phone, same list as the sale form
    public function searchCustomers(string $term): array
    {
        return $this->sales->searchCustomers($term);
    }

    public function create(array $data): SaleQuotation
    {
        return DB::transaction(function () use ($data) {
            $store = $this->store($data['store_id']);

            $header = $this->headerData($data);
            $header['company_id'] = $store->company_id;
            $header['quotation_no'] = $this->scrollCodes->nextNumber('sales_quotation', $data['quotation_date']);
            $header['max_sl_no'] = (int) SaleQuotation::withTrashed()->max('max_sl_no') + 1;
            $header['company_sl_no'] = (int) SaleQuotation::withTrashed()->where('company_id', $store->company_id)->max('company_sl_no') + 1;
            $header['created_by'] = Auth::id();

            $quotation = SaleQuotation::create($header);
            $this->saveLines($quotation, $data['items']);

            return $quotation;
        });
    }

    public function update(SaleQuotation $quotation, array $data): SaleQuotation
    {
        $this->checkOwnCompany($quotation);

        return DB::transaction(function () use ($quotation, $data) {
            $store = $this->store($data['store_id']);

            $header = $this->headerData($data);
            $header['company_id'] = $store->company_id;
            $header['updated_by'] = Auth::id();
            $quotation->update($header);

            // the lines are saved again from the grid
            $quotation->details()->delete();
            $this->saveLines($quotation, $data['items']);

            return $quotation;
        });
    }

    public function delete(SaleQuotation $quotation): void
    {
        $this->checkOwnCompany($quotation);
        $quotation->delete();
    }

    // header fields and the totals (same formula as parts_bazar calculate())
    private function headerData(array $data): array
    {
        $grandTotal = 0;
        foreach ($data['items'] as $item) {
            $grandTotal += $this->lineTotal($item);
        }
        $grandTotal = round($grandTotal, 2);

        $totals = $this->sales->totals($grandTotal, (float) ($data['overall_discount'] ?? 0), (float) ($data['vat_per'] ?? 0));

        return [
            'quotation_date' => $data['quotation_date'],
            'memo_no' => $data['memo_no'] ?? null,
            'store_id' => $data['store_id'],
            'customer_id' => $data['customer_id'],
            'mobile_no' => $data['mobile_no'] ?? null,
            'car_name' => $data['car_name'] ?? null,
            'car_no' => $data['car_no'] ?? null,
            'grand_total' => $totals['grand_total'],
            'overall_discount' => $totals['overall_discount'],
            'total_with_overall_discount' => $totals['total_with_overall_discount'],
            'vat_per' => $totals['vat_per'],
            'vat_amount' => $totals['vat_amount'],
            'grand_total_with_vat' => $totals['grand_total_with_vat'],
        ];
    }

    private function saveLines(SaleQuotation $quotation, array $items): void
    {
        foreach ($items as $item) {
            $product = DB::table('products')
                ->leftJoin('units', 'units.id', '=', 'products.unit_id')
                ->where('products.id', $item['product_id'])
                ->select('units.name as unit_name')
                ->first();

            $unitName = null;
            if ($product) {
                $unitName = $product->unit_name;
            }

            $quotation->details()->create([
                'product_id' => $item['product_id'],
                'location_id' => $item['location_id'],
                'unit' => $unitName,
                'qty' => $item['qty'],
                'purchase_price' => $this->purchases->activePurchasePrice((int) $item['product_id']),
                'sell_price' => $item['sell_price'],
                'discount' => $item['discount'] ?? 0,
                'total_amount' => $this->lineTotal($item),
            ]);
        }
    }

    // qty x sell price - discount (parts_bazar lineTotalWithDiscount)
    private function lineTotal(array $item): float
    {
        $discount = (float) ($item['discount'] ?? 0);
        return round(((float) $item['qty'] * (float) $item['sell_price']) - $discount, 2);
    }

    // the store, checked against the user's own company
    private function store($storeId): Store
    {
        $store = Store::findOrFail($storeId);

        $ownCompanyId = $this->ownCompanyId();
        if ($ownCompanyId && $store->company_id != $ownCompanyId) {
            throw new \RuntimeException('Please Select Store!');
        }

        return $store;
    }

    private function checkOwnCompany(SaleQuotation $quotation): void
    {
        $ownCompanyId = $this->ownCompanyId();
        if ($ownCompanyId && $quotation->company_id != $ownCompanyId) {
            throw new \RuntimeException('You can not change the quotation of another company!');
        }
    }

    // company of the logged in user, null for a Super Admin (who can see every company)
    private function ownCompanyId()
    {
        $user = Auth::user();
        if (!$user || $user->hasRole('Super Admin') || empty($user->company_id)) {
            return null;
        }

        return $user->company_id;
    }
}
