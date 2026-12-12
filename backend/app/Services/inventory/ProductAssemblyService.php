<?php

namespace App\Services\inventory;

use App\Models\inventory\Inventory;
use App\Models\inventory\InventoryBarcode;
use App\Models\inventory\ProductAssembly;
use App\Models\inventory\ProductAssemblyDetail;
use App\Models\inventory\StockTransfer;
use App\Models\inventory\StockTransferDetail;
use App\Models\sales\Sale;
use App\Models\sales\SaleDetail;
use App\Models\softConfig\Location;
use App\Models\softConfig\Store;
use App\Services\purchase\PurchaseService;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;

// Assemble / Disassemble, like erp AssembleProduct + ProductDisassembly in one module:
// save (pending) -> approve (the stock moves) -> reverse (the stock moves back while the new stock is untouched)
//
// Assemble:    every part barcode goes out, the main product comes in under a new barcode;
//              its price = the parts' cost / qty, so the stock value stays the same.
// Disassemble: the main barcode goes out (erp forgot this), every part comes in under a new barcode;
//              the parts' total must be the main barcode's cost, so the stock value stays the same.
class ProductAssemblyService
{
    public function __construct(private PurchaseService $purchases)
    {
    }

    public function create(array $data): ProductAssembly
    {
        $header = $this->checkEntry($data);

        // same type, company and date saved by the same user in the last 30 seconds = double click
        $duplicate = ProductAssembly::where('type', $data['type'])
            ->where('company_id', $data['company_id'])
            ->whereDate('entry_date', $data['entry_date'])
            ->where('created_by', Auth::id())
            ->where('created_at', '>=', now()->subSeconds(30))
            ->exists();
        if ($duplicate) {
            throw new \RuntimeException('Duplicate submission detected. Please wait a few seconds.');
        }

        DB::beginTransaction();
        try {
            // lock the table, so two users never get the same number
            $maxSlNo = (int) ProductAssembly::where('type', $data['type'])->lockForUpdate()->max('max_sl_no') + 1;

            $prefix = 'DSA-';
            if ($data['type'] == ProductAssembly::ASSEMBLE) {
                $prefix = 'ASM-';
            }

            $header['type'] = $data['type'];
            $header['max_sl_no'] = $maxSlNo;
            $header['entry_no'] = $prefix . str_pad((string) $maxSlNo, 5, '0', STR_PAD_LEFT);
            $header['status'] = ProductAssembly::PENDING;
            $header['created_by'] = Auth::id();

            $entry = ProductAssembly::create($header);
            $this->saveDetails($entry, $data);

            DB::commit();
            return $entry;
        } catch (\Exception $e) {
            DB::rollBack();
            throw $e;
        }
    }

    // Edit a pending entry: the grid replaces the old lines, the type never changes
    public function update(ProductAssembly $entry, array $data): ProductAssembly
    {
        $this->mustBePending($entry);
        $data['type'] = $entry->type;
        $header = $this->checkEntry($data, $entry->id);

        DB::beginTransaction();
        try {
            $header['updated_by'] = Auth::id();
            $entry->update($header);
            $entry->details()->delete();
            $this->saveDetails($entry, $data);

            DB::commit();
            return $entry;
        } catch (\Exception $e) {
            DB::rollBack();
            throw $e;
        }
    }

    public function approve(ProductAssembly $entry): void
    {
        $this->mustBePending($entry);

        DB::beginTransaction();
        try {
            $entry->load('details');

            if ($entry->type == ProductAssembly::ASSEMBLE) {
                $this->approveAssemble($entry);
            } else {
                $this->approveDisassemble($entry);
            }

            $entry->update([
                'status'      => ProductAssembly::APPROVED,
                'approved_by' => Auth::id(),
                'approved_at' => now(),
            ]);

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            throw $e;
        }
    }

