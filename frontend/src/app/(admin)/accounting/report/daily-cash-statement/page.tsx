"use client";
// Daily Cash/Bank Statement (Summary) (parts_bazar journalEntry/dailyCashStatement)
// One cash or bank head between the dates, as Receipt (A to F) and Payment (G to L) side by side,
// then the Closing Balance (M = A + F - L) and the closing balance in words.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { amountInWords } from "@/lib/inWords";
import { apiErrorMessage, filledFields, loadOptions, Option, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh } from "@/components/report/ReportView";
import { accountingReportService, CashStatementLine, DailyCashStatement } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  ca_id: string;
  company_id: string;
};

// one row of a side: a heading (A, B ...), one of its heads, or an empty row
type SideRow = { kind: "section" | "child" | "gap" | "empty"; letter?: string; label?: string; amount?: number };

// a section is [letter, heading, total, heads under it]
type Section = { letter: string; label: string; total: number; lines: CashStatementLine[] };

// parts_bazar: "-" for nothing, a minus amount in brackets, 2 decimals
function money(amount: number) {
  if (Math.abs(amount) < 0.005) {
    return "-";
  }
  const text = Math.abs(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (amount < 0) {
    return "(" + text + ")";
  }
  return text;
}

function sum(lines: CashStatementLine[]) {
  let total = 0;
  for (const line of lines) {
    total += line.amount;
  }
  return total;
}

// "2026-11-24" -> "Tuesday, November 24, 2026"
function longDate(value: string) {
  const parts = value.split("-");
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return date.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
}

// rows of one side; a gap row between the sections
function sideRows(sections: Section[]) {
  const rows: SideRow[] = [];
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    if (i > 0) {
      rows.push({ kind: "gap" });
    }
    rows.push({ kind: "section", letter: section.letter, label: section.label, amount: section.total });
    for (const line of section.lines) {
      rows.push({ kind: "child", label: line.title, amount: line.amount });
    }
  }
  return rows;
}

const mainHead = "bg-brand-50/70 font-semibold dark:bg-brand-500/10";

// the 4 cells of a side row
function SideCells({ row }: { row: SideRow | undefined }) {
  if (!row || row.kind === "empty" || row.kind === "gap") {
    const height = row && row.kind === "gap" ? "h-2" : "";
    return (
      <>
        <td className={`${rptTd} ${height} border-y-0`}></td>
        <td className={`${rptTd} ${height} border-y-0`}></td>
        <td className={`${rptTd} ${height} border-y-0`}></td>
        <td className={`${rptTd} ${height} border-y-0`}></td>
      </>
    );
  }
  if (row.kind === "section") {
    return (
      <>
        <td className={`${rptTd} ${mainHead} center border-y-0 text-center`}>{row.letter}</td>
        <td className={`${rptTd} ${mainHead} border-y-0`}>{row.label}</td>
        <td className={`${rptTd} ${mainHead} border-y-0`}></td>
        <td className={`${rptTd} ${mainHead} num border-y-0 text-right whitespace-nowrap`}>{money(row.amount || 0)}</td>
      </>
    );
  }
  return (
    <>
      <td className={`${rptTd} border-y-0`}></td>
      <td className={`${rptTd} border-y-0 text-[11px]`}>{row.label}</td>
      <td className={`${rptTd} num border-y-0 text-right text-[11px] whitespace-nowrap`}>{money(row.amount || 0)}</td>
      <td className={`${rptTd} border-y-0`}></td>
    </>
  );
}

function TotalCells({ letter, label, amount }: { letter: string; label: string; amount: number }) {
  return (
    <>
      <td className={`${rptTd} ${mainHead} center text-center`}>{letter}</td>
      <td className={`${rptTd} ${mainHead}`}>{label}</td>
      <td className={`${rptTd} ${mainHead}`}></td>
      <td className={`${rptTd} ${mainHead} num text-right whitespace-nowrap`}>{money(amount)}</td>
    </>
  );
}

