"use client";
// Trial Balance Two (parts_bazar journalEntry/trialBalanceTwo)
// Every head with no child: opening balance before the start date, Dr and Cr in the dates
// and the balance at the end ('-' when it is a credit balance).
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
import { accountingReportService, TrialBalanceTwo } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "" };
}

// the code opens the Book Ledger of the head with the same dates (parts_bazar TrailBalancePreview)
function ledgerLink(id: number, searched: SearchForm) {
  const params = new URLSearchParams();
  params.set("ca_id", String(id));
  params.set("start_date", searched.start_date);
  params.set("end_date", searched.end_date);
  if (searched.company_id) {
    params.set("company_id", searched.company_id);
  }
  return "/accounting/report/book-ledger?" + params.toString();
}

export default function TrialBalanceTwoPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<TrialBalanceTwo | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Trial Balance Two | Multibrand POS";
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
    // parts_bazar: "Warning! Please select date range!"
    if (!form.start_date || !form.end_date) {
      setError("Please select date range!");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("End Date can not be before Start Date.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.trialBalanceTwo(filledFields(form));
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

  let totalOpening = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  let totalBalance = 0;
  for (const row of rows) {
    totalOpening += row.opening;
    totalDebit += row.debit;
    totalCredit += row.credit;
    totalBalance += row.balance;
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["trial-balance-two-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Trial Balance Two" }]} />

        <ReportSearchCard title="Trial Balance Two" onSearch={search} onReset={reset} loading={loading} error={error}>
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
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates, then press <b>Search</b> to see the opening, Dr, Cr and balance of every account head.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Trial Balance Two"
            lines={headerLines}
            company={report.company}
            fileName="trial-balance-two"
            rowCount={rows.length}
            summary={[
              { label: "Account Heads", value: String(rows.length), tone: "brand" },
              { label: "Total Dr", value: reportMoney(totalDebit), tone: "success" },
              { label: "Total Cr", value: reportMoney(totalCredit), tone: "error" },
              { label: "Closing Balance", value: reportMoney(totalBalance) },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">Click a code to open its Book Ledger.</p>
            <table className="rpt-table mx-auto w-full max-w-6xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} center w-12 text-center`}>SL</th>
                  <th className={`${rptTh} w-28 text-left`}>Code</th>
                  <th className={`${rptTh} text-left`}>Account Title</th>
                  <th className={`${rptTh} num w-36 text-right`}>Opening Balance</th>
                  <th className={`${rptTh} num w-36 text-right`}>Dr (Amount)</th>
                  <th className={`${rptTh} num w-36 text-right`}>Cr (Amount)</th>
                  <th className={`${rptTh} num w-40 text-right`}>Balance (&apos;-&apos; If Credit Balance)</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                    <td className={`${rptTd} center text-center`}>{index + 1}</td>
                    <td className={`${rptTd} whitespace-nowrap`}>
                      <a
                        href={ledgerLink(row.id, searchedForm)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Book Ledger"
                        className="text-brand-600 hover:underline dark:text-brand-400"
                      >
                        {row.code}
                      </a>
                    </td>
                    <td className={rptTd}>{row.title}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(row.opening)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(row.debit)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(row.credit)}</td>
                    <td className={`${rptTd} num text-right font-medium`}>{reportMoney(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={3} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalOpening)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalDebit)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalCredit)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalBalance)}</td>
                  </tr>
                </tfoot>
              )}
            </table>

            <table className="mt-16 w-full text-xs">
              <tbody>
                <tr>
                  <td className="w-1/3 px-2 text-left font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">A/C Manager</span></td>
                  <td className="w-1/3 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Director</span></td>
                  <td className="w-1/3 px-2 text-right font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Managing Director</span></td>
                </tr>
              </tbody>
            </table>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