    // parts out of their barcodes, the main product in under a new barcode
    private function approveAssemble(ProductAssembly $entry): void
    {
        foreach ($entry->details as $item) {
            $this->mustHaveStock($item->barcode, (float) $item->qty);
            $barcode = InventoryBarcode::where('barcode', $item->barcode)->first();

            $this->stockOut($entry, $barcode, (float) $item->qty, $item->id);
        }

        $newBarcode = $this->stockIn($entry, [
            'product_id'     => $entry->product_id,
            'store_id'       => $entry->store_id,
            'location_id'    => $entry->location_id,
            'qty'            => (float) $entry->qty,
            'purchase_price' => (float) $entry->unit_price,
            'reference_id'   => $entry->id,
        ]);
        $entry->barcode = $newBarcode;
    }

    // the main barcode out, every part in under a new barcode
    private function approveDisassemble(ProductAssembly $entry): void
    {
        $this->mustHaveStock($entry->barcode, (float) $entry->qty);
        $barcode = InventoryBarcode::where('barcode', $entry->barcode)->first();

        $this->stockOut($entry, $barcode, (float) $entry->qty, $entry->id);

        foreach ($entry->details as $item) {
            $newBarcode = $this->stockIn($entry, [
                'product_id'     => $item->product_id,
                'store_id'       => $entry->store_id,
                'location_id'    => $entry->location_id,
                'qty'            => (float) $item->qty,
                'purchase_price' => (float) $item->unit_price,
                'reference_id'   => $item->id,
            ]);
            $item->update(['barcode' => $newBarcode]);
        }
    }

    // Reverse an approved entry (erp Re-Assembly / Disassembly Back), with ledger rows both ways.
    // Only while nothing of the new stock is sold, moved or taken out.
    public function reverse(ProductAssembly $entry, string $remarks): void
    {
        if ($entry->status != ProductAssembly::APPROVED) {
            throw new \RuntimeException('Only an approved entry can be reversed.');
        }

        DB::beginTransaction();
        try {
            $entry->load('details');

            // the barcodes this entry made, with the qty each one got
            $madeBarcodes = [];
            if ($entry->type == ProductAssembly::ASSEMBLE) {
                $madeBarcodes[] = ['barcode' => $entry->barcode, 'qty' => (float) $entry->qty, 'reference_id' => $entry->id];
            } else {
                foreach ($entry->details as $item) {
                    $madeBarcodes[] = ['barcode' => $item->barcode, 'qty' => (float) $item->qty, 'reference_id' => $item->id];
                }
            }

            foreach ($madeBarcodes as $made) {
                if (InventoryBarcode::closingStock($made['barcode']) < $made['qty']) {
                    throw new \RuntimeException("Barcode {$made['barcode']} is already used, this entry can not be reversed.");
                }
            }

            // the new stock goes out again
            foreach ($madeBarcodes as $made) {
                $barcode = InventoryBarcode::where('barcode', $made['barcode'])->first();
                $this->stockOut($entry, $barcode, $made['qty'], $made['reference_id'], 'Reversed');
            }

            // the used stock comes back into its own barcode
            if ($entry->type == ProductAssembly::ASSEMBLE) {
                foreach ($entry->details as $item) {
                    $this->stockBack($entry, $item->barcode, (float) $item->qty, $item->id);
                }
            } else {
                $this->stockBack($entry, $entry->barcode, (float) $entry->qty, $entry->id);
            }

            $entry->update([
                'status'          => ProductAssembly::REVERSED,
                'reverse_remarks' => $remarks,
                'reversed_by'     => Auth::id(),
                'reversed_at'     => now(),
            ]);

            DB::commit();
        } catch (\Exception $e) {
            DB::rollBack();
            throw $e;
        }
    }

    // like erp: only a pending entry can be deleted
    public function delete(ProductAssembly $entry): void
    {
        $this->mustBePending($entry);
        $entry->delete(); // the details go with it (cascade)
    }

