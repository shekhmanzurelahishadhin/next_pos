<?php

namespace App\Services\report;

use App\Models\accounting\JournalEntry;
use App\Models\accounting\VoucherType;
use Illuminate\Support\Facades\DB;

// Accounting reports, like parts_bazar accounting/journalEntry reports
class AccountingReportService
{
    public function __construct(private InventoryReportService $inventoryReports)
    {
    }

    // lists for the search forms of the accounting reports
    public function options(): array
    {
        $voucherTypes = [];
        foreach (VoucherType::orderBy('id')->get(['id', 'name', 'type_format']) as $type) {
            $voucherTypes[] = ['value' => (string) $type->id, 'label' => $type->name . ' (' . $type->type_format . ')'];
        }

        $costCenters = [];
        $centerRows = DB::table('cost_centers')->orderBy('title')->get(['id', 'title', 'code']);
        foreach ($centerRows as $center) {
            $costCenters[] = ['value' => (string) $center->id, 'label' => $this->costCenterName($center->title, $center->code)];
        }

        $users = [];
        $userQuery = DB::table('users')->orderBy('name');
        $ownCompanyId = $this->inventoryReports->ownCompanyId();
        if ($ownCompanyId) {
            $userQuery->where('company_id', $ownCompanyId);
        }
        foreach ($userQuery->get(['id', 'name']) as $user) {
            $users[] = ['value' => (string) $user->id, 'label' => $user->name];
        }

        return [
            'voucher_types' => $voucherTypes,
            'cost_centers' => $costCenters,
            'users' => $users,
        ];
    }

    // Day Book Report (parts_bazar journalEntry/dayBookReport)
    // Every Dr and Cr line of the vouchers between the dates, by date and voucher.
    // The page merges the date, voucher no and narration over the lines of one voucher.
    public function dayBook(array $filters): array
    {
        $query = DB::table('journal_entries')
            ->leftJoin('chart_of_acs', 'chart_of_acs.id', '=', 'journal_entries.ca_id')
            ->leftJoin('cost_centers', 'cost_centers.id', '=', 'journal_entries.cost_center_id')
            ->leftJoin('voucher_types', 'voucher_types.id', '=', 'journal_entries.voucher_type')
            ->where('journal_entries.is_canceled', 0)
            ->whereBetween('journal_entries.entry_date', [$filters['start_date'], $filters['end_date']])
            ->select(
                'journal_entries.id',
                'journal_entries.entry_date',
                'journal_entries.voucher_type',
                'journal_entries.entry_no',
                'journal_entries.ca_id',
                'journal_entries.transaction_type',
                'journal_entries.amount',
                'journal_entries.narration',
                'chart_of_acs.title as head_title',
                'chart_of_acs.code as head_code',
                'cost_centers.title as cost_center_title',
                'cost_centers.code as cost_center_code',
                'voucher_types.type_format'
            );

        $this->companyFilter($query, $filters);

        if (!empty($filters['voucher_type'])) {
            $query->where('journal_entries.voucher_type', $filters['voucher_type']);
        }
        if (!empty($filters['cost_center_id'])) {
            $query->where('journal_entries.cost_center_id', $filters['cost_center_id']);
        }
        if (!empty($filters['ca_id'])) {
            $query->where('journal_entries.ca_id', $filters['ca_id']);
        }
        if (!empty($filters['created_by'])) {
            $query->where('journal_entries.created_by', $filters['created_by']);
        }

        // parts_bazar: entry_date ASC, entry_no ASC; the voucher type keeps the lines of one voucher together
        $records = $query->orderBy('journal_entries.entry_date')
            ->orderBy('journal_entries.entry_no')
            ->orderBy('journal_entries.voucher_type')
            ->orderBy('journal_entries.id')
            ->get();

        $rows = [];
        foreach ($records as $record) {
            $amount = round((float) $record->amount, 2);
            $debit = 0;
            $credit = 0;
            if ($record->transaction_type == JournalEntry::DEBIT) {
                $debit = $amount;
            } else {
                $credit = $amount;
            }

            $costCenter = '';
            if ($record->cost_center_title) {
                $costCenter = $this->costCenterName($record->cost_center_title, $record->cost_center_code);
            }

            $rows[] = [
                'id' => $record->id,
                'entry_date' => $record->entry_date,
                'voucher_type' => (int) $record->voucher_type,
                'entry_no' => $record->entry_no,
                'voucher_no' => $record->type_format . '# ' . $record->entry_no,
                'account_head' => $record->head_title,
                'cost_center' => $costCenter,
                'narration' => $record->narration,
                'debit' => $debit,
                'credit' => $credit,
            ];
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $this->dayBookLabels($filters),
        ];
    }