export default function DailyCashStatementPage() {
  const [form, setForm] = useState<SearchForm>({ start_date: today(), end_date: today(), ca_id: "", company_id: "" });
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [heads, setHeads] = useState<Option[]>([]);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<DailyCashStatement | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Daily Cash/Bank Statement | Multibrand POS";
    loadHeads();
    loadCompanies();
  }, []);

  // parts_bazar picks the CASH IN HAND head at first
  function defaultHead(list: Option[]) {
    for (const head of list) {
      if (head.label.trim().toUpperCase() === "CASH IN HAND") {
        return head.value;
      }
    }
    if (list.length > 0) {
      return list[0].value;
    }
    return "";
  }

  async function loadHeads() {
    try {
      const list = await accountingReportService.cashBankHeads();
      setHeads(list);
      setForm((old) => ({ ...old, ca_id: defaultHead(list) }));
    } catch {
      toast.error("Failed to load report heads");
    }
  }

  async function loadCompanies() {
    try {
      const list = await loadOptions("/configure/companies");
      setCompanies(list);

      // a company user has only one company, so pick it
      if (list.length === 1) {
        setForm((old) => ({ ...old, company_id: list[0].value }));
      }
    } catch {
      // the list is only a filter, the page still works without it
    }
  }

  function setField(name: keyof SearchForm, value: string) {
    setForm((old) => ({ ...old, [name]: value }));
  }

  // the date pickers need functions that do not change on every render
  const changeStartDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, start_date: value }));
  }, []);
  const changeEndDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, end_date: value }));
  }, []);

  async function search() {
    // parts_bazar: "Warning! Please select date range & report head!"
    if (!form.start_date || !form.end_date || !form.ca_id) {
      setError("Please select date range & report head!");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("To Date can not be before From Date.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.dailyCashStatement(filledFields(form));
      setReport(result);
      setSearchedForm(form);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    let companyId = "";
    if (companies.length === 1) {
      companyId = companies[0].value;
    }
    setForm({ start_date: today(), end_date: today(), ca_id: defaultHead(heads), company_id: companyId });
    setError("");
    setFormKey(formKey + 1);
  }

  // totals, like parts_bazar
  let opening = 0;
  let totalB = 0;
  let totalC = 0;
  let totalD = 0;
  let totalE = 0;
  let totalG = 0;
  let totalH = 0;
  let totalI = 0;
  let totalJ = 0;
  let totalK = 0;
  if (report) {
    opening = report.opening;
    totalB = sum(report.received);
    totalC = sum(report.loan_received);
    totalD = sum(report.advance_received);
    totalE = sum(report.others_received);
    totalG = sum(report.payment);
    totalH = sum(report.loan_payment);
    totalI = sum(report.advance_payment);
    totalJ = sum(report.others_payment);
    totalK = sum(report.expenses);
  }
  const totalF = totalB + totalC + totalD + totalE;
  const totalL = totalG + totalH + totalI + totalJ + totalK;
  const closing = Math.round((opening + totalF - totalL) * 100) / 100;

  let receiptRows: SideRow[] = [];
  let paymentRows: SideRow[] = [];
  if (report) {
    receiptRows = sideRows([
      { letter: "A", label: "Opening Balance", total: opening, lines: [] },
      { letter: "B", label: "Received", total: totalB, lines: report.received },
      { letter: "C", label: "Loan Received", total: totalC, lines: report.loan_received },
      { letter: "D", label: "Advance Received", total: totalD, lines: report.advance_received },
      { letter: "E", label: "Others Received", total: totalE, lines: report.others_received },
    ]);
    paymentRows = sideRows([
      { letter: "G", label: "Payment", total: totalG, lines: report.payment },
      { letter: "H", label: "Loan Payment", total: totalH, lines: report.loan_payment },
      { letter: "I", label: "Advance Payment", total: totalI, lines: report.advance_payment },
      { letter: "J", label: "Others Payment", total: totalJ, lines: report.others_payment },
      { letter: "K", label: "Expenses", total: totalK, lines: report.expenses },
    ]);
  }
  let rowCount = receiptRows.length;
  if (paymentRows.length > rowCount) {
    rowCount = paymentRows.length;
  }
  const tableRows: number[] = [];
  for (let i = 0; i < rowCount; i++) {
    tableRows.push(i);
  }

  // parts_bazar: the rounded closing balance in words
  let closingInWords = "Zero Taka Only.";
  const roundedClosing = Math.round(closing);
  if (roundedClosing !== 0) {
    closingInWords = amountInWords(Math.abs(roundedClosing)) + ".";
    if (roundedClosing < 0) {
      closingInWords = "Minus " + closingInWords;
    }
  }

  let title = "Cash Statement (Summary)";
  const headerLines: string[] = [];
  if (report && searchedForm) {
    if (report.is_bank) {
      title = "Bank Statement (Summary)";
    }
    if (report.head) {
      headerLines.push(report.head.title);
    }
    if (searchedForm.start_date === searchedForm.end_date) {
      headerLines.push("Date : " + longDate(searchedForm.start_date));
    } else {
      headerLines.push("From : " + longDate(searchedForm.start_date) + "   To : " + longDate(searchedForm.end_date));
    }
  }

  return (
    <AccessRoute requiredPermissions={["daily-cash-statement-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Daily Cash/Bank Statement" }]} />

        <ReportSearchCard title="Daily Cash/Bank Statement (Summary)" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="From Date" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="From date" />
          </ReportField>
          <ReportField label="To Date" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="To date" />
          </ReportField>
          <ReportField label="Report Head" required>
            <ReactSelect
              options={heads}
              value={form.ca_id || null}
              placeholder="Select"
              isClearable={false}
              onChange={(value) => setField("ca_id", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Company">
            <ReactSelect
              options={companies}
              value={form.company_id || null}
              placeholder="All companies"
              isDisabled={companies.length === 1}
              onChange={(value) => setField("company_id", value ? String(value) : "")}
            />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and the report head, then press <b>Search</b> to see the statement.
          </div>
        )}

        {report && (
          <ReportView
            title={title}
            lines={headerLines}
            company={report.company}
            fileName="daily-cash-statement"
            rowCount={rowCount}
            summary={[
              { label: "Opening (A)", value: money(opening) },
              { label: "Total Received (F)", value: money(totalF), tone: "success" },
              { label: "Total Payment (L)", value: money(totalL), tone: "error" },
              { label: "Closing (M)", value: money(closing), tone: "brand" },
            ]}
          >
            <div className="overflow-x-auto">
              <table className="rpt-table w-full min-w-[760px] table-fixed border-collapse text-xs">
                <colgroup>
                  <col style={{ width: "3%" }} />
                  <col style={{ width: "24%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "12%" }} />
                  <col style={{ width: "1%" }} />
                  <col style={{ width: "3%" }} />
                  <col style={{ width: "24%" }} />
                  <col style={{ width: "11%" }} />
                  <col style={{ width: "12%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th colSpan={2} className={`${rptTh} text-center`}>Receipt</th>
                    <th colSpan={2} className={`${rptTh} text-center`}>Amount</th>
                    <th className="border-0 bg-transparent"></th>
                    <th colSpan={2} className={`${rptTh} text-center`}>Payment</th>
                    <th colSpan={2} className={`${rptTh} text-center`}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {tableRows.map((index) => (
                    <tr key={index}>
                      <SideCells row={receiptRows[index]} />
                      <td className="border-0"></td>
                      <SideCells row={paymentRows[index]} />
                    </tr>
                  ))}
                  <tr>
                    <TotalCells letter="F" label="Total Received (B To E)" amount={totalF} />
                    <td className="border-0"></td>
                    <TotalCells letter="L" label="Total Payment (G To K)" amount={totalL} />
                  </tr>
                  <tr>
                    <td colSpan={4} className="h-2"></td>
                    <td className="border-0"></td>
                    <td colSpan={4} className="h-2"></td>
                  </tr>
                  <tr>
                    <td colSpan={4} className={`${rptTd} border-y-0`}></td>
                    <td className="border-0"></td>
                    <TotalCells letter="M" label="Closing Balance (A + F - L)" amount={closing} />
                  </tr>
                  <tr>
                    <td colSpan={2} className={`${rptTd} center text-center font-semibold`}>In Word</td>
                    <td colSpan={7} className={rptTd}>{closingInWords}</td>
                  </tr>
                  <tr>
                    <td colSpan={2} className="center px-2 pt-12 text-center font-semibold"><span className="inline-block whitespace-nowrap border-t border-gray-800 px-2 pt-0.5 dark:border-gray-300">Prepared by</span></td>
                    <td colSpan={2} className="center px-2 pt-12 text-center font-semibold"><span className="inline-block whitespace-nowrap border-t border-gray-800 px-2 pt-0.5 dark:border-gray-300">Manager</span></td>
                    <td colSpan={3} className="center px-2 pt-12 text-center font-semibold"><span className="inline-block whitespace-nowrap border-t border-gray-800 px-2 pt-0.5 dark:border-gray-300">Auditor</span></td>
                    <td colSpan={2} className="center px-2 pt-12 text-center font-semibold"><span className="inline-block whitespace-nowrap border-t border-gray-800 px-2 pt-0.5 dark:border-gray-300">Approved by Chairman</span></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
