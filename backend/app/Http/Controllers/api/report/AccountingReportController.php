<?php

namespace App\Http\Controllers\api\report;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Models\accounting\ChartOfAc;
use App\Services\accounting\JournalEntryService;
use App\Services\report\AccountingReportService;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AccountingReportController extends Controller
{
    // every accounting report can use the search form lists
    const ANY_REPORT = 'permission:day-book-report.view|book-ledger-report.view|daily-cash-statement-report.view|group-ledger-report.view|account-vs-cost-center-report.view|voucher-entry-report.view';

    public function __construct(private AccountingReportService $service, private JournalEntryService $journalService)
    {
        $this->middleware(self::ANY_REPORT)->only('options', 'searchHeads');
        $this->middleware('permission:day-book-report.view')->only('dayBook');
        $this->middleware('permission:book-ledger-report.view')->only('bookLedger');
        $this->middleware('permission:daily-cash-statement-report.view')->only('cashBankHeads', 'dailyCashStatement');
        $this->middleware('permission:group-ledger-report.view')->only('groupHeads', 'groupLedger');
        $this->middleware('permission:fixed-asset-schedule-report.view')->only('fixedAssetSchedule');
        $this->middleware('permission:receipt-payment-statement-report.view')->only('receiptAndPaymentStatement');
        $this->middleware('permission:income-statement-report.view')->only('incomeStatement');
        $this->middleware('permission:balance-sheet-report.view')->only('balanceSheet');
        $this->middleware('permission:trial-balance-report.view')->only('trialBalance');
        $this->middleware('permission:bank-cheque-book-report.view')->only('bankChequeBookReport');
        $this->middleware('permission:cheque-book-wise-payment-report.view')->only('chequeBookWisePayment');
        $this->middleware('permission:cost-center-wise-expense-report.view')->only('costCenterWiseExpense');
        $this->middleware('permission:account-vs-cost-center-report.view')->only('accountVsCostCenter');
        $this->middleware('permission:trial-balance-two-report.view')->only('trialBalanceTwo');
        $this->middleware('permission:voucher-entry-report.view')->only('voucherEntryReport');
        $this->middleware('permission:advance-report.view')->only('advanceReport');
        $this->middleware('permission:profit-loss-report.view')->only('profitLossReport');
        $this->middleware('permission:bank-cheque-book-report.view|cheque-book-wise-payment-report.view')->only('chequeBanks');
    }

    public function options()
    {
        return ApiResponse::success($this->service->options(), 'Accounting report options');
    }

    // account heads with no child, like parts_bazar chartOfAc/newCaWithNoChild
    public function searchHeads(Request $request)
    {
        return ApiResponse::success($this->journalService->searchHeads((string) $request->query('search_ca', '')), 'Account heads');
    }

    public function dayBook(Request $request)
    {
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer',
            'voucher_type' => 'nullable|integer',
            'cost_center_id' => 'nullable|integer',
            'ca_id' => 'nullable|integer',
            'created_by' => 'nullable|integer',
        ], [
            'start_date.required' => 'Please select date range!',
            'end_date.required' => 'Please select date range!',
        ]);

        return ApiResponse::success($this->service->dayBook($filters), 'Day book report retrieve successfully');
    }

    public function bookLedger(Request $request)
    {
        // parts_bazar: "Warning! Please select date range & account title!"
        $message = 'Please select date range & account title!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'ca_id' => 'required|integer|exists:chart_of_acs,id',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'ca_id.required' => $message,
            'ca_id.exists' => 'Account Title is invalid.',
        ]);

        return ApiResponse::success($this->service->bookLedger($filters), 'Book ledger retrieve successfully');
    }

    public function cashBankHeads()
    {
        return ApiResponse::success($this->service->cashBankHeads(), 'Cash and bank heads');
    }

    public function dailyCashStatement(Request $request)
    {
        // parts_bazar: "Warning! Please select date range & report head!"
        $message = 'Please select date range & report head!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'ca_id' => 'required|integer|exists:chart_of_acs,id',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'ca_id.required' => $message,
            'ca_id.exists' => 'Report Head is invalid.',
        ]);

        return ApiResponse::success($this->service->dailyCashStatement($filters), 'Daily cash statement retrieve successfully');
    }

    public function groupHeads()
    {
        return ApiResponse::success($this->service->groupHeads(), 'Group heads');
    }

    public function groupLedger(Request $request)
    {
        // parts_bazar: "Warning! Please select date range And Account Title"
        $message = 'Please select date range And Account Title';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'ca_id' => 'required|integer|exists:chart_of_acs,id',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'ca_id.required' => $message,
            'ca_id.exists' => 'Account Title is invalid.',
        ]);

        return ApiResponse::success($this->service->groupLedger($filters), 'Group ledger retrieve successfully');
    }

    public function fixedAssetSchedule(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
        ]);

        return ApiResponse::success($this->service->fixedAssetSchedule($filters), 'Fixed asset schedule retrieve successfully');
    }

    public function receiptAndPaymentStatement(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
        ]);

        return ApiResponse::success($this->service->receiptAndPaymentStatement($filters), 'Receipt and payment statement retrieve successfully');
    }

    public function incomeStatement(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
        ]);

        return ApiResponse::success($this->service->incomeStatement($filters), 'Income statement retrieve successfully');
    }

    public function balanceSheet(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
        ]);

        return ApiResponse::success($this->service->balanceSheet($filters), 'Balance sheet retrieve successfully');
    }

    public function trialBalance(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!" and "Warning! Please Select Report Type!"
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'report_type' => 'required|in:1,2',
            'company_id' => 'nullable|integer',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'report_type.required' => 'Please Select Report Type!',
            'report_type.in' => 'Report Type is invalid.',
        ]);

        return ApiResponse::success($this->service->trialBalance($filters), 'Trial balance retrieve successfully');
    }

    // bank heads for the cheque book reports (parts_bazar ChartOfAc::childDropdownList(BANK))
    public function chequeBanks()
    {
        return ApiResponse::success(ChartOfAc::bankOptions(), 'Banks');
    }

    public function bankChequeBookReport(Request $request)
    {
        // parts_bazar has no required field: an empty bank shows every bank
        $filters = $request->validate([
            'bank_id' => 'nullable|integer|exists:chart_of_acs,id',
        ], [
            'bank_id.exists' => 'Bank is invalid.',
        ]);

        return ApiResponse::success($this->service->bankChequeBookReport($filters), 'Bank cheque book report retrieve successfully');
    }

    public function chequeBookWisePayment(Request $request)
    {
        // parts_bazar: Date From and Date To, the banks can be many or none
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'bank_ids' => 'nullable|array',
            'bank_ids.*' => 'integer|exists:chart_of_acs,id',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'bank_ids.*.exists' => 'Bank is invalid.',
        ]);

        return ApiResponse::success($this->service->chequeBookWisePayment($filters), 'Cheque book wise payment statement retrieve successfully');
    }

    public function costCenterWiseExpense(Request $request)
    {
        // parts_bazar: "Warning! Please select date range & Cost Center!" (the field is the company)
        $message = 'Please select date range & Company!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'required|integer|exists:companies,id',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'company_id.required' => $message,
            'company_id.exists' => 'Company is invalid.',
        ]);

        return ApiResponse::success($this->service->costCenterWiseExpense($filters), 'Cost center wise expense report retrieve successfully');
    }

    public function voucherEntryReport(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"; every other field is a filter
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'entry_date' => 'nullable|date',
            'voucher_type' => 'nullable|integer|exists:voucher_types,id',
            'entry_no' => 'nullable|string|max:20',
            'company_id' => 'nullable|integer|exists:companies,id',
            'ca_id' => 'nullable|integer|exists:chart_of_acs,id',
            'currency_id' => 'nullable|integer',
            'transaction_type' => 'nullable|in:3,4',
            'amount_in_foreign_currency' => 'nullable|numeric|min:0',
            'amount' => 'nullable|numeric|min:0',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'voucher_type.exists' => 'Voucher Type is invalid.',
            'company_id.exists' => 'Company is invalid.',
            'ca_id.exists' => 'Account Head is invalid.',
            'transaction_type.in' => 'DR/CR is invalid.',
            'amount_in_foreign_currency.numeric' => 'Foreign Amount must be a number.',
            'amount.numeric' => 'BDT Amount must be a number.',
        ]);

        return ApiResponse::success($this->service->voucherEntryReport($filters), 'Voucher entry report retrieve successfully');
    }

    public function profitLossReport(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"; every other field is a filter
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer|exists:companies,id',
            'customer_id' => 'nullable|integer|exists:customers,id',
            'category_id' => 'nullable|integer|exists:categories,id',
            'sub_category_id' => 'nullable|integer|exists:sub_categories,id',
            'product_id' => 'nullable|integer|exists:products,id',
            'barcode' => 'nullable|string|max:100',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'end_date.after_or_equal' => 'Date To can not be before Date From.',
            'company_id.exists' => 'Company is invalid.',
            'customer_id.exists' => 'Customer is invalid.',
            'category_id.exists' => 'Category is invalid.',
            'sub_category_id.exists' => 'Sub-Category is invalid.',
            'product_id.exists' => 'Product is invalid.',
        ]);

        return ApiResponse::success($this->service->profitLossReport($filters), 'Profit loss report retrieve successfully');
    }

    public function advanceReport(Request $request)
    {
        // parts_bazar: Date To and Type are needed, an empty Date From means "up to Date To"
        $filters = $request->validate([
            'start_date' => 'nullable|date',
            'end_date' => 'required|date',
            'type' => 'required|in:1,2',
            'supplier_id' => 'nullable|integer|exists:suppliers,id',
            'customer_id' => 'nullable|integer|exists:customers,id',
            'company_id' => 'nullable|integer|exists:companies,id',
        ], [
            'end_date.required' => 'Please select date range!',
            'type.required' => 'Please select type!',
            'type.in' => 'Type is invalid.',
            'supplier_id.exists' => 'Supplier is invalid.',
            'customer_id.exists' => 'Customer is invalid.',
            'company_id.exists' => 'Company is invalid.',
        ]);

        if (!empty($filters['start_date']) && $filters['start_date'] > $filters['end_date']) {
            throw ValidationException::withMessages(['end_date' => 'Date To can not be before Date From.']);
        }

        return ApiResponse::success($this->service->advanceReport($filters), 'Advance report retrieve successfully');
    }

    public function trialBalanceTwo(Request $request)
    {
        // parts_bazar: "Warning! Please select date range!"
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer|exists:companies,id',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'company_id.exists' => 'Company is invalid.',
        ]);

        return ApiResponse::success($this->service->trialBalanceTwo($filters), 'Trial balance two retrieve successfully');
    }

    public function accountVsCostCenter(Request $request)
    {
        // parts_bazar: dates are needed, the cost centers can be many or none (none = every cost center used)
        $message = 'Please select date range!';
        $filters = $request->validate([
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'company_id' => 'nullable|integer|exists:companies,id',
            'cost_center_ids' => 'nullable|array',
            'cost_center_ids.*' => 'integer|exists:cost_centers,id',
        ], [
            'start_date.required' => $message,
            'end_date.required' => $message,
            'company_id.exists' => 'Company is invalid.',
            'cost_center_ids.*.exists' => 'Cost Center is invalid.',
        ]);

        return ApiResponse::success($this->service->accountVsCostCenter($filters), 'Account vs cost center transactions report retrieve successfully');
    }
}