    public function getRows(array $filters = [], $perPage = 10)
    {
        $query = DB::table('product_assemblies')
            ->join('products', 'products.id', '=', 'product_assemblies.product_id')
            ->leftJoin('users as created_user', 'created_user.id', '=', 'product_assemblies.created_by')
            ->leftJoin('users as approved_user', 'approved_user.id', '=', 'product_assemblies.approved_by')
            ->select(
                'product_assemblies.id',
                'product_assemblies.type',
                'product_assemblies.entry_no',
                'product_assemblies.entry_date',
                'product_assemblies.barcode',
                'product_assemblies.qty',
                'product_assemblies.total_price',
                'product_assemblies.status',
                'product_assemblies.remarks',
                'product_assemblies.created_at',
                'product_assemblies.approved_at',
                'products.name as product_name',
                'products.part_number',
                'created_user.name as created_by_name',
                'approved_user.name as approved_by_name'
            )
            ->selectRaw('(SELECT COUNT(*) FROM product_assembly_details d WHERE d.product_assembly_id = product_assemblies.id) as items');

        $this->onlyOwnCompany($query);

        if (!empty($filters['type'])) {
            $query->where('product_assemblies.type', $filters['type']);
        }
        if (!empty($filters['entry_no'])) {
            $query->where('product_assemblies.entry_no', 'like', '%' . $filters['entry_no'] . '%');
        }
        if (!empty($filters['entry_date'])) {
            $query->whereDate('product_assemblies.entry_date', $filters['entry_date']);
        }
        if (!empty($filters['product_name'])) {
            $query->where(function ($inner) use ($filters) {
                $inner->where('products.name', 'like', '%' . $filters['product_name'] . '%')
                    ->orWhere('products.part_number', 'like', '%' . $filters['product_name'] . '%');
            });
        }
        if (!empty($filters['barcode'])) {
            $query->where('product_assemblies.barcode', 'like', '%' . $filters['barcode'] . '%');
        }
        // status 0 (Pending) is a real value, so only an empty status means "all"
        if (isset($filters['status']) && $filters['status'] !== '') {
            $query->where('product_assemblies.status', $filters['status']);
        }

        if (!$perPage) {
            $perPage = 10;
        }

        return $query->orderByDesc('product_assemblies.id')->paginate($perPage);
    }

    public function getEntry(int $id): ProductAssembly
    {
        $query = ProductAssembly::with([
            'details.product:id,name,part_number',
            'details.store:id,name',
            'details.location:id,name',
            'product:id,name,part_number',
            'store:id,name',
            'location:id,name',
            'company:id,name,address,phone,email',
            'createdBy:id,name',
            'approvedBy:id,name',
            'reversedBy:id,name',
        ]);
        $this->onlyOwnCompany($query);

        return $query->findOrFail($id);
    }

    // Checks the form like erp does in the browser, on the server; gives the header columns back
    private function checkEntry(array $data, ?int $entryId = null): array
    {
        $store = Store::findOrFail($data['store_id']);
        if ($store->company_id && $store->company_id != $data['company_id']) {
            throw new \RuntimeException("{$store->name} is not a store of this company.");
        }
        $locationInStore = Location::where('id', $data['location_id'])->where('store_id', $store->id)->exists();
        if (!$locationInStore) {
            throw new \RuntimeException("Location is not in {$store->name}.");
        }

        $header = [
            'entry_date'  => $data['entry_date'],
            'company_id'  => $data['company_id'],
            'store_id'    => $data['store_id'],
            'location_id' => $data['location_id'],
            'qty'         => $data['qty'],
            'remarks'     => $data['remarks'] ?? null,
        ];

        if ($data['type'] == ProductAssembly::ASSEMBLE) {
            return $header + $this->checkAssemble($data, $entryId);
        }
        return $header + $this->checkDisassemble($data, $entryId);
    }

    // every part is a barcode with enough free stock; the made product costs what its parts cost
    private function checkAssemble(array $data, ?int $entryId): array
    {
        $seen = [];
        $total = 0;
        foreach ($data['items'] as $item) {
            if (in_array($item['barcode'], $seen)) {
                throw new \RuntimeException('Sorry! This Barcode is already added.');
            }
            $seen[] = $item['barcode'];

            $barcode = $this->companyBarcode($item['barcode'], $data['company_id']);
            if ($barcode->product_id == $data['product_id']) {
                throw new \RuntimeException('A part can not be the product being assembled.');
            }
            if ((float) $item['qty'] > $this->availableStock($barcode->barcode, $entryId)) {
                throw new \RuntimeException("Qty is greater than stock qty! (barcode {$barcode->barcode})");
            }

            $total = $total + round((float) $item['qty'] * (float) $barcode->purchase_price, 2);
        }

        return [
            'product_id'  => $data['product_id'],
            'barcode'     => null,
            'unit_price'  => round($total / (float) $data['qty'], 2),
            'total_price' => $total,
        ];
    }

