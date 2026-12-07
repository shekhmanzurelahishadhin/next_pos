"use client";
// Cost Center Wise Expense Report (parts_bazar journalEntry/costCenterWiseExpenseReport, "Project Cost Ledger")
// The expense of one company in the dates: one line per voucher, one column per expense head used,
// the total of every line and the total of every head.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, CostCenterWiseExpense } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "" };
}

// an expense head opens its Book Ledger with the same dates and company
function ledgerLink(id: number, searched: SearchForm) {
  const params = new URLSearchParams();
  params.set("ca_id", String(id));
  params.set("start_date", searched.start_date);
  params.set("end_date", searched.end_date);
  params.set("company_id", searched.company_id);
  return "/accounting/report/book-ledger?" + params.toString();
}

export default function CostCenterWiseExpensePage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<CostCenterWiseExpense | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Cost Center Wise Expense Report | Multibrand POS";
    loadCompanies();
  }, []);

  async function loadCompanies() {
    try {
      const list = await loadOptions("/configure/companies");
      setCompanies(list);

      // a company user has only one company, so pick it
      if (list.length === 1) {
        setForm((old) => ({ ...old, company_id: list[0].value }));
      }
    } catch {
      // without the list the company can not be picked; the search tells why
    }
  }

  // the date pickers need functions that do not change on every render
  const changeStartDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, start_date: value }));
  }, []);
  const changeEndDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, end_date: value }));
  }, []);

  async function search() {
    // parts_bazar: "Warning! Please select date range & Cost Center!" (the field is the company)
    if (!form.start_date || !form.end_date || !form.company_id) {
      setError("Please select date range & Company!");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("Date To can not be before Date From.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.costCenterWiseExpense(filledFields(form));
      setReport(result);
      setSearchedForm(form);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    const newForm = emptyForm();
    if (companies.length === 1) {
      newForm.company_id = companies[0].value;
    }
    setForm(newForm);
    setError("");
    setFormKey(formKey + 1);
  }

  const heads = report ? report.heads : [];
  const rows = report ? report.rows : [];

  // total of every head and the grand total
  const headTotals: Record<string, number> = {};
  for (const head of heads) {
    headTotals[String(head.id)] = 0;
  }
  let grandTotal = 0;
  for (const row of rows) {
    for (const head of heads) {
      const value = row.amounts[String(head.id)] || 0;
      headTotals[String(head.id)] += value;
      grandTotal += value;
    }
  }

  function lineTotal(amounts: Record<string, number>) {
    let total = 0;
    for (const head of heads) {
      total += amounts[String(head.id)] || 0;
    }
    return total;
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["cost-center-wise-expense-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Cost Center Wise Expense Report" }]} />

        <ReportSearchCard title="Cost Center Wise Expense Report" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Start Date" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Start date" />
          </ReportField>
          <ReportField label="End Date" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="End date" />
          </ReportField>
          <ReportField label="Company" required>
            <ReactSelect
              options={companies}
              value={form.company_id || null}
              placeholder="Select"
              isDisabled={companies.length === 1}
              onChange={(value) => setForm((old) => ({ ...old, company_id: value ? String(value) : "" }))}
            />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and the company, then press <b>Search</b> to see its expenses head by head.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Project Cost Ledger"
            lines={headerLines}
            company={report.company}
            fileName="project-cost-ledger"
            rowCount={rows.length}
            summary={[
              { label: "Vouchers", value: String(rows.length), tone: "brand" },
              { label: "Expense Heads", value: String(heads.length) },
              { label: "Total Expense", value: reportMoney(grandTotal), tone: "error" },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">Click an expense head to open its Book Ledger.</p>
            <div className="overflow-x-auto">
              <table className="rpt-table w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className={`${rptTh} text-left`}>Date</th>
                    <th className={`${rptTh} text-left`}>Particulars</th>
                    <th className={`${rptTh} text-left`}>Voucher No</th>
                    {heads.map((head) => (
                      <th key={head.id} className={`${rptTh} num min-w-[110px] text-right`}>
                        <a
                          href={ledgerLink(head.id, searchedForm)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Book Ledger"
                          className="hover:text-brand-600 hover:underline dark:hover:text-brand-400"
                        >
                          {head.title}
                        </a>
                      </th>
                    ))}
                    <th className={`${rptTh} num min-w-[110px] text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={4 + heads.length} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                    </tr>
                  )}
                  {rows.map((row) => (
                    <tr key={row.key} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                      <td className={`${rptTd} whitespace-nowrap`}>{formatDate(row.entry_date)}</td>
                      <td className={`${rptTd} min-w-[200px]`}>{row.narration}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.voucher_no}</td>
                      {heads.map((head) => {
                        const value = row.amounts[String(head.id)];
                        return (
                          <td key={head.id} className={`${rptTd} num text-right`}>
                            {value !== undefined ? reportMoney(value) : <span className="text-gray-300 dark:text-gray-600">-</span>}
                          </td>
                        );
                      })}
                      <td className={`${rptTd} num text-right font-medium`}>{reportMoney(lineTotal(row.amounts))}</td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr className={rptTotal}>
                      <td colSpan={3} className={`${rptTd} num text-right`}>Total</td>
                      {heads.map((head) => (
                        <td key={head.id} className={`${rptTd} num text-right`}>{reportMoney(headTotals[String(head.id)])}</td>
                      ))}
                      <td className={`${rptTd} num text-right`}>{reportMoney(grandTotal)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