    // Book Ledger (parts_bazar journalEntry/bookReport)
    // One account head between the dates: the opening balance (journal lines and Chart Of AC Opening
    // before the start date), then the openings and the voucher lines in the dates with a running balance.
    // Particular = the heads on the other side of the voucher.
    public function bookLedger(array $filters): array
    {
        $caId = $filters['ca_id'];
        $startDate = $filters['start_date'];
        $endDate = $filters['end_date'];

        $head = DB::table('chart_of_acs')->where('id', $caId)->first(['id', 'title', 'code']);

        // balance before the start date
        $before = DB::table('journal_entries')
            ->where('ca_id', $caId)
            ->where('is_canceled', 0)
            ->where('entry_date', '<', $startDate)
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT]);
        $this->companyFilter($before, $filters);
        $journalBefore = $before->first();

        $openingBefore = DB::table('chart_of_ac_openings')
            ->where('ca_id', $caId)
            ->where('opening_amount_date', '<', $startDate)
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->first();

        $openingBalance = (float) $journalBefore->total_dr + (float) $openingBefore->total_dr
            - (float) $journalBefore->total_cr - (float) $openingBefore->total_cr;
        $openingBalance = round($openingBalance, 2);

        $balance = $openingBalance;
        $rows = [];

        // Chart Of AC Opening entries in the dates come first, like parts_bazar (#OP)
        $openings = DB::table('chart_of_ac_openings')
            ->where('ca_id', $caId)
            ->whereBetween('opening_amount_date', [$startDate, $endDate])
            ->orderBy('opening_amount_date')
            ->orderBy('id')
            ->get(['id', 'opening_amount_date', 'transaction_type', 'opening_amount']);
        foreach ($openings as $opening) {
            $debit = 0;
            $credit = 0;
            if ($opening->transaction_type == JournalEntry::DEBIT) {
                $debit = round((float) $opening->opening_amount, 2);
            } else {
                $credit = round((float) $opening->opening_amount, 2);
            }
            $balance = round($balance + $debit - $credit, 2);

            $rows[] = [
                'key' => 'op-' . $opening->id,
                'is_opening' => true,
                'entry_date' => $opening->opening_amount_date,
                'voucher_type' => null,
                'entry_no' => null,
                'voucher_no' => '#OP',
                'particulars' => ['N/A'],
                'narration' => 'N/A',
                'debit' => $debit,
                'credit' => $credit,
                'balance' => $balance,
            ];
        }

        // every line of the head in the dates
        $query = DB::table('journal_entries')
            ->leftJoin('voucher_types', 'voucher_types.id', '=', 'journal_entries.voucher_type')
            ->where('journal_entries.ca_id', $caId)
            ->where('journal_entries.is_canceled', 0)
            ->whereBetween('journal_entries.entry_date', [$startDate, $endDate])
            ->select(
                'journal_entries.id',
                'journal_entries.entry_date',
                'journal_entries.voucher_type',
                'journal_entries.entry_no',
                'journal_entries.transaction_type',
                'journal_entries.amount',
                'journal_entries.narration',
                'voucher_types.type_format'
            );
        $this->companyFilter($query, $filters);
        $lines = $query->orderBy('journal_entries.entry_date')
            ->orderBy('journal_entries.entry_no')
            ->orderBy('journal_entries.voucher_type')
            ->orderBy('journal_entries.id')
            ->get();

        $particulars = $this->otherSideHeads($lines);

        foreach ($lines as $line) {
            $amount = round((float) $line->amount, 2);
            $debit = 0;
            $credit = 0;
            $otherSide = JournalEntry::DEBIT;
            if ($line->transaction_type == JournalEntry::DEBIT) {
                $debit = $amount;
                $otherSide = JournalEntry::CREDIT;
            } else {
                $credit = $amount;
            }
            $balance = round($balance + $debit - $credit, 2);

            $key = $line->voucher_type . '-' . $line->entry_no . '-' . $otherSide;
            $names = [];
            if (isset($particulars[$key])) {
                $names = $particulars[$key];
            }

            $rows[] = [
                'key' => 'je-' . $line->id,
                'is_opening' => false,
                'entry_date' => $line->entry_date,
                'voucher_type' => (int) $line->voucher_type,
                'entry_no' => $line->entry_no,
                'voucher_no' => $line->type_format . '# ' . $line->entry_no,
                'particulars' => $names,
                'narration' => $line->narration,
                'debit' => $debit,
                'credit' => $credit,
                'balance' => $balance,
            ];
        }

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'head' => $head,
            'opening_balance' => $openingBalance,
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // parts_bazar JournalEntry::getParticularInfo: titles of the heads on the other side of each voucher,
    // once each, in line order. Key = "voucher type-entry no-side".
    private function otherSideHeads($lines): array
    {
        $vouchers = [];
        foreach ($lines as $line) {
            $vouchers[$line->voucher_type . '-' . $line->entry_no] = [$line->voucher_type, $line->entry_no];
        }
        if (count($vouchers) == 0) {
            return [];
        }

        $query = DB::table('journal_entries')
            ->leftJoin('chart_of_acs', 'chart_of_acs.id', '=', 'journal_entries.ca_id')
            ->where('journal_entries.is_canceled', 0)
            ->where(function ($match) use ($vouchers) {
                foreach ($vouchers as $voucher) {
                    $match->orWhere(function ($one) use ($voucher) {
                        $one->where('journal_entries.voucher_type', $voucher[0])->where('journal_entries.entry_no', $voucher[1]);
                    });
                }
            })
            ->orderBy('journal_entries.id')
            ->get(['journal_entries.voucher_type', 'journal_entries.entry_no', 'journal_entries.transaction_type', 'journal_entries.ca_id', 'chart_of_acs.title']);

        $heads = [];
        $added = [];
        foreach ($query as $row) {
            $key = $row->voucher_type . '-' . $row->entry_no . '-' . $row->transaction_type;
            $addedKey = $key . '-' . $row->ca_id;
            if (isset($added[$addedKey])) {
                continue;
            }
            $added[$addedKey] = true;
            $heads[$key][] = $row->title;
        }
        return $heads;
    }

    // a company user sees only own company, others can pick a company
    private function companyFilter($query, array $filters): void
    {
        $ownCompanyId = $this->inventoryReports->ownCompanyId();
        if ($ownCompanyId) {
            $query->where('journal_entries.company_id', $ownCompanyId);
        }
        if (!empty($filters['company_id'])) {
            $query->where('journal_entries.company_id', $filters['company_id']);
        }
    }

    private function dayBookLabels(array $filters): array
    {
        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }
        if (!empty($filters['voucher_type'])) {
            $labels['Voucher Type'] = DB::table('voucher_types')->where('id', $filters['voucher_type'])->value('name');
        }
        if (!empty($filters['cost_center_id'])) {
            $center = DB::table('cost_centers')->where('id', $filters['cost_center_id'])->first(['title', 'code']);
            if ($center) {
                $labels['Cost Center'] = $this->costCenterName($center->title, $center->code);
            }
        }
        if (!empty($filters['ca_id'])) {
            $labels['Account Head'] = DB::table('chart_of_acs')->where('id', $filters['ca_id'])->value('title');
        }
        if (!empty($filters['created_by'])) {
            $labels['Created By'] = DB::table('users')->where('id', $filters['created_by'])->value('name');
        }

        return $labels;
    }

    // parts_bazar CostCenter nameOfThisWithCode: "title (code)"
    private function costCenterName($title, $code): string
    {
        if ($code) {
            return $title . ' (' . $code . ')';
        }
        return $title;
    }
}