    // the main barcode has enough free stock; the parts' total is exactly its cost
    private function checkDisassemble(array $data, ?int $entryId): array
    {
        $barcode = $this->companyBarcode($data['barcode'], $data['company_id']);
        if ((float) $data['qty'] > $this->availableStock($barcode->barcode, $entryId)) {
            throw new \RuntimeException("Qty is greater than stock qty! (barcode {$barcode->barcode})");
        }

        $mainTotal = round((float) $data['qty'] * (float) $barcode->purchase_price, 2);

        $partsTotal = 0;
        foreach ($data['items'] as $item) {
            if ($item['product_id'] == $barcode->product_id) {
                throw new \RuntimeException('A part can not be the product being disassembled.');
            }
            $partsTotal = $partsTotal + round((float) $item['qty'] * (float) $item['unit_price'], 2);
        }

        if (abs($partsTotal - $mainTotal) > 0.009) {
            throw new \RuntimeException('Total price of the parts (' . number_format($partsTotal, 2)
                . ') must be equal to the product price (' . number_format($mainTotal, 2) . ').');
        }

        return [
            'product_id'  => $barcode->product_id,
            'barcode'     => $barcode->barcode,
            'unit_price'  => (float) $barcode->purchase_price,
            'total_price' => $mainTotal,
        ];
    }

    private function saveDetails(ProductAssembly $entry, array $data): void
    {
        foreach ($data['items'] as $item) {
            if ($entry->type == ProductAssembly::ASSEMBLE) {
                $barcode = InventoryBarcode::where('barcode', $item['barcode'])->first();
                $detail = [
                    'product_id'  => $barcode->product_id,
                    'barcode'     => $barcode->barcode,
                    'store_id'    => $barcode->store_id,
                    'location_id' => $barcode->location_id,
                    'unit_price'  => (float) $barcode->purchase_price,
                ];
            } else {
                $detail = [
                    'product_id' => $item['product_id'],
                    'unit_price' => (float) $item['unit_price'],
                ];
            }

            $detail['product_assembly_id'] = $entry->id;
            $detail['qty'] = $item['qty'];
            $detail['total_price'] = round((float) $item['qty'] * $detail['unit_price'], 2);

            ProductAssemblyDetail::create($detail);
        }
    }

    // a ledger row out of an existing barcode
    private function stockOut(ProductAssembly $entry, InventoryBarcode $barcode, float $qty, int $referenceId, ?string $remarks = null): void
    {
        Inventory::create([
            'company_id'       => $entry->company_id,
            'store_id'         => $barcode->store_id,
            'location_id'      => $barcode->location_id,
            'product_id'       => $barcode->product_id,
            'stock_out'        => $qty,
            'purchase_price'   => $barcode->purchase_price,
            'sell_price'       => $barcode->sell_price,
            'transaction_date' => $entry->entry_date,
            'entry_point'      => $entry->entryPoint(),
            'entry_no'         => $entry->entry_no,
            'reference_id'     => $referenceId,
            'barcode'          => $barcode->barcode,
            'remarks'          => $remarks,
            'created_by'       => Auth::id(),
        ]);
        InventoryBarcode::addStockOut($barcode->barcode, $qty);
    }

    // a ledger row back into an existing barcode (reverse)
    private function stockBack(ProductAssembly $entry, string $barcodeNo, float $qty, int $referenceId): void
    {
        $barcode = InventoryBarcode::where('barcode', $barcodeNo)->first();

        Inventory::create([
            'company_id'       => $entry->company_id,
            'store_id'         => $barcode->store_id,
            'location_id'      => $barcode->location_id,
            'product_id'       => $barcode->product_id,
            'stock_in'         => $qty,
            'purchase_price'   => $barcode->purchase_price,
            'sell_price'       => $barcode->sell_price,
            'transaction_date' => $entry->entry_date,
            'entry_point'      => $entry->entryPoint(),
            'entry_no'         => $entry->entry_no,
            'reference_id'     => $referenceId,
            'barcode'          => $barcode->barcode,
            'remarks'          => 'Reversed',
            'created_by'       => Auth::id(),
        ]);
        InventoryBarcode::addStockIn($barcode->barcode, $qty);
    }

