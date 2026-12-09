<?php

namespace App\Services\report;

use App\Models\accounting\ChartOfAc;
use App\Models\accounting\ChequeBook;
use App\Models\accounting\JournalEntry;
use App\Models\accounting\VoucherType;
use App\Models\purchase\SupplierPayment;
use App\Models\sales\MoneyReceipt;
use App\Models\sales\Sale;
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

        $currencies = [];
        $currencyRows = DB::table('lookups')->where('type', 'currency')->whereNull('deleted_at')->orderBy('code')->get(['code', 'name']);
        foreach ($currencyRows as $currency) {
            $currencies[] = ['value' => (string) $currency->code, 'label' => $currency->name];
        }

        return [
            'voucher_types' => $voucherTypes,
            'cost_centers' => $costCenters,
            'users' => $users,
            'currencies' => $currencies,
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

    // Report heads of the Daily Cash/Bank Statement: the heads with no child under
    // CASH IN HAND - ALL and Cash At Bank, title ASC
    public function cashBankHeads(): array
    {
        $ids = array_merge($this->leafHeads(ChartOfAc::CASH_IN_HAND_ALL), $this->leafHeads(ChartOfAc::BANK));
        $rows = DB::table('chart_of_acs')->whereIn('id', $ids)->orderBy('title')->get(['id', 'title']);

        $list = [];
        foreach ($rows as $row) {
            $list[] = ['value' => (string) $row->id, 'label' => $row->title];
        }
        return $list;
    }

    // Daily Cash/Bank Statement (Summary) (parts_bazar journalEntry/dailyCashStatement)
    // Every voucher that touches the cash/bank head in the dates is counted once:
    //  - by where it came from (Money Receipt, Supplier Payment, refunds) or a manual Contra -> B / G fixed rows
    //  - otherwise its cash amount is split over the other side lines, head-wise, into
    //    Loan (C/H), Advance (D/I), Expenses (K, payments only) or Others (E/J)
    public function dailyCashStatement(array $filters): array
    {
        $caId = $filters['ca_id'];
        $startDate = $filters['start_date'];
        $endDate = $filters['end_date'];

        $head = DB::table('chart_of_acs')->where('id', $caId)->first(['id', 'title', 'code']);
        $isBank = in_array((int) $caId, $this->leafHeads(ChartOfAc::BANK));

        // A. Opening: journal lines before the From Date, plus every head opening up to the To Date
        // (parts_bazar), so the closing balance is the same as the Book Ledger closing balance
        $before = DB::table('journal_entries')
            ->where('ca_id', $caId)
            ->where('is_canceled', 0)
            ->where('entry_date', '<', $startDate)
            ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE -amount END), 0) AS balance', [JournalEntry::DEBIT]);
        $this->companyFilter($before, $filters);
        $opening = (float) $before->value('balance');

        $headOpening = DB::table('chart_of_ac_openings')
            ->where('ca_id', $caId)
            ->where('opening_amount_date', '<=', $endDate)
            ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE -opening_amount END), 0) AS balance', [JournalEntry::DEBIT])
            ->value('balance');
        $opening = round($opening + (float) $headOpening, 2);

        // the vouchers that touch this head in the dates
        $voucherQuery = DB::table('journal_entries')
            ->where('ca_id', $caId)
            ->where('is_canceled', 0)
            ->whereBetween('entry_date', [$startDate, $endDate])
            ->select('voucher_type', 'entry_no')
            ->distinct();
        $this->companyFilter($voucherQuery, $filters);
        $voucherKeys = [];
        foreach ($voucherQuery->get() as $voucher) {
            $voucherKeys[] = [$voucher->voucher_type, $voucher->entry_no];
        }

        // all lines of those vouchers
        $lines = [];
        if (count($voucherKeys) > 0) {
            $lines = DB::table('journal_entries')
                ->leftJoin('chart_of_acs', 'chart_of_acs.id', '=', 'journal_entries.ca_id')
                ->where('journal_entries.is_canceled', 0)
                ->whereBetween('journal_entries.entry_date', [$startDate, $endDate])
                ->where(function ($match) use ($voucherKeys) {
                    foreach ($voucherKeys as $voucher) {
                        $match->orWhere(function ($one) use ($voucher) {
                            $one->where('journal_entries.voucher_type', $voucher[0])->where('journal_entries.entry_no', $voucher[1]);
                        });
                    }
                })
                ->orderBy('journal_entries.id')
                ->get([
                    'journal_entries.voucher_type',
                    'journal_entries.entry_no',
                    'journal_entries.entry_source_type',
                    'journal_entries.ca_id',
                    'journal_entries.transaction_type',
                    'journal_entries.amount',
                    'chart_of_acs.title',
                ]);
        }

        $vouchers = [];
        foreach ($lines as $line) {
            $vouchers[$line->voucher_type . '-' . $line->entry_no][] = $line;
        }

        $loanHeads = $this->subtree(ChartOfAc::LONG_TERM_LIABILITY);
        $advanceHeads = $this->subtree(ChartOfAc::ADVANCE_DEPOSIT_PRE_PAYMENT);
        $expenseHeads = array_merge($this->subtree(ChartOfAc::INDIRECT_EXPENSES_HEAD), $this->subtree(ChartOfAc::DIRECT_EXPENSES_HEAD));

        $received = ['Sales Collection' => 0, 'Cash Withdraw From Bank' => 0, 'Refund For Supplier' => 0];
        $payment = ['Supplier Payment' => 0, 'Bank Deposit From Cash' => 0, 'Customer Refund' => 0];
        $loanReceived = [];
        $advanceReceived = [];
        $othersReceived = [];
        $loanPayment = [];
        $advancePayment = [];
        $othersPayment = [];
        $expenses = [];

        foreach ($vouchers as $voucherLines) {
            $cashDr = 0;
            $cashCr = 0;
            $source = null;
            $voucherType = null;
            $oppositeOfDr = []; // other lines on the credit side, when the cash is debited
            $oppositeOfCr = []; // other lines on the debit side, when the cash is credited
            foreach ($voucherLines as $line) {
                if ($line->ca_id == $caId) {
                    $source = $line->entry_source_type;
                    $voucherType = $line->voucher_type;
                    if ($line->transaction_type == JournalEntry::DEBIT) {
                        $cashDr += (float) $line->amount;
                    } else {
                        $cashCr += (float) $line->amount;
                    }
                } elseif ($line->transaction_type == JournalEntry::CREDIT) {
                    $oppositeOfDr[] = $line;
                } else {
                    $oppositeOfCr[] = $line;
                }
            }
            $isContra = $source == JournalEntry::MANUAL && $voucherType == VoucherType::CONTRA;

            // cash/bank debited: Received side
            if ($cashDr > 0) {
                if ($source == JournalEntry::MONEY_RECEIPT) {
                    $received['Sales Collection'] += $cashDr;
                } elseif ($isContra) {
                    $received['Cash Withdraw From Bank'] += $cashDr;
                } elseif ($source == JournalEntry::PURCHASE_RETURN_REFUND) {
                    $received['Refund For Supplier'] += $cashDr;
                } else {
                    foreach ($this->splitCash($cashDr, $oppositeOfDr) as $part) {
                        $line = $part[0];
                        $amount = $part[1];
                        if (in_array($line->ca_id, $loanHeads)) {
                            $this->addTo($loanReceived, $line->title, $amount);
                        } elseif (in_array($line->ca_id, $advanceHeads)) {
                            $this->addTo($advanceReceived, $line->title, $amount);
                        } else {
                            $this->addTo($othersReceived, $line->title, $amount);
                        }
                    }
                }
            }

            // cash/bank credited: Payment side
            if ($cashCr > 0) {
                if ($source == JournalEntry::SUPPLIER_PAYMENT) {
                    $payment['Supplier Payment'] += $cashCr;
                } elseif ($isContra) {
                    $payment['Bank Deposit From Cash'] += $cashCr;
                } elseif ($source == JournalEntry::SALES_RETURN_REFUND) {
                    $payment['Customer Refund'] += $cashCr;
                } else {
                    foreach ($this->splitCash($cashCr, $oppositeOfCr) as $part) {
                        $line = $part[0];
                        $amount = $part[1];
                        if (in_array($line->ca_id, $loanHeads)) {
                            $this->addTo($loanPayment, $line->title, $amount);
                        } elseif (in_array($line->ca_id, $advanceHeads)) {
                            $this->addTo($advancePayment, $line->title, $amount);
                        } elseif (in_array($line->ca_id, $expenseHeads)) {
                            $this->addTo($expenses, $line->title, $amount);
                        } else {
                            $this->addTo($othersPayment, $line->title, $amount);
                        }
                    }
                }
            }
        }

        return [
            'head' => $head,
            'is_bank' => $isBank,
            'opening' => $opening,
            'received' => $this->roundList($received),
            'loan_received' => $this->roundList($loanReceived),
            'advance_received' => $this->roundList($advanceReceived),
            'others_received' => $this->roundList($othersReceived),
            'payment' => $this->roundList($payment),
            'loan_payment' => $this->roundList($loanPayment),
            'advance_payment' => $this->roundList($advancePayment),
            'others_payment' => $this->roundList($othersPayment),
            'expenses' => $this->roundList($expenses),
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
        ];
    }

    // Account titles of the Group Ledger (parts_bazar ChartOfAc allParentsAndSubParents):
    // every head that has a child, main heads too, title ASC
    public function groupHeads(): array
    {
        $parentIds = DB::table('chart_of_acs')->where('root', '!=', ChartOfAc::MAIN_ROOT)->pluck('root')->all();
        $rows = DB::table('chart_of_acs')->whereIn('id', $parentIds)->orderBy('title')->get(['id', 'title', 'code']);

        $list = [];
        foreach ($rows as $row) {
            $list[] = ['value' => (string) $row->id, 'label' => $row->title];
        }
        return $list;
    }

    // Group Ledger (parts_bazar journalEntry/groupLedger)
    // Every child head of the account title with the amounts of all heads under it:
    // opening (before the From Date, journal lines and Chart Of AC Opening), Dr and Cr in the dates
    // and the balance (minus if credit). A child with nothing at all is left out.
    public function groupLedger(array $filters): array
    {
        $caId = $filters['ca_id'];
        $startDate = $filters['start_date'];
        $endDate = $filters['end_date'];

        $head = DB::table('chart_of_acs')->where('id', $caId)->first(['id', 'title', 'code']);
        $children = DB::table('chart_of_acs')->where('root', $caId)->orderBy('id')->get(['id', 'title', 'code']);

        $rows = [];
        foreach ($children as $child) {
            // the child and every head under it; a parent head can also have lines of its own
            $leaves = $this->subtree($child->id);
            $hasChild = count($leaves) > 0;
            $leaves[] = (int) $child->id;

            // opening = journal lines before the From Date + head openings before the From Date
            $before = DB::table('journal_entries')
                ->whereIn('ca_id', $leaves)
                ->where('is_canceled', 0)
                ->where('entry_date', '<', $startDate)
                ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE -amount END), 0) AS balance', [JournalEntry::DEBIT]);
            $this->companyFilter($before, $filters);
            $opening = (float) $before->value('balance');
            $opening += (float) DB::table('chart_of_ac_openings')
                ->whereIn('ca_id', $leaves)
                ->where('opening_amount_date', '<', $startDate)
                ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE -opening_amount END), 0) AS balance', [JournalEntry::DEBIT])
                ->value('balance');
            $opening = round($opening, 2);

            $inDates = DB::table('journal_entries')
                ->whereIn('ca_id', $leaves)
                ->where('is_canceled', 0)
                ->whereBetween('entry_date', [$startDate, $endDate])
                ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END), 0) AS total_dr', [JournalEntry::DEBIT])
                ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END), 0) AS total_cr', [JournalEntry::CREDIT]);
            $this->companyFilter($inDates, $filters);
            $totals = $inDates->first();
            $debit = round((float) $totals->total_dr, 2);
            $credit = round((float) $totals->total_cr, 2);
            $balance = round($opening + $debit - $credit, 2);

            if ($opening == 0 && $debit == 0 && $credit == 0 && $balance == 0) {
                continue;
            }

            $rows[] = [
                'id' => $child->id,
                'code' => $child->code,
                'title' => $child->title,
                'has_child' => $hasChild,
                'opening' => $opening,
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
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // Fixed Asset Schedule (parts_bazar journalEntry/fixedAssetSchedule)
    // Every leaf head under FIXED ASSET; one line per Chart Of AC Opening and per journal line up to the
    // To Date. Depreciation is daily: amount / 365 * rate of the head.
    //  - a line before the From Date: cost is opening, depreciation opening = days up to the From Date,
    //    current = days of the From Date to the To Date
    //  - a line in the dates: cost is addition, depreciation current = days from its date to the To Date
    public function fixedAssetSchedule(array $filters): array
    {
        $startDate = $filters['start_date'];
        $endDate = $filters['end_date'];

        // parts_bazar noChild: the head itself when it has no child
        $headIds = $this->leafHeads(ChartOfAc::FIXED_ASSET);
        if (count($headIds) == 0) {
            $headIds = [ChartOfAc::FIXED_ASSET];
        }
        $heads = DB::table('chart_of_acs')->whereIn('id', $headIds)->orderBy('id')->get(['id', 'title', 'code', 'dep']);

        $assets = [];
        foreach ($heads as $head) {
            $rate = (float) $head->dep;

            // a credit line (sale or write off of the asset) takes the cost down
            $entries = [];
            $openings = DB::table('chart_of_ac_openings')
                ->where('ca_id', $head->id)
                ->where('opening_amount_date', '<=', $endDate)
                ->orderBy('opening_amount_date')
                ->orderBy('id')
                ->get(['id', 'opening_amount_date', 'transaction_type', 'opening_amount']);
            foreach ($openings as $opening) {
                $amount = (float) $opening->opening_amount;
                if ($opening->transaction_type == JournalEntry::CREDIT) {
                    $amount = -$amount;
                }
                $entries[] = ['key' => 'op-' . $opening->id, 'entry_date' => $opening->opening_amount_date, 'amount' => $amount];
            }

            $query = DB::table('journal_entries')
                ->where('ca_id', $head->id)
                ->where('is_canceled', 0)
                ->where('entry_date', '<=', $endDate)
                ->orderBy('entry_date')
                ->orderBy('id');
            $this->companyFilter($query, $filters);
            $lines = $query->get(['id', 'entry_date', 'transaction_type', 'amount']);
            foreach ($lines as $line) {
                $amount = (float) $line->amount;
                if ($line->transaction_type == JournalEntry::CREDIT) {
                    $amount = -$amount;
                }
                $entries[] = ['key' => 'je-' . $line->id, 'entry_date' => $line->entry_date, 'amount' => $amount];
            }

            if (count($entries) == 0) {
                continue;
            }

            $rows = [];
            $totalCost = 0;
            $totalDepreciation = 0;
            foreach ($entries as $entry) {
                $amount = $entry['amount'];
                $perDay = $amount / 365 * $rate / 100;

                if ($entry['entry_date'] < $startDate) {
                    $openingCost = $amount;
                    $addition = 0;
                    $depreciationOpening = $this->daysBetween($entry['entry_date'], $startDate) * $perDay;
                    $depreciationCurrent = $this->daysBetween($startDate, $endDate) * $perDay;
                } else {
                    $openingCost = 0;
                    $addition = $amount;
                    $depreciationOpening = 0;
                    $depreciationCurrent = $this->daysBetween($entry['entry_date'], $endDate) * $perDay;
                }
                $closingCost = $openingCost + $addition;
                $closingDepreciation = $depreciationOpening + $depreciationCurrent;
                $totalCost += $closingCost;
                $totalDepreciation += $closingDepreciation;

                $rows[] = [
                    'key' => $entry['key'],
                    'entry_date' => $entry['entry_date'],
                    'opening_cost' => round($openingCost, 2),
                    'addition' => round($addition, 2),
                    'closing_cost' => round($closingCost, 2),
                    'depreciation_opening' => round($depreciationOpening, 2),
                    'depreciation_current' => round($depreciationCurrent, 2),
                    'depreciation_closing' => round($closingDepreciation, 2),
                    'written_down_value' => round($closingCost - $closingDepreciation, 2),
                ];
            }

            $assets[] = [
                'id' => $head->id,
                'title' => $head->title,
                'code' => $head->code,
                'rate' => $rate,
                'total_cost' => round($totalCost, 2),
                'total_depreciation' => round($totalDepreciation, 2),
                'rows' => $rows,
            ];
        }

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'assets' => $assets,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // Receipt And Payment Statement (parts_bazar journalEntry/receiptAndPaymentStatementReport)
    // One column per cash and bank head (heads with no child under CASH IN HAND - ALL and Cash At Bank).
    //  - Balance B/D: balance of each head before the From Date
    //  - Receipt: Dr lines of the heads from a Money Receipt, a Supplier Refund or a manual voucher
    //  - Payment: Cr lines of the heads from a Supplier Payment, a Customer Refund or a manual voucher
    //  - Balance C/D = Balance B/D + Receipt - Payment
    // One row per voucher and head.
    public function receiptAndPaymentStatement(array $filters): array
    {
        $startDate = $filters['start_date'];
        $endDate = $filters['end_date'];

        // cash heads first, then bank heads, like parts_bazar
        $headIds = array_merge($this->leafHeads(ChartOfAc::CASH_IN_HAND_ALL), $this->leafHeads(ChartOfAc::BANK));
        $titles = DB::table('chart_of_acs')->whereIn('id', $headIds)->pluck('title', 'id');
        $heads = [];
        foreach ($headIds as $headId) {
            if (isset($titles[$headId])) {
                $heads[] = ['id' => $headId, 'title' => $titles[$headId]];
            }
        }

        // Balance B/D: journal lines before the From Date + head openings up to the To Date
        $openings = [];
        foreach ($heads as $head) {
            $before = DB::table('journal_entries')
                ->where('ca_id', $head['id'])
                ->where('is_canceled', 0)
                ->where('entry_date', '<', $startDate)
                ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE -amount END), 0) AS balance', [JournalEntry::DEBIT]);
            $this->companyFilter($before, $filters);
            $balance = (float) $before->value('balance');
            $balance += (float) DB::table('chart_of_ac_openings')
                ->where('ca_id', $head['id'])
                ->where('opening_amount_date', '<=', $endDate)
                ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE -opening_amount END), 0) AS balance', [JournalEntry::DEBIT])
                ->value('balance');
            $openings[$head['id']] = round($balance, 2);
        }

        $receipts = $this->receiptPaymentLines($filters, $headIds, JournalEntry::DEBIT, [
            JournalEntry::MONEY_RECEIPT, JournalEntry::PURCHASE_RETURN_REFUND, JournalEntry::MANUAL,
        ]);
        $payments = $this->receiptPaymentLines($filters, $headIds, JournalEntry::CREDIT, [
            JournalEntry::SUPPLIER_PAYMENT, JournalEntry::SALES_RETURN_REFUND, JournalEntry::MANUAL,
        ]);

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'heads' => $heads,
            'openings' => $openings,
            'receipts' => $receipts,
            'payments' => $payments,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // cash/bank lines of one side in the dates, one row per voucher and head, with the particular:
    // the customer or supplier of the source, or the other side heads of a manual voucher
    private function receiptPaymentLines(array $filters, array $headIds, $side, array $sourceTypes): array
    {
        if (count($headIds) == 0) {
            return [];
        }

        $query = DB::table('journal_entries')
            ->whereBetween('entry_date', [$filters['start_date'], $filters['end_date']])
            ->whereIn('ca_id', $headIds)
            ->where('transaction_type', $side)
            ->whereIn('entry_source_type', $sourceTypes)
            ->where('is_canceled', 0)
            ->groupBy('voucher_type', 'entry_no', 'entry_source_type', 'entry_source_id', 'ca_id')
            ->orderByRaw('MIN(entry_date), entry_source_type, MIN(id)')
            ->selectRaw('voucher_type, entry_no, entry_source_type, entry_source_id, ca_id, MIN(entry_date) AS entry_date, MIN(narration) AS narration, SUM(amount) AS amount');
        $this->companyFilter($query, $filters);
        $lines = $query->get();

        $formats = DB::table('voucher_types')->pluck('type_format', 'id');
        $otherSide = JournalEntry::CREDIT;
        if ($side == JournalEntry::CREDIT) {
            $otherSide = JournalEntry::DEBIT;
        }
        $manualHeads = $this->otherSideHeads($lines);

        $rows = [];
        foreach ($lines as $line) {
            $particular = '';
            if ($line->entry_source_type == JournalEntry::MONEY_RECEIPT) {
                $particular = (string) DB::table('money_receipts')
                    ->join('customers', 'customers.id', '=', 'money_receipts.customer_id')
                    ->where('money_receipts.id', $line->entry_source_id)
                    ->value('customers.name');
            } elseif ($line->entry_source_type == JournalEntry::SUPPLIER_PAYMENT) {
                $particular = (string) DB::table('supplier_payments')
                    ->join('suppliers', 'suppliers.id', '=', 'supplier_payments.supplier_id')
                    ->where('supplier_payments.id', $line->entry_source_id)
                    ->value('suppliers.name');
            } elseif ($line->entry_source_type == JournalEntry::PURCHASE_RETURN_REFUND) {
                $particular = (string) DB::table('purchase_returns')
                    ->join('suppliers', 'suppliers.id', '=', 'purchase_returns.supplier_id')
                    ->where('purchase_returns.id', $line->entry_source_id)
                    ->value('suppliers.name');
            } elseif ($line->entry_source_type == JournalEntry::SALES_RETURN_REFUND) {
                $particular = (string) DB::table('sale_returns')
                    ->join('customers', 'customers.id', '=', 'sale_returns.customer_id')
                    ->where('sale_returns.id', $line->entry_source_id)
                    ->value('customers.name');
            } else {
                $key = $line->voucher_type . '-' . $line->entry_no . '-' . $otherSide;
                if (isset($manualHeads[$key])) {
                    $particular = implode(', ', $manualHeads[$key]);
                }
            }

            $format = '';
            if (isset($formats[$line->voucher_type])) {
                $format = $formats[$line->voucher_type];
            }

            $rows[] = [
                'key' => $line->voucher_type . '-' . $line->entry_no . '-' . $line->entry_source_type . '-' . $line->entry_source_id . '-' . $line->ca_id,
                'voucher_no' => $format . '# ' . $line->entry_no,
                'entry_date' => $line->entry_date,
                'particular' => $particular,
                'narration' => $line->narration,
                'ca_id' => (int) $line->ca_id,
                'amount' => round((float) $line->amount, 2),
            ];
        }
        return $rows;
    }

    // Income Statement (parts_bazar journalEntry/incomeStatement, "Statement of Profit or Loss")
    // INCOME and EXPENSE with their child heads (amount in the right column) and the grand children
    // with an amount above zero (middle column). The amount of a head is all heads under it in the dates,
    // journal lines and Chart Of AC Openings: income Cr - Dr, expense Dr - Cr.
    public function incomeStatement(array $filters): array
    {
        $sections = [];
        $sectionHeads = [
            ['id' => ChartOfAc::INCOME, 'side' => JournalEntry::CREDIT, 'total_title' => 'Gross Income'],
            ['id' => ChartOfAc::EXPENSE, 'side' => JournalEntry::DEBIT, 'total_title' => 'Total Expenses'],
        ];
        foreach ($sectionHeads as $sectionHead) {
            $head = DB::table('chart_of_acs')->where('id', $sectionHead['id'])->first(['id', 'title', 'code']);
            if (!$head) {
                continue;
            }

            $children = [];
            $total = 0;
            foreach ($this->childHeads($head->id) as $child) {
                $amount = $this->periodAmount($child->id, $sectionHead['side'], $filters);
                $total += $amount;

                // parts_bazar shows a grand child only when its amount is above zero
                $grandChildren = [];
                foreach ($this->childHeads($child->id) as $grandChild) {
                    $grandAmount = $this->periodAmount($grandChild->id, $sectionHead['side'], $filters);
                    if ($grandAmount <= 0) {
                        continue;
                    }
                    $grandChildren[] = [
                        'id' => $grandChild->id,
                        'code' => $grandChild->code,
                        'title' => $grandChild->title,
                        'has_child' => DB::table('chart_of_acs')->where('root', $grandChild->id)->exists(),
                        'amount' => $grandAmount,
                    ];
                }

                $children[] = [
                    'id' => $child->id,
                    'code' => $child->code,
                    'title' => $child->title,
                    'has_child' => DB::table('chart_of_acs')->where('root', $child->id)->exists(),
                    'amount' => $amount,
                    'children' => $grandChildren,
                ];
            }

            $sections[] = [
                'id' => $head->id,
                'code' => $head->code,
                'title' => $head->title,
                'total_title' => $sectionHead['total_title'],
                'total' => round($total, 2),
                'children' => $children,
            ];
        }

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'sections' => $sections,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // Balance Sheet (parts_bazar journalEntry/balanceSheet, "Statement of financial position")
    // Balances on the To Date (journal lines and Chart Of AC Openings up to the To Date):
    //  - Non-Current Assets: Property, Plant and Equipment = written down value of the Fixed Asset Schedule
    //  - Current Assets: the child heads of CURRENT ASSET (Dr - Cr)
    //  - Capital and Reserve: Profit & Loss A/C (income - expenses - depreciation up to the To Date)
    //    and the child heads of SHAREHOLDERS EQUITY (Cr - Dr)
    //  - Non-Current Liability: the heads with no child under NON-CURRENT LIABILITY (Cr - Dr)
    //  - Current Liabilities: the child heads of CURRENT LIABILITY (Cr - Dr)
    // A head of a group is left out when its balance is zero, like parts_bazar.
    public function balanceSheet(array $filters): array
    {
        $endDate = $filters['end_date'];

        // written down value and depreciation of the fixed assets on the To Date
        $schedule = $this->fixedAssetSchedule($filters);
        $writtenDownValue = 0;
        $depreciation = 0;
        foreach ($schedule['assets'] as $asset) {
            $writtenDownValue += $asset['total_cost'] - $asset['total_depreciation'];
            $depreciation += $asset['total_depreciation'];
        }
        $writtenDownValue = round($writtenDownValue, 2);

        $currentAssets = $this->balanceRows($this->groupOrSelf(ChartOfAc::CURRENT_ASSET), JournalEntry::DEBIT, $endDate, $filters, true);
        $equity = $this->balanceRows($this->groupOrSelf(ChartOfAc::EQUITY), JournalEntry::CREDIT, $endDate, $filters, true);
        $nonCurrentLiabilities = $this->balanceRows($this->leafOrSelf(ChartOfAc::LONG_TERM_LIABILITY), JournalEntry::CREDIT, $endDate, $filters, false);
        $currentLiabilities = $this->balanceRows($this->groupOrSelf(ChartOfAc::CURRENT_LA), JournalEntry::CREDIT, $endDate, $filters, true);

        // Profit & Loss A/C: income - expenses up to the To Date, less the depreciation of the fixed assets
        $income = $this->balanceUpTo(ChartOfAc::INCOME, JournalEntry::CREDIT, $endDate, $filters);
        $expenses = $this->balanceUpTo(ChartOfAc::EXPENSE, JournalEntry::DEBIT, $endDate, $filters);
        $profitLoss = round($income - $expenses - $depreciation, 2);

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'property_plant_equipment' => $writtenDownValue,
            'current_assets' => $currentAssets,
            'profit_loss' => $profitLoss,
            'equity' => $equity,
            'non_current_liabilities' => $nonCurrentLiabilities,
            'current_liabilities' => $currentLiabilities,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // Trial Balance (parts_bazar journalEntry/trialBalance): every head with a balance (Dr - Cr),
    // ordered by its main root, the balance in the Dr or the Cr column.
    //  - Periodical (report_type 1): openings and journal lines in the dates
    //  - AS ON (report_type 2): all openings and journal lines up to the To Date
    public function trialBalance(array $filters): array
    {
        $asOn = (int) $filters['report_type'] == 2;

        $journal = DB::table('journal_entries')
            ->where('is_canceled', 0)
            ->selectRaw('ca_id, SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->groupBy('ca_id');
        $openings = DB::table('chart_of_ac_openings')
            ->selectRaw('ca_id, SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->groupBy('ca_id');
        if ($asOn) {
            $journal->where('entry_date', '<=', $filters['end_date']);
            $openings->where('opening_amount_date', '<=', $filters['end_date']);
        } else {
            $journal->whereBetween('entry_date', [$filters['start_date'], $filters['end_date']]);
            $openings->whereBetween('opening_amount_date', [$filters['start_date'], $filters['end_date']]);
        }
        $this->companyFilter($journal, $filters);

        // Dr and Cr of every head: openings plus journal lines
        $debits = [];
        $credits = [];
        foreach ($openings->get() as $row) {
            $debits[$row->ca_id] = (float) $row->total_dr;
            $credits[$row->ca_id] = (float) $row->total_cr;
        }
        foreach ($journal->get() as $row) {
            if (!isset($debits[$row->ca_id])) {
                $debits[$row->ca_id] = 0;
                $credits[$row->ca_id] = 0;
            }
            $debits[$row->ca_id] += (float) $row->total_dr;
            $credits[$row->ca_id] += (float) $row->total_cr;
        }

        $heads = DB::table('chart_of_acs')
            ->leftJoin('chart_of_acs as main_root', 'main_root.id', '=', 'chart_of_acs.main_root_id')
            ->orderBy('chart_of_acs.main_root_id')
            ->orderBy('chart_of_acs.id')
            ->get([
                'chart_of_acs.id', 'chart_of_acs.code', 'chart_of_acs.title', 'chart_of_acs.main_root_id',
                'main_root.title as main_root_title',
            ]);

        $parents = DB::table('chart_of_acs')->where('root', '>', 0)->distinct()->pluck('root')->all();

        $rows = [];
        foreach ($heads as $head) {
            if (!isset($debits[$head->id])) {
                continue;
            }
            $balance = round($debits[$head->id] - $credits[$head->id], 2);
            if ($balance == 0) {
                continue;
            }

            // a head on the top level is its own root
            $rootId = (int) $head->main_root_id;
            $rootTitle = $head->main_root_title;
            if ($rootId == 0) {
                $rootId = (int) $head->id;
                $rootTitle = $head->title;
            }

            $debit = 0;
            $credit = 0;
            if ($balance > 0) {
                $debit = $balance;
            } else {
                $credit = abs($balance);
            }

            $rows[] = [
                'id' => $head->id,
                'code' => $head->code,
                'title' => $head->title,
                'root_id' => $rootId,
                'root_title' => $rootTitle,
                'has_child' => in_array($head->id, $parents),
                'debit' => $debit,
                'credit' => $credit,
            ];
        }

        $labels = [];
        if ($asOn) {
            $labels['Report Type'] = 'AS ON';
        } else {
            $labels['Report Type'] = 'Periodical';
        }
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // Bank Cheque Book Report (parts_bazar chequeBook/bankChequeBookReport, "Cheque Book Register Summary"):
    // one line per bank and book with the first and last leaf, the number of leaves,
    // the active leaves and the used leaves (used or canceled)
    public function bankChequeBookReport(array $filters): array
    {
        $query = DB::table('cheque_books')
            ->leftJoin('chart_of_acs as bank', 'bank.id', '=', 'cheque_books.bank_id')
            ->selectRaw('cheque_books.bank_id, cheque_books.book_no, MAX(bank.title) AS bank_name')
            ->selectRaw('MIN(cheque_books.id) AS first_id, MAX(cheque_books.id) AS last_id, COUNT(cheque_books.id) AS total_leaf')
            ->selectRaw('SUM(CASE WHEN cheque_books.status = ? THEN 1 ELSE 0 END) AS active_leaf', [ChequeBook::ACTIVE])
            ->selectRaw('SUM(CASE WHEN cheque_books.status IN (?, ?) THEN 1 ELSE 0 END) AS used_leaf', [ChequeBook::CLEARED, ChequeBook::CANCELED])
            ->groupBy('cheque_books.bank_id', 'cheque_books.book_no')
            ->orderBy('cheque_books.bank_id')
            ->orderBy('cheque_books.book_no');
        if (!empty($filters['bank_id'])) {
            $query->where('cheque_books.bank_id', $filters['bank_id']);
        }
        $books = $query->get();

        // first and last leaf of every book, by the order they were added (parts_bazar id order)
        $leafIds = [];
        foreach ($books as $book) {
            $leafIds[] = $book->first_id;
            $leafIds[] = $book->last_id;
        }
        $chequeNos = DB::table('cheque_books')->whereIn('id', $leafIds)->pluck('cheque_no', 'id');

        $rows = [];
        foreach ($books as $book) {
            $rows[] = [
                'bank_id' => $book->bank_id,
                'bank_name' => $book->bank_name,
                'book_no' => $book->book_no,
                'starts_with' => $chequeNos[$book->first_id] ?? '',
                'ends_with' => $chequeNos[$book->last_id] ?? '',
                'total_leaf' => (int) $book->total_leaf,
                'active_leaf' => (int) $book->active_leaf,
                'used_leaf' => (int) $book->used_leaf,
            ];
        }

        $labels = [];
        if (!empty($filters['bank_id'])) {
            $labels['Bank'] = DB::table('chart_of_acs')->where('id', $filters['bank_id'])->value('title');
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company(null),
            'labels' => $labels,
        ];
    }

    // Cheque Book Wise Payment Statement (parts_bazar chequeBook/chequeBookWisePaymentReport):
    // every leaf used in the dates, ordered by bank, book and cheque no, with the supplier and the amount
    public function chequeBookWisePayment(array $filters): array
    {
        $query = DB::table('cheque_books')
            ->leftJoin('chart_of_acs as bank', 'bank.id', '=', 'cheque_books.bank_id')
            ->leftJoin('suppliers', 'suppliers.id', '=', 'cheque_books.supplier_id')
            ->whereNotNull('cheque_books.used_date')
            ->whereRaw('DATE(cheque_books.used_date) BETWEEN ? AND ?', [$filters['start_date'], $filters['end_date']])
            ->orderBy('cheque_books.bank_id')
            ->orderBy('cheque_books.book_no')
            ->orderBy('cheque_books.cheque_no');
        if (!empty($filters['bank_ids'])) {
            $query->whereIn('cheque_books.bank_id', $filters['bank_ids']);
        }
        $leaves = $query->get([
            'cheque_books.id', 'cheque_books.bank_id', 'bank.title as bank_name', 'cheque_books.book_no',
            'cheque_books.cheque_no', 'cheque_books.status', 'cheque_books.used_date', 'cheque_books.used_type',
            'cheque_books.journal_type', 'cheque_books.journal_no', 'cheque_books.amount', 'suppliers.name as supplier_name',
        ]);

        $rows = [];
        foreach ($leaves as $leaf) {
            // a leaf used by a voucher has no supplier, so the voucher no is shown with it
            $voucherNo = '';
            if ($leaf->journal_no) {
                $voucherNo = VoucherType::voucherNo($leaf->journal_type, $leaf->journal_no);
            }

            $rows[] = [
                'id' => $leaf->id,
                'bank_name' => $leaf->bank_name,
                'book_no' => $leaf->book_no,
                'used_date' => substr($leaf->used_date, 0, 10),
                'supplier_name' => $leaf->supplier_name,
                'voucher_no' => $voucherNo,
                'cheque_no' => $leaf->cheque_no,
                'status' => ChequeBook::STATUS_NAMES[$leaf->status] ?? '',
                'amount' => round((float) $leaf->amount, 2),
            ];
        }

        $labels = [];
        if (!empty($filters['bank_ids'])) {
            $names = DB::table('chart_of_acs')->whereIn('id', $filters['bank_ids'])->orderBy('title')->pluck('title')->all();
            $labels['Bank'] = implode(', ', $names);
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company(null),
            'labels' => $labels,
        ];
    }

    // Cost Center Wise Expense Report (parts_bazar journalEntry/costCenterWiseExpenseReport, "Project Cost Ledger"):
    // the expense of one company in the dates, one line per voucher and one column per expense head used
    public function costCenterWiseExpense(array $filters): array
    {
        $expenseHeads = $this->subtree(ChartOfAc::EXPENSE);

        $query = DB::table('journal_entries')
            ->where('is_canceled', 0)
            ->whereIn('ca_id', $expenseHeads)
            ->whereBetween('entry_date', [$filters['start_date'], $filters['end_date']])
            ->where('journal_entries.company_id', $filters['company_id'])
            ->orderBy('id');
        $this->companyFilter($query, $filters);
        $lines = $query->get(['id', 'voucher_type', 'entry_no', 'entry_date', 'narration', 'ca_id', 'transaction_type', 'amount']);

        // one line per voucher, in the order the vouchers were made; Dr adds and Cr takes away
        $vouchers = [];
        $usedHeads = [];
        foreach ($lines as $line) {
            $key = $line->voucher_type . '-' . $line->entry_no;
            if (!isset($vouchers[$key])) {
                $vouchers[$key] = [
                    'key' => $key,
                    'entry_date' => $line->entry_date,
                    'narration' => $line->narration,
                    'voucher_no' => VoucherType::voucherNo($line->voucher_type, $line->entry_no),
                    'amounts' => [],
                ];
            }
            $amount = (float) $line->amount;
            if ($line->transaction_type == JournalEntry::CREDIT) {
                $amount = -$amount;
            }
            if (!isset($vouchers[$key]['amounts'][$line->ca_id])) {
                $vouchers[$key]['amounts'][$line->ca_id] = 0;
            }
            $vouchers[$key]['amounts'][$line->ca_id] += $amount;
            $usedHeads[$line->ca_id] = true;
        }

        $rows = [];
        foreach ($vouchers as $voucher) {
            $amounts = [];
            foreach ($voucher['amounts'] as $caId => $amount) {
                $amounts[(string) $caId] = round($amount, 2);
            }
            $voucher['amounts'] = $amounts;
            $rows[] = $voucher;
        }

        // the expense heads used, one column each (parts_bazar group by ca_id)
        $heads = [];
        if (count($usedHeads) > 0) {
            $headRows = DB::table('chart_of_acs')->whereIn('id', array_keys($usedHeads))->orderBy('id')->get(['id', 'title', 'code']);
            foreach ($headRows as $head) {
                $heads[] = ['id' => $head->id, 'title' => $head->title, 'code' => $head->code];
            }
        }

        $labels = [];
        $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');

        return [
            'heads' => $heads,
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id']),
            'labels' => $labels,
        ];
    }

    // Voucher Entry Report (parts_bazar journalEntry/voucherEntryReport): every voucher line
    // that matches the filters, with who made it and when
    public function voucherEntryReport(array $filters): array
    {
        $query = DB::table('journal_entries')
            ->leftJoin('chart_of_acs', 'chart_of_acs.id', '=', 'journal_entries.ca_id')
            ->leftJoin('companies', 'companies.id', '=', 'journal_entries.company_id')
            ->leftJoin('cost_centers', 'cost_centers.id', '=', 'journal_entries.cost_center_id')
            ->leftJoin('voucher_types', 'voucher_types.id', '=', 'journal_entries.voucher_type')
            ->leftJoin('users', 'users.id', '=', 'journal_entries.created_by')
            ->where('journal_entries.is_canceled', 0);

        // an Entry Date is used in place of the date range (like parts_bazar)
        if (!empty($filters['entry_date'])) {
            $query->where('journal_entries.entry_date', $filters['entry_date']);
        } else {
            $query->whereBetween('journal_entries.entry_date', [$filters['start_date'], $filters['end_date']]);
        }
        if (!empty($filters['entry_no'])) {
            $query->where('journal_entries.entry_no', $filters['entry_no']);
        }
        if (!empty($filters['ca_id'])) {
            $query->where('journal_entries.ca_id', $filters['ca_id']);
        }
        if (!empty($filters['voucher_type'])) {
            $query->where('journal_entries.voucher_type', $filters['voucher_type']);
        }
        if (!empty($filters['currency_id'])) {
            $query->where('journal_entries.currency_id', $filters['currency_id']);
        }
        if (!empty($filters['transaction_type'])) {
            $query->where('journal_entries.transaction_type', $filters['transaction_type']);
        }
        if (isset($filters['amount_in_foreign_currency']) && $filters['amount_in_foreign_currency'] !== '') {
            $query->where('journal_entries.amount_in_foreign_currency', $filters['amount_in_foreign_currency']);
        }
        if (isset($filters['amount']) && $filters['amount'] !== '') {
            $query->where('journal_entries.amount', $filters['amount']);
        }
        $this->companyFilter($query, $filters);

        $records = $query
            ->orderBy('journal_entries.entry_date')
            ->orderBy('journal_entries.voucher_type')
            ->orderBy('journal_entries.entry_no')
            ->orderBy('journal_entries.transaction_type')
            ->orderBy('journal_entries.id')
            ->get([
                'journal_entries.id', 'journal_entries.voucher_type', 'journal_entries.entry_date', 'journal_entries.entry_no',
                'journal_entries.currency_id', 'journal_entries.transaction_type', 'journal_entries.amount_in_foreign_currency',
                'journal_entries.amount', 'journal_entries.narration', 'journal_entries.entry_source_type',
                'journal_entries.entry_source_no', 'journal_entries.cheque_no', 'journal_entries.created_at',
                'chart_of_acs.title as head_title', 'chart_of_acs.code as head_code',
                'companies.name as company_name',
                'cost_centers.title as cost_center_title', 'cost_centers.code as cost_center_code',
                'voucher_types.name as voucher_type_name', 'voucher_types.type_format',
                'users.name as created_by_name',
            ]);

        $currencyNames = [];
        $currencyRows = DB::table('lookups')->where('type', 'currency')->get(['code', 'name']);
        foreach ($currencyRows as $currency) {
            $currencyNames[$currency->code] = $currency->name;
        }

        $rows = [];
        foreach ($records as $record) {
            $side = 'Dr';
            if ($record->transaction_type == JournalEntry::CREDIT) {
                $side = 'Cr';
            }
            $costCenter = '';
            if ($record->cost_center_title) {
                $costCenter = $this->costCenterName($record->cost_center_title, $record->cost_center_code);
            }
            $source = '';
            if (isset(JournalEntry::SOURCE_NAMES[$record->entry_source_type])) {
                $source = JournalEntry::SOURCE_NAMES[$record->entry_source_type];
            }
            $currency = '';
            if (isset($currencyNames[$record->currency_id])) {
                $currency = $currencyNames[$record->currency_id];
            }
            $createdAt = '';
            if ($record->created_at) {
                $createdAt = date('Y-m-d H:i:s', strtotime($record->created_at));
            }

            $rows[] = [
                'id' => $record->id,
                'voucher_type' => $record->voucher_type_name,
                'entry_date' => $record->entry_date,
                'voucher_no' => $record->type_format . '# ' . $record->entry_no,
                'company' => $record->company_name,
                'cost_center' => $costCenter,
                'account_head' => $record->head_title,
                'account_code' => $record->head_code,
                'currency' => $currency,
                'side' => $side,
                'foreign_amount' => (float) $record->amount_in_foreign_currency,
                'amount' => (float) $record->amount,
                'narration' => $record->narration,
                'source_no' => $record->entry_source_no,
                'source' => $source,
                'cheque_no' => $record->cheque_no,
                'created_by' => $record->created_by_name,
                'created_at' => $createdAt,
            ];
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $this->voucherEntryLabels($filters, $currencyNames),
        ];
    }

    private function voucherEntryLabels(array $filters, array $currencyNames): array
    {
        $labels = [];
        if (!empty($filters['entry_date'])) {
            $labels['Entry Date'] = date('d-m-Y', strtotime($filters['entry_date']));
        }
        if (!empty($filters['voucher_type'])) {
            $labels['Voucher Type'] = DB::table('voucher_types')->where('id', $filters['voucher_type'])->value('name');
        }
        if (!empty($filters['entry_no'])) {
            $labels['Entry No'] = $filters['entry_no'];
        }
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }
        if (!empty($filters['ca_id'])) {
            $labels['Account Head'] = DB::table('chart_of_acs')->where('id', $filters['ca_id'])->value('title');
        }
        if (!empty($filters['currency_id']) && isset($currencyNames[$filters['currency_id']])) {
            $labels['Currency'] = $currencyNames[$filters['currency_id']];
        }
        if (!empty($filters['transaction_type'])) {
            if ($filters['transaction_type'] == JournalEntry::CREDIT) {
                $labels['DR/CR'] = 'Cr';
            } else {
                $labels['DR/CR'] = 'Dr';
            }
        }
        if (isset($filters['amount_in_foreign_currency']) && $filters['amount_in_foreign_currency'] !== '') {
            $labels['Foreign Amount'] = $filters['amount_in_foreign_currency'];
        }
        if (isset($filters['amount']) && $filters['amount'] !== '') {
            $labels['BDT Amount'] = $filters['amount'];
        }
        return $labels;
    }

    // Trial Balance Two (parts_bazar journalEntry/trialBalanceTwo): every head with no child,
    // its opening before the start date, its Dr and Cr in the dates and the balance (Dr - Cr)
    public function trialBalanceTwo(array $filters): array
    {
        $startDate = $filters['start_date'];
        $endDate = $filters['end_date'];

        // opening: openings and journal lines before the start date (parts_bazar getOpeningAmount)
        $openingDr = [];
        $openingCr = [];
        $openingRows = DB::table('chart_of_ac_openings')
            ->where('opening_amount_date', '<', $startDate)
            ->selectRaw('ca_id, SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->groupBy('ca_id')
            ->get();
        foreach ($openingRows as $row) {
            $this->addAmount($openingDr, $row->ca_id, $row->total_dr);
            $this->addAmount($openingCr, $row->ca_id, $row->total_cr);
        }
        $beforeQuery = DB::table('journal_entries')
            ->where('is_canceled', 0)
            ->where('entry_date', '<', $startDate)
            ->selectRaw('ca_id, SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->groupBy('ca_id');
        $this->companyFilter($beforeQuery, $filters);
        foreach ($beforeQuery->get() as $row) {
            $this->addAmount($openingDr, $row->ca_id, $row->total_dr);
            $this->addAmount($openingCr, $row->ca_id, $row->total_cr);
        }

        // Dr and Cr in the dates: journal lines, and openings dated in the dates
        // (parts_bazar left those openings out of every column)
        $periodDr = [];
        $periodCr = [];
        $periodQuery = DB::table('journal_entries')
            ->where('is_canceled', 0)
            ->whereBetween('entry_date', [$startDate, $endDate])
            ->selectRaw('ca_id, SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->groupBy('ca_id');
        $this->companyFilter($periodQuery, $filters);
        foreach ($periodQuery->get() as $row) {
            $this->addAmount($periodDr, $row->ca_id, $row->total_dr);
            $this->addAmount($periodCr, $row->ca_id, $row->total_cr);
        }
        $periodOpenings = DB::table('chart_of_ac_openings')
            ->whereBetween('opening_amount_date', [$startDate, $endDate])
            ->selectRaw('ca_id, SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_dr', [JournalEntry::DEBIT])
            ->selectRaw('SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE 0 END) AS total_cr', [JournalEntry::CREDIT])
            ->groupBy('ca_id')
            ->get();
        foreach ($periodOpenings as $row) {
            $this->addAmount($periodDr, $row->ca_id, $row->total_dr);
            $this->addAmount($periodCr, $row->ca_id, $row->total_cr);
        }

        // heads in id order (parts_bazar caWithNoChild); a group head is shown too when lines were
        // posted to it straight, otherwise those lines are lost and the report does not balance.
        // Only its own lines are counted, so nothing is counted twice.
        $heads = DB::table('chart_of_acs')->orderBy('id')->get(['id', 'code', 'title']);

        $rows = [];
        foreach ($heads as $head) {
            $opening = $this->amountOf($openingDr, $head->id) - $this->amountOf($openingCr, $head->id);
            $debit = $this->amountOf($periodDr, $head->id);
            $credit = $this->amountOf($periodCr, $head->id);
            $balance = $opening + $debit - $credit;

            $opening = round($opening, 2);
            $debit = round($debit, 2);
            $credit = round($credit, 2);
            $balance = round($balance, 2);
            if ($opening == 0 && $debit == 0 && $credit == 0 && $balance == 0) {
                continue;
            }

            $rows[] = [
                'id' => $head->id,
                'code' => $head->code,
                'title' => $head->title,
                'opening' => $opening,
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
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    private function addAmount(array &$list, $caId, $amount): void
    {
        if (!isset($list[$caId])) {
            $list[$caId] = 0;
        }
        $list[$caId] += (float) $amount;
    }

    private function amountOf(array $list, $caId): float
    {
        if (isset($list[$caId])) {
            return $list[$caId];
        }
        return 0;
    }

    // Account VS Cost Center Transactions (parts_bazar journalEntry/accountVsCostCenterTransactionsReport):
    // one line per account head used with the cost centers, one column per cost center
    public function accountVsCostCenter(array $filters): array
    {
        $baseQuery = DB::table('journal_entries')
            ->where('is_canceled', 0)
            ->whereNotNull('cost_center_id')
            ->whereBetween('entry_date', [$filters['start_date'], $filters['end_date']]);
        $this->companyFilter($baseQuery, $filters);

        // no cost center picked: every cost center used in the dates (like parts_bazar)
        $centerIds = [];
        if (!empty($filters['cost_center_ids'])) {
            foreach ($filters['cost_center_ids'] as $centerId) {
                $centerIds[] = (int) $centerId;
            }
        } else {
            $usedQuery = clone $baseQuery;
            $usedRows = $usedQuery->select('cost_center_id')->groupBy('cost_center_id')->orderBy('cost_center_id')->get();
            foreach ($usedRows as $usedRow) {
                $centerIds[] = (int) $usedRow->cost_center_id;
            }
        }

        $centers = [];
        if (count($centerIds) > 0) {
            $centerRows = DB::table('cost_centers')->whereIn('id', $centerIds)->get(['id', 'title', 'code']);
            $centerById = [];
            foreach ($centerRows as $center) {
                $centerById[$center->id] = $center;
            }
            // keep the order the cost centers were picked in
            foreach ($centerIds as $centerId) {
                if (isset($centerById[$centerId])) {
                    $center = $centerById[$centerId];
                    $centers[] = ['id' => $center->id, 'title' => $this->costCenterName($center->title, $center->code)];
                }
            }
        }

        // Dr adds and Cr takes away for every head and cost center
        $amounts = [];
        if (count($centerIds) > 0) {
            $lineQuery = clone $baseQuery;
            $lines = $lineQuery
                ->whereIn('cost_center_id', $centerIds)
                ->select('ca_id', 'cost_center_id', 'transaction_type', DB::raw('SUM(amount) as total'))
                ->groupBy('ca_id', 'cost_center_id', 'transaction_type')
                ->get();
            foreach ($lines as $line) {
                $amount = (float) $line->total;
                if ($line->transaction_type == JournalEntry::CREDIT) {
                    $amount = -$amount;
                }
                if (!isset($amounts[$line->ca_id])) {
                    $amounts[$line->ca_id] = [];
                }
                if (!isset($amounts[$line->ca_id][$line->cost_center_id])) {
                    $amounts[$line->ca_id][$line->cost_center_id] = 0;
                }
                $amounts[$line->ca_id][$line->cost_center_id] += $amount;
            }
        }

        // heads in the order of parts_bazar group by ca_id
        $rows = [];
        if (count($amounts) > 0) {
            $heads = DB::table('chart_of_acs')->whereIn('id', array_keys($amounts))->orderBy('id')->get(['id', 'title', 'code']);
            foreach ($heads as $head) {
                $headAmounts = [];
                foreach ($amounts[$head->id] as $centerId => $amount) {
                    $headAmounts[(string) $centerId] = round($amount, 2);
                }
                $rows[] = [
                    'id' => $head->id,
                    'code' => $head->code,
                    'title' => $head->title,
                    'has_child' => DB::table('chart_of_acs')->where('root', $head->id)->exists(),
                    'amounts' => $headAmounts,
                ];
            }
        }

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }

        return [
            'cost_centers' => $centers,
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // the child heads of a group, or the group itself when it has no child
    private function groupOrSelf($rootId)
    {
        $heads = $this->childHeads($rootId);
        if (count($heads) == 0) {
            $heads = DB::table('chart_of_acs')->where('id', $rootId)->get(['id', 'title', 'code']);
        }
        return $heads;
    }

    // the heads with no child under a group, or the group itself (parts_bazar noChild)
    private function leafOrSelf($rootId)
    {
        $ids = $this->leafHeads($rootId);
        if (count($ids) == 0) {
            $ids = [$rootId];
        }
        return DB::table('chart_of_acs')->whereIn('id', $ids)->orderBy('id')->get(['id', 'title', 'code']);
    }

    private function balanceRows($heads, $side, $endDate, array $filters, $skipZero): array
    {
        $rows = [];
        foreach ($heads as $head) {
            $balance = $this->balanceUpTo($head->id, $side, $endDate, $filters);
            if ($skipZero && $balance == 0) {
                continue;
            }
            $rows[] = [
                'id' => $head->id,
                'code' => $head->code,
                'title' => $head->title,
                'has_child' => DB::table('chart_of_acs')->where('root', $head->id)->exists(),
                'amount' => $balance,
            ];
        }
        return $rows;
    }

    // balance of a head and every head under it on the date: journal lines and openings up to the date;
    // $side is the side that adds (Dr for assets, Cr for equity and liabilities)
    private function balanceUpTo($caId, $side, $endDate, array $filters): float
    {
        $ids = $this->subtree($caId);
        $ids[] = (int) $caId;

        $journal = DB::table('journal_entries')
            ->whereIn('ca_id', $ids)
            ->where('is_canceled', 0)
            ->where('entry_date', '<=', $endDate)
            ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE -amount END), 0) AS amount', [$side]);
        $this->companyFilter($journal, $filters);
        $amount = (float) $journal->value('amount');

        $amount += (float) DB::table('chart_of_ac_openings')
            ->whereIn('ca_id', $ids)
            ->where('opening_amount_date', '<=', $endDate)
            ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE -opening_amount END), 0) AS amount', [$side])
            ->value('amount');

        return round($amount, 2);
    }

    private function childHeads($rootId)
    {
        return DB::table('chart_of_acs')->where('root', $rootId)->orderBy('id')->get(['id', 'title', 'code']);
    }

    // amount of a head and every head under it in the dates, journal lines and openings;
    // $side is the side that adds (Cr for income, Dr for expense)
    private function periodAmount($caId, $side, array $filters): float
    {
        $ids = $this->subtree($caId);
        $ids[] = (int) $caId;

        $journal = DB::table('journal_entries')
            ->whereIn('ca_id', $ids)
            ->where('is_canceled', 0)
            ->whereBetween('entry_date', [$filters['start_date'], $filters['end_date']])
            ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN amount ELSE -amount END), 0) AS amount', [$side]);
        $this->companyFilter($journal, $filters);
        $amount = (float) $journal->value('amount');

        $amount += (float) DB::table('chart_of_ac_openings')
            ->whereIn('ca_id', $ids)
            ->whereBetween('opening_amount_date', [$filters['start_date'], $filters['end_date']])
            ->selectRaw('COALESCE(SUM(CASE WHEN transaction_type = ? THEN opening_amount ELSE -opening_amount END), 0) AS amount', [$side])
            ->value('amount');

        return round($amount, 2);
    }

    // whole days between two dates (parts_bazar dateDiffInDays)
    private function daysBetween($fromDate, $toDate): int
    {
        $seconds = strtotime($toDate) - strtotime($fromDate);
        return (int) abs(round($seconds / 86400));
    }

    // splits the cash amount of a voucher over its other side lines by their amounts;
    // a voucher with no other side line is shown as "Others"
    private function splitCash($cashAmount, array $oppositeLines): array
    {
        $total = 0;
        foreach ($oppositeLines as $line) {
            $total += (float) $line->amount;
        }
        if ($total <= 0) {
            return [[(object) ['ca_id' => 0, 'title' => 'Others'], $cashAmount]];
        }

        $parts = [];
        foreach ($oppositeLines as $line) {
            $parts[] = [$line, $cashAmount * (float) $line->amount / $total];
        }
        return $parts;
    }

    private function addTo(array &$list, $title, $amount): void
    {
        $title = trim((string) $title);
        if (!isset($list[$title])) {
            $list[$title] = 0;
        }
        $list[$title] += $amount;
    }

    // [title => amount] as [{title, amount}] so the order stays the same in JSON
    private function roundList(array $list): array
    {
        $rows = [];
        foreach ($list as $title => $amount) {
            $rows[] = ['title' => $title, 'amount' => round($amount, 2)];
        }
        return $rows;
    }

    // ids of every head under the root at any depth, parents included
    private function subtree($rootId): array
    {
        $ids = [];
        $level = [(int) $rootId];
        while (count($level) > 0) {
            $children = DB::table('chart_of_acs')->whereIn('root', $level)->pluck('id')->all();
            $level = [];
            foreach ($children as $childId) {
                $childId = (int) $childId;
                if (!in_array($childId, $ids)) {
                    $ids[] = $childId;
                    $level[] = $childId;
                }
            }
        }
        return $ids;
    }

    // heads with no child under the root at any depth
    private function leafHeads($rootId): array
    {
        $all = $this->subtree($rootId);
        if (count($all) == 0) {
            return [];
        }
        $parents = DB::table('chart_of_acs')->whereIn('root', $all)->pluck('root')->all();

        $leaves = [];
        foreach ($all as $id) {
            if (!in_array($id, $parents)) {
                $leaves[] = $id;
            }
        }
        return $leaves;
    }

    // Advance Report (parts_bazar common/advanceReportView)
    // Per supplier (or customer): the "advance" lines (money given / taken before any bill),
    // the Adjustment lines (old advance used to pay bills) and what is left (advance - adjustment).
    // An empty start date means "up to the end date".
    public function advanceReport(array $filters): array
    {
        $type = (string) $filters['type'];
        $ownCompanyId = $this->inventoryReports->ownCompanyId();
        $companyId = $ownCompanyId;
        if (!empty($filters['company_id'])) {
            $companyId = (int) $filters['company_id'];
        }

        if ($type === '1') {
            // supplier payments: po_no 'advance' is the advance, payment_type 5 is the adjustment
            $query = DB::table('supplier_payments')
                ->join('suppliers', 'suppliers.id', '=', 'supplier_payments.supplier_id')
                ->whereNull('supplier_payments.deleted_at')
                ->where(function ($where) {
                    $where->where('supplier_payments.po_no', SupplierPayment::ADVANCE)
                        ->orWhere('supplier_payments.payment_type', SupplierPayment::ADJUSTMENT);
                })
                ->where('supplier_payments.payment_date', '<=', $filters['end_date'])
                ->selectRaw('suppliers.id AS party_id, suppliers.name AS party_name')
                ->selectRaw('SUM(CASE WHEN supplier_payments.po_no = ? THEN supplier_payments.amount ELSE 0 END) AS advance', [SupplierPayment::ADVANCE])
                ->selectRaw('SUM(CASE WHEN supplier_payments.payment_type = ? THEN supplier_payments.amount ELSE 0 END) AS adjustment', [SupplierPayment::ADJUSTMENT])
                ->groupBy('suppliers.id', 'suppliers.name')
                ->orderBy('suppliers.name');
            if (!empty($filters['start_date'])) {
                $query->where('supplier_payments.payment_date', '>=', $filters['start_date']);
            }
            if (!empty($filters['supplier_id'])) {
                $query->where('supplier_payments.supplier_id', $filters['supplier_id']);
            }
            if ($companyId) {
                // the advance line of a PR made by a Super Admin has no company,
                // so a line counts when it or another line of the same PR is of this company
                $prsOfCompany = DB::table('supplier_payments')
                    ->whereNull('deleted_at')
                    ->where('company_id', $companyId)
                    ->select('sl_no');
                $query->where(function ($where) use ($companyId, $prsOfCompany) {
                    $where->where('supplier_payments.company_id', $companyId)
                        ->orWhereIn('supplier_payments.sl_no', $prsOfCompany);
                });
            }
        } else {
            // money receipts: order_no 'advance' is the advance, received_type 5 is the adjustment
            $query = DB::table('money_receipts')
                ->join('customers', 'customers.id', '=', 'money_receipts.customer_id')
                ->whereNull('money_receipts.deleted_at')
                ->where(function ($where) {
                    $where->where('money_receipts.order_no', MoneyReceipt::ADVANCE)
                        ->orWhere('money_receipts.received_type', MoneyReceipt::ADJUSTMENT);
                })
                ->where('money_receipts.receipt_date', '<=', $filters['end_date'])
                ->selectRaw('customers.id AS party_id, customers.name AS party_name')
                ->selectRaw('SUM(CASE WHEN money_receipts.order_no = ? THEN money_receipts.amount ELSE 0 END) AS advance', [MoneyReceipt::ADVANCE])
                ->selectRaw('SUM(CASE WHEN money_receipts.received_type = ? THEN money_receipts.amount ELSE 0 END) AS adjustment', [MoneyReceipt::ADJUSTMENT])
                ->groupBy('customers.id', 'customers.name')
                ->orderBy('customers.name');
            if (!empty($filters['start_date'])) {
                $query->where('money_receipts.receipt_date', '>=', $filters['start_date']);
            }
            if (!empty($filters['customer_id'])) {
                $query->where('money_receipts.customer_id', $filters['customer_id']);
            }
            if ($companyId) {
                $query->where('money_receipts.company_id', $companyId);
            }
        }

        $rows = [];
        foreach ($query->get() as $line) {
            $advance = round((float) $line->advance, 2);
            $adjustment = round((float) $line->adjustment, 2);
            $rows[] = [
                'party_id' => (int) $line->party_id,
                'party_name' => $line->party_name,
                'advance' => $advance,
                'adjustment' => $adjustment,
                'closing' => round($advance - $adjustment, 2),
            ];
        }

        $labels = [];
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }
        if ($type === '1' && !empty($filters['supplier_id'])) {
            $labels['Supplier'] = DB::table('suppliers')->where('id', $filters['supplier_id'])->value('name');
        }
        if ($type !== '1' && !empty($filters['customer_id'])) {
            $labels['Customer'] = DB::table('customers')->where('id', $filters['customer_id'])->value('name');
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
        ];
    }

    // Profit Loss Report (parts_bazar sellItems/profitLossReportView)
    // Every line of the approved sales in the dates, newest order first:
    // qty = sold qty - returned qty (a line with nothing left is skipped),
    // total sales = sale unit price x qty, total purchase = purchase unit price of the barcode x qty,
    // profit = total sales - total purchase and profit % = profit / total sales x 100.
    public function profitLossReport(array $filters): array
    {
        // returned qty of every sale line
        $returns = DB::table('sale_return_details')
            ->join('sale_returns', 'sale_returns.id', '=', 'sale_return_details.sale_return_id')
            ->whereNull('sale_return_details.deleted_at')
            ->whereNull('sale_returns.deleted_at')
            ->groupBy('sale_return_details.sale_detail_id')
            ->selectRaw('sale_return_details.sale_detail_id, SUM(sale_return_details.return_qty) AS return_qty');

        $query = DB::table('sale_details')
            ->join('sales', 'sales.id', '=', 'sale_details.sale_id')
            ->join('products', 'products.id', '=', 'sale_details.product_id')
            ->leftJoin('customers', 'customers.id', '=', 'sales.customer_id')
            ->leftJoinSub($returns, 'returned', 'returned.sale_detail_id', '=', 'sale_details.id')
            ->whereNull('sale_details.deleted_at')
            ->whereNull('sales.deleted_at')
            ->where('sales.status', Sale::APPROVED)
            ->whereBetween('sales.order_date', [$filters['start_date'], $filters['end_date']])
            ->select(
                'sale_details.id',
                'sales.id as sale_id',
                'sales.so_no',
                'sales.order_date',
                'customers.name as customer_name',
                'products.name as product_name',
                'products.part_number',
                'sale_details.barcode',
                'sale_details.qty',
                'sale_details.sell_price',
                'sale_details.purchase_price'
            )
            ->selectRaw('COALESCE(returned.return_qty, 0) AS return_qty')
            ->orderByDesc('sales.id')
            ->orderByDesc('sale_details.id');

        $ownCompanyId = $this->inventoryReports->ownCompanyId();
        if ($ownCompanyId) {
            $query->where('sales.company_id', $ownCompanyId);
        }
        if (!empty($filters['company_id'])) {
            $query->where('sales.company_id', $filters['company_id']);
        }
        if (!empty($filters['customer_id'])) {
            $query->where('sales.customer_id', $filters['customer_id']);
        }
        if (!empty($filters['category_id'])) {
            $query->where('products.product_category_id', $filters['category_id']);
        }
        if (!empty($filters['sub_category_id'])) {
            $query->where('products.sub_category_id', $filters['sub_category_id']);
        }
        if (!empty($filters['product_id'])) {
            $query->where('sale_details.product_id', $filters['product_id']);
        }
        if (!empty($filters['barcode'])) {
            $query->where('sale_details.barcode', $filters['barcode']);
        }

        $rows = [];
        foreach ($query->get() as $line) {
            $qty = (float) $line->qty - (float) $line->return_qty;
            if ($qty == 0) {
                continue;
            }

            $sellPrice = (float) $line->sell_price;
            $purchasePrice = (float) $line->purchase_price;
            $totalSell = round($sellPrice * $qty, 2);
            $totalPurchase = round($purchasePrice * $qty, 2);
            $profit = round($totalSell - $totalPurchase, 2);
            $percent = 0;
            if ($totalSell > 0) {
                $percent = round($profit / $totalSell * 100, 2);
            }

            $rows[] = [
                'id' => $line->id,
                'sale_id' => $line->sale_id,
                'so_no' => $line->so_no,
                'order_date' => $line->order_date,
                'customer_name' => $line->customer_name,
                'product_name' => $line->product_name,
                'part_number' => $line->part_number,
                'barcode' => $line->barcode,
                'qty' => $qty,
                'sell_price' => $sellPrice,
                'total_sell' => $totalSell,
                'purchase_price' => $purchasePrice,
                'total_purchase' => $totalPurchase,
                'profit' => $profit,
                'percent' => $percent,
            ];
        }

        $labels = [];
        if (!empty($filters['category_id'])) {
            $labels['Category'] = DB::table('categories')->where('id', $filters['category_id'])->value('name');
        }
        if (!empty($filters['sub_category_id'])) {
            $labels['Sub-Category'] = DB::table('sub_categories')->where('id', $filters['sub_category_id'])->value('name');
        }
        if (!empty($filters['company_id'])) {
            $labels['Company'] = DB::table('companies')->where('id', $filters['company_id'])->value('name');
        }
        if (!empty($filters['product_id'])) {
            $labels['Item'] = DB::table('products')->where('id', $filters['product_id'])->value('name');
        }
        if (!empty($filters['barcode'])) {
            $labels['Barcode'] = $filters['barcode'];
        }
        if (!empty($filters['customer_id'])) {
            $labels['Customer'] = DB::table('customers')->where('id', $filters['customer_id'])->value('name');
        }

        return [
            'rows' => $rows,
            'company' => $this->inventoryReports->company($filters['company_id'] ?? null),
            'labels' => $labels,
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
