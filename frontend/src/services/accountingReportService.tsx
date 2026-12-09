import { api } from "@/lib/api";
import { Option } from "@/lib/options";
import { ReportCompany } from "@/services/reportService";

// lists of the accounting report search forms
export interface AccountingReportOptions {
  voucher_types: Option[];
  cost_centers: Option[];
  users: Option[];
  currencies?: Option[];
}

export interface ReportHead {
  value: number;
  label: string;
  code: string;
}

// one Dr or Cr line of a voucher
export interface DayBookRow {
  id: number;
  entry_date: string;
  voucher_type: number;
  entry_no: string;
  voucher_no: string;
  account_head: string | null;
  cost_center: string;
  narration: string | null;
  debit: number;
  credit: number;
}

export interface DayBookReport {
  rows: DayBookRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

// one line of the Book Ledger: an opening (#OP) or a voucher line of the head
export interface BookLedgerRow {
  key: string;
  is_opening: boolean;
  entry_date: string;
  voucher_type: number | null;
  entry_no: string | null;
  voucher_no: string;
  particulars: string[];
  narration: string | null;
  debit: number;
  credit: number;
  balance: number;
}

export interface BookLedgerReport {
  head: { id: number; title: string; code: string } | null;
  opening_balance: number;
  rows: BookLedgerRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

// one head (or fixed row) of a Daily Cash/Bank Statement section
export interface CashStatementLine {
  title: string;
  amount: number;
}

export interface DailyCashStatement {
  head: { id: number; title: string; code: string } | null;
  is_bank: boolean;
  opening: number;
  received: CashStatementLine[];
  loan_received: CashStatementLine[];
  advance_received: CashStatementLine[];
  others_received: CashStatementLine[];
  payment: CashStatementLine[];
  loan_payment: CashStatementLine[];
  advance_payment: CashStatementLine[];
  others_payment: CashStatementLine[];
  expenses: CashStatementLine[];
  company: ReportCompany | null;
}

// one child head of the Group Ledger with the amounts of every head under it
export interface GroupLedgerRow {
  id: number;
  code: string;
  title: string;
  has_child: boolean;
  opening: number;
  debit: number;
  credit: number;
  balance: number;
}

export interface GroupLedgerReport {
  head: { id: number; title: string; code: string } | null;
  rows: GroupLedgerRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface FixedAssetRow {
  key: string;
  entry_date: string;
  opening_cost: number;
  addition: number;
  closing_cost: number;
  depreciation_opening: number;
  depreciation_current: number;
  depreciation_closing: number;
  written_down_value: number;
}

export interface FixedAsset {
  id: number;
  title: string;
  code: string;
  rate: number;
  total_cost: number;
  total_depreciation: number;
  rows: FixedAssetRow[];
}

export interface FixedAssetSchedule {
  assets: FixedAsset[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface ReceiptPaymentLine {
  key: string;
  voucher_no: string;
  entry_date: string;
  particular: string;
  narration: string | null;
  ca_id: number;
  amount: number;
}

export interface ReceiptPaymentStatement {
  heads: { id: number; title: string }[];
  openings: Record<string, number>;
  receipts: ReceiptPaymentLine[];
  payments: ReceiptPaymentLine[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface IncomeStatementHead {
  id: number;
  code: string;
  title: string;
  has_child: boolean;
  amount: number;
  children?: IncomeStatementHead[];
}

export interface IncomeStatementSection {
  id: number;
  code: string;
  title: string;
  total_title: string;
  total: number;
  children: IncomeStatementHead[];
}

export interface IncomeStatement {
  sections: IncomeStatementSection[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface BalanceSheetHead {
  id: number;
  code: string;
  title: string;
  has_child: boolean;
  amount: number;
}

export interface BalanceSheet {
  property_plant_equipment: number;
  current_assets: BalanceSheetHead[];
  profit_loss: number;
  equity: BalanceSheetHead[];
  non_current_liabilities: BalanceSheetHead[];
  current_liabilities: BalanceSheetHead[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface TrialBalanceRow {
  id: number;
  code: string;
  title: string;
  root_id: number;
  root_title: string | null;
  has_child: boolean;
  debit: number;
  credit: number;
}

export interface TrialBalance {
  rows: TrialBalanceRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface BankChequeBookRow {
  bank_id: number;
  bank_name: string | null;
  book_no: string;
  starts_with: string;
  ends_with: string;
  total_leaf: number;
  active_leaf: number;
  used_leaf: number;
}

export interface ChequePaymentRow {
  id: number;
  bank_name: string | null;
  book_no: string;
  used_date: string;
  supplier_name: string | null;
  voucher_no: string;
  cheque_no: string;
  status: string;
  amount: number;
}

export interface ChequeBookWisePayment {
  rows: ChequePaymentRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface CostCenterExpenseHead {
  id: number;
  title: string;
  code: string;
}

export interface CostCenterExpenseRow {
  key: string;
  entry_date: string;
  narration: string | null;
  voucher_no: string;
  amounts: Record<string, number>;
}

export interface CostCenterWiseExpense {
  heads: CostCenterExpenseHead[];
  rows: CostCenterExpenseRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface VoucherEntryRow {
  id: number;
  voucher_type: string | null;
  entry_date: string;
  voucher_no: string;
  company: string | null;
  cost_center: string;
  account_head: string | null;
  account_code: string | null;
  currency: string;
  side: string;
  foreign_amount: number;
  amount: number;
  narration: string | null;
  source_no: string | null;
  source: string;
  cheque_no: string | null;
  created_by: string | null;
  created_at: string;
}

export interface VoucherEntryReport {
  rows: VoucherEntryRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface ProfitLossRow {
  id: number;
  sale_id: number;
  so_no: string;
  order_date: string;
  customer_name: string | null;
  product_name: string;
  part_number: string | null;
  barcode: string | null;
  qty: number;
  sell_price: number;
  total_sell: number;
  purchase_price: number;
  total_purchase: number;
  profit: number;
  percent: number;
}

export interface ProfitLossReport {
  rows: ProfitLossRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface AdvanceRow {
  party_id: number;
  party_name: string;
  advance: number;
  adjustment: number;
  closing: number;
}

export interface AdvanceReport {
  rows: AdvanceRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface TrialBalanceTwoRow {
  id: number;
  code: string;
  title: string;
  opening: number;
  debit: number;
  credit: number;
  balance: number;
}

export interface TrialBalanceTwo {
  rows: TrialBalanceTwoRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface AccountVsCostCenterRow {
  id: number;
  code: string;
  title: string;
  has_child: boolean;
  amounts: Record<string, number>;
}

export interface AccountVsCostCenter {
  cost_centers: { id: number; title: string }[];
  rows: AccountVsCostCenterRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

export interface BankChequeBookReport {
  rows: BankChequeBookRow[];
  company: ReportCompany | null;
  labels: Record<string, string> | [];
}

const URL = "/reports/accounting";

class AccountingReportService {
  async options(): Promise<AccountingReportOptions> {
    const res = await api.get(`${URL}/options`);
    return res.data.data;
  }

  async searchHeads(text: string): Promise<ReportHead[]> {
    const res = await api.get(`${URL}/search-heads`, { params: { search_ca: text } });
    return res.data.data;
  }

  async dayBook(filters: Record<string, string>): Promise<DayBookReport> {
    const res = await api.get(`${URL}/day-book`, { params: filters });
    return res.data.data;
  }

  async cashBankHeads(): Promise<Option[]> {
    const res = await api.get(`${URL}/cash-bank-heads`);
    return res.data.data;
  }

  async dailyCashStatement(filters: Record<string, string>): Promise<DailyCashStatement> {
    const res = await api.get(`${URL}/daily-cash-statement`, { params: filters });
    return res.data.data;
  }

  async groupHeads(): Promise<Option[]> {
    const res = await api.get(`${URL}/group-heads`);
    return res.data.data;
  }

  async groupLedger(filters: Record<string, string>): Promise<GroupLedgerReport> {
    const res = await api.get(`${URL}/group-ledger`, { params: filters });
    return res.data.data;
  }

  async fixedAssetSchedule(filters: Record<string, string>): Promise<FixedAssetSchedule> {
    const res = await api.get(`${URL}/fixed-asset-schedule`, { params: filters });
    return res.data.data;
  }

  async receiptPaymentStatement(filters: Record<string, string>): Promise<ReceiptPaymentStatement> {
    const res = await api.get(`${URL}/receipt-payment-statement`, { params: filters });
    return res.data.data;
  }

  async incomeStatement(filters: Record<string, string>): Promise<IncomeStatement> {
    const res = await api.get(`${URL}/income-statement`, { params: filters });
    return res.data.data;
  }

  async balanceSheet(filters: Record<string, string>): Promise<BalanceSheet> {
    const res = await api.get(`${URL}/balance-sheet`, { params: filters });
    return res.data.data;
  }

  async trialBalance(filters: Record<string, string>): Promise<TrialBalance> {
    const res = await api.get(`${URL}/trial-balance`, { params: filters });
    return res.data.data;
  }

  async chequeBanks(): Promise<Option[]> {
    const res = await api.get(`${URL}/cheque-banks`);
    return res.data.data;
  }

  async bankChequeBookReport(filters: Record<string, string>): Promise<BankChequeBookReport> {
    const res = await api.get(`${URL}/bank-cheque-book`, { params: filters });
    return res.data.data;
  }

  async chequeBookWisePayment(filters: Record<string, string | string[]>): Promise<ChequeBookWisePayment> {
    const res = await api.get(`${URL}/cheque-book-wise-payment`, { params: filters });
    return res.data.data;
  }

  async costCenterWiseExpense(filters: Record<string, string>): Promise<CostCenterWiseExpense> {
    const res = await api.get(`${URL}/cost-center-wise-expense`, { params: filters });
    return res.data.data;
  }

  async accountVsCostCenter(filters: Record<string, string | string[]>): Promise<AccountVsCostCenter> {
    const res = await api.get(`${URL}/account-vs-cost-center`, { params: filters });
    return res.data.data;
  }

  async trialBalanceTwo(filters: Record<string, string>): Promise<TrialBalanceTwo> {
    const res = await api.get(`${URL}/trial-balance-two`, { params: filters });
    return res.data.data;
  }

  async voucherEntryReport(filters: Record<string, string>): Promise<VoucherEntryReport> {
    const res = await api.get(`${URL}/voucher-entry`, { params: filters });
    return res.data.data;
  }

  async profitLossReport(filters: Record<string, string>): Promise<ProfitLossReport> {
    const res = await api.get(`${URL}/profit-loss`, { params: filters });
    return res.data.data;
  }

  async advanceReport(filters: Record<string, string>): Promise<AdvanceReport> {
    const res = await api.get(`${URL}/advance`, { params: filters });
    return res.data.data;
  }

  async bookLedger(filters: Record<string, string>): Promise<BookLedgerReport> {
    const res = await api.get(`${URL}/book-ledger`, { params: filters });
    return res.data.data;
  }
}

export const accountingReportService = new AccountingReportService();
