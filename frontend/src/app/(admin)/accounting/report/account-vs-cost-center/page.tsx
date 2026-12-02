"use client";
// Account VS Cost Center Transactions (parts_bazar journalEntry/accountVsCostCenterTransactionsReport)
// One line per account head used with the cost centers in the dates, one column per cost center
// and the total of the line. No cost center picked means every cost center used in the dates.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReactMultiSelect from "@/components/form/ReactMultiselect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, AccountVsCostCenter } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
  cost_center_ids: string[];
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "", cost_center_ids: [] };
}

// a head opens its Book Ledger (or Group Ledger when it has child heads) with the same dates and company
function ledgerLink(id: number, hasChild: boolean, searched: SearchForm) {
  const params = new URLSearchParams();
  params.set("ca_id", String(id));
  params.set("start_date", searched.start_date);
  params.set("end_date", searched.end_date);
  if (searched.company_id) {
    params.set("company_id", searched.company_id);
  }
  if (hasChild) {
    return "/accounting/report/group-ledger?" + params.toString();
  }
  return "/accounting/report/book-ledger?" + params.toString();
}

export default function AccountVsCostCenterPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [costCenters, setCostCenters] = useState<Option[]>([]);
  const [report, setReport] = useState<AccountVsCostCenter | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Account VS Cost Center Transactions | Multibrand POS";
    loadLists();
  }, []);

  async function loadLists() {
    try {
      const options = await accountingReportService.options();
      setCostCenters(options.cost_centers);
    } catch {
      // the list is only a filter, the page still works without it
    }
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

  // the date pickers need functions that do not change on every render
  const changeStartDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, start_date: value }));
  }, []);
  const changeEndDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, end_date: value }));
  }, []);

  function changeCostCenters(values: (string | number)[]) {
    const ids: string[] = [];
    for (const value of values) {
      ids.push(String(value));
    }
    setForm((old) => ({ ...old, cost_center_ids: ids }));
  }

  async function search() {
    if (!form.start_date || !form.end_date) {
      setError("Please select date range!");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("Date To can not be before Date From.");
      return;
    }
    setError("");

    const filters: Record<string, string | string[]> = { start_date: form.start_date, end_date: form.end_date };
    if (form.company_id) {
      filters.company_id = form.company_id;
    }
    if (form.cost_center_ids.length > 0) {
      filters.cost_center_ids = form.cost_center_ids;
    }

    setLoading(true);
    try {
      const result = await accountingReportService.accountVsCostCenter(filters);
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

  const centers = report ? report.cost_centers : [];
  const rows = report ? report.rows : [];

  // total of every cost center and the grand total
  const centerTotals: Record<string, number> = {};
  for (const center of centers) {
    centerTotals[String(center.id)] = 0;
  }
  let grandTotal = 0;
  for (const row of rows) {
    for (const center of centers) {
      const value = row.amounts[String(center.id)] || 0;
      centerTotals[String(center.id)] += value;
      grandTotal += value;
    }
  }

  function lineTotal(amounts: Record<string, number>) {
    let total = 0;
    for (const center of centers) {
      total += amounts[String(center.id)] || 0;
    }
    return total;
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["account-vs-cost-center-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Account VS Cost Center Transactions" }]} />

        <ReportSearchCard title="Account VS. Cost Center Transactions Report" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Start Date" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Start date" />
          </ReportField>
          <ReportField label="End Date" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="End date" />
          </ReportField>
          <ReportField label="Company">
            <ReactSelect
              options={companies}
              value={form.company_id || null}
              placeholder="All companies"
              isDisabled={companies.length === 1}
              onChange={(value) => setForm((old) => ({ ...old, company_id: value ? String(value) : "" }))}
            />
          </ReportField>
          <ReportField label="Cost Center">
            <ReactMultiSelect value={form.cost_center_ids} options={costCenters} placeholder="All cost centers" onChange={changeCostCenters} />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and cost centers (leave empty for every cost center used), then press <b>Search</b>.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Account VS. Cost Center Transactions Report"
            lines={headerLines}
            company={report.company}
            fileName="account-vs-cost-center-transactions"
            rowCount={rows.length}
            summary={[
              { label: "Account Heads", value: String(rows.length), tone: "brand" },
              { label: "Cost Centers", value: String(centers.length) },
              { label: "Net Amount (Dr - Cr)", value: reportMoney(grandTotal), tone: "success" },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">Amounts are Dr - Cr; a minus means Cr is more. Click a head to open its ledger.</p>
            <div className="overflow-x-auto">
              <table className="rpt-table w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className={`${rptTh} w-28 text-left`}>Code</th>
                    <th className={`${rptTh} text-left`}>Code Head</th>
                    {centers.map((center) => (
                      <th key={center.id} className={`${rptTh} num min-w-[110px] text-right`}>{center.title}</th>
                    ))}
                    <th className={`${rptTh} num min-w-[110px] text-right`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={3 + centers.length} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                    </tr>
                  )}
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                      <td className={`${rptTd} whitespace-nowrap`}>{row.code}</td>
                      <td className={`${rptTd} min-w-[200px]`}>
                        <a
                          href={ledgerLink(row.id, row.has_child, searchedForm)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={row.has_child ? "Group Ledger" : "Book Ledger"}
                          className="hover:text-brand-600 hover:underline dark:hover:text-brand-400"
                        >
                          {row.title}
                        </a>
                      </td>
                      {centers.map((center) => {
                        const value = row.amounts[String(center.id)];
                        return (
                          <td key={center.id} className={`${rptTd} num text-right`}>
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
                      <td colSpan={2} className={`${rptTd} num text-right`}>Total</td>
                      {centers.map((center) => (
                        <td key={center.id} className={`${rptTd} num text-right`}>{reportMoney(centerTotals[String(center.id)])}</td>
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
