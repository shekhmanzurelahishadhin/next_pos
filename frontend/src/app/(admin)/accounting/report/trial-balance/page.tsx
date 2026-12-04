"use client";
// Trial Balance (parts_bazar journalEntry/trialBalance)
// Every head with a balance, grouped by its main root, the balance in the Dr or the Cr column.
// Periodical: openings and vouchers in the dates. AS ON: everything up to the To Date.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { groupSpans, rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, TrialBalance } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  report_type: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), report_type: "", company_id: "" };
}

// parts_bazar: 1 => Periodical, 2 => AS ON
const REPORT_TYPES: Option[] = [
  { value: "1", label: "Periodical" },
  { value: "2", label: "AS ON" },
];

// parts_bazar number_format(round(abs($balance)), 2): whole taka with .00
function amount(value: number) {
  return Math.round(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// a head with children opens its Group Ledger, others the Book Ledger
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

export default function TrialBalancePage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<TrialBalance | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Trial Balance | Multibrand POS";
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

  async function search() {
    // parts_bazar: "Warning! Please select date range!" then "Warning! Please Select Report Type!"
    if (!form.start_date || !form.end_date) {
      setError("Please select date range!");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("Date To can not be before Date From.");
      return;
    }
    if (!form.report_type) {
      setError("Please Select Report Type!");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.trialBalance(filledFields(form));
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

  const rows = report ? report.rows : [];
  const rootSpans = groupSpans(rows, (row) => row.root_id);

  let totalDebit = 0;
  let totalCredit = 0;
  for (const row of rows) {
    totalDebit += row.debit;
    totalCredit += row.credit;
  }
  const difference = Math.round(totalDebit) - Math.round(totalCredit);

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["trial-balance-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Trial Balance" }]} />

        <ReportSearchCard title="Trial Balance" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Start Date" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Start date" />
          </ReportField>
          <ReportField label="End Date" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="End date" />
          </ReportField>
          <ReportField label="Report Type" required>
            <ReactSelect
              options={REPORT_TYPES}
              value={form.report_type || null}
              placeholder="Select"
              onChange={(value) => setForm((old) => ({ ...old, report_type: value ? String(value) : "" }))}
            />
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
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and the report type (<b>Periodical</b>: only the dates, <b>AS ON</b>: everything up to the end date), then press <b>Search</b>.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Trial Balance"
            lines={headerLines}
            company={report.company}
            fileName="trial-balance"
            rowCount={rows.length}
            summary={[
              { label: "Total Dr", value: amount(totalDebit), tone: "brand" },
              { label: "Total Cr", value: amount(totalCredit), tone: "brand" },
              {
                label: "Difference",
                value: difference === 0 ? "Balanced" : amount(Math.abs(difference)),
                tone: difference === 0 ? "success" : "error",
              },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">Click an account title to open its Book Ledger or Group Ledger.</p>
            <table className="rpt-table mx-auto w-full max-w-5xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} center w-12 text-center`}>SL</th>
                  <th className={`${rptTh} w-40 text-left`}>Root</th>
                  <th className={`${rptTh} w-24 text-left`}>Code</th>
                  <th className={`${rptTh} text-left`}>Account Title</th>
                  <th className={`${rptTh} num w-36 text-right`}>Dr (Amount)</th>
                  <th className={`${rptTh} num w-36 text-right`}>Cr (Amount)</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                    <td className={`${rptTd} center text-center text-gray-500`}>{index + 1}</td>
                    {rootSpans[index] !== undefined && (
                      <td rowSpan={rootSpans[index]} className={`${rptTd} align-top font-medium text-gray-800 dark:text-white/90`}>
                        {row.root_title}
                      </td>
                    )}
                    <td className={`${rptTd} whitespace-nowrap`}>{row.code}</td>
                    <td className={rptTd}>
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
                    <td className={`${rptTd} num text-right`}>{amount(row.debit)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(row.credit)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={4} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{amount(totalDebit)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(totalCredit)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
