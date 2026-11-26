import { api } from "@/lib/api";
import { Option } from "@/lib/options";
import { ReportCompany } from "@/services/reportService";

// lists of the accounting report search forms
export interface AccountingReportOptions {
  voucher_types: Option[];
  cost_centers: Option[];
  users: Option[];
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

  async bookLedger(filters: Record<string, string>): Promise<BookLedgerReport> {
    const res = await api.get(`${URL}/book-ledger`, { params: filters });
    return res.data.data;
  }
}

export const accountingReportService = new AccountingReportService();