    // a new barcode with its ledger row; gives the barcode back
    private function stockIn(ProductAssembly $entry, array $line): string
    {
        $stockRow = [
            'company_id'       => $entry->company_id,
            'store_id'         => $line['store_id'],
            'location_id'      => $line['location_id'],
            'product_id'       => $line['product_id'],
            'stock_in'         => $line['qty'],
            'purchase_price'   => $line['purchase_price'],
            'sell_price'       => $this->purchases->activeSellPrice($line['product_id']),
            'transaction_date' => $entry->entry_date,
            'entry_point'      => $entry->entryPoint(),
            'entry_no'         => $entry->entry_no,
            'reference_id'     => $line['reference_id'],
            'barcode'          => InventoryBarcode::newBarcode(),
        ];
        InventoryBarcode::create($stockRow);

        $stockRow['created_by'] = Auth::id();
        Inventory::create($stockRow);

        return $stockRow['barcode'];
    }

    private function companyBarcode(string $barcodeNo, $companyId): InventoryBarcode
    {
        $barcode = InventoryBarcode::where('barcode', $barcodeNo)->first();
        if (!$barcode || ($barcode->company_id && $barcode->company_id != $companyId)) {
            throw new \RuntimeException("Barcode {$barcodeNo} not found for this company.");
        }
        return $barcode;
    }

    // on approve the real stock must still be there
    private function mustHaveStock(?string $barcode, float $qty): void
    {
        if (!$barcode || $qty > InventoryBarcode::closingStock($barcode)) {
            throw new \RuntimeException("Approve Qty is greater than stock qty! (barcode {$barcode})");
        }
    }

    // Barcode stock less what pending sales, transfers and other pending assemble / disassemble entries hold
    public function availableStock(string $barcode, ?int $exceptEntryId = null): float
    {
        $pendingSales = SaleDetail::where('barcode', $barcode)
            ->whereHas('sale', function ($sale) {
                $sale->where('status', Sale::PENDING);
            })
            ->sum('qty');

        $pendingTransfers = StockTransferDetail::where('barcode', $barcode)
            ->whereHas('stockTransfer', function ($transfer) {
                $transfer->where('status', StockTransfer::PENDING);
            })
            ->sum('transfer_qty');

        // parts of pending assembles
        $assembleQuery = ProductAssemblyDetail::where('barcode', $barcode)
            ->whereHas('productAssembly', function ($entry) use ($exceptEntryId) {
                $entry->where('type', ProductAssembly::ASSEMBLE)->where('status', ProductAssembly::PENDING);
                if ($exceptEntryId) {
                    $entry->where('id', '!=', $exceptEntryId);
                }
            });
        $pendingAssembles = $assembleQuery->sum('qty');

        // pending disassembles of this barcode
        $disassembleQuery = ProductAssembly::where('barcode', $barcode)
            ->where('type', ProductAssembly::DISASSEMBLE)
            ->where('status', ProductAssembly::PENDING);
        if ($exceptEntryId) {
            $disassembleQuery->where('id', '!=', $exceptEntryId);
        }
        $pendingDisassembles = $disassembleQuery->sum('qty');

        $held = (float) $pendingSales + (float) $pendingTransfers + (float) $pendingAssembles + (float) $pendingDisassembles;
        return InventoryBarcode::closingStock($barcode) - $held;
    }

    private function mustBePending(ProductAssembly $entry): void
    {
        if ($entry->status != ProductAssembly::PENDING) {
            throw new \RuntimeException('Already Approved can not update!');
        }
    }

    // a company user can only see the entries of own company
    private function onlyOwnCompany($query): void
    {
        $user = Auth::user();
        if ($user && !$user->hasRole('Super Admin') && !empty($user->company_id)) {
            $query->where('product_assemblies.company_id', $user->company_id);
        }
    }
}
