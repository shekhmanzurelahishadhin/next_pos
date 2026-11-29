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
