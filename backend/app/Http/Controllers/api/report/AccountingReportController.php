<?php

namespace App\Http\Controllers\api\report;

use App\Helpers\ApiResponse;
use App\Http\Controllers\Controller;
use App\Services\accounting\JournalEntryService;
use App\Services\report\AccountingReportService;
use Illuminate\Http\Request;

class AccountingReportController extends Controller
{
    // every accounting report can use the search form lists
    const ANY_REPORT = 'permission:day-book-report.view';

    public function __construct(private AccountingReportService $service, private JournalEntryService $journalService)
    {
        $this->middleware(self::ANY_REPORT)->only('options', 'searchHeads');
        $this->middleware('permission:day-book-report.view')->only('dayBook');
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
}
