"use client";
// Group Ledger (parts_bazar journalEntry/groupLedger)
// Every child head of the account title with the opening, Dr, Cr and balance of all heads under it.
// The code opens the child: its own Group Ledger when it has children, else its Book Ledger.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, GroupLedgerReport, GroupLedgerRow } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  ca_id: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), ca_id: "", company_id: "" };
}

// 2 decimals, a credit balance with a minus sign (parts_bazar: "'-' If Credit Balance")
function amount(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// link of a child head: its own Group Ledger, or the Book Ledger of a head with no child
function childLink(row: GroupLedgerRow, searched: SearchForm) {
  const params = new URLSearchParams();
  params.set("ca_id", String(row.id));
  params.set("start_date", searched.start_date);
  params.set("end_date", searched.end_date);
  if (searched.company_id) {
    params.set("company_id", searched.company_id);
  }
  if (row.has_child) {
    return "/accounting/report/group-ledger?" + params.toString();
  }
  return "/accounting/report/book-ledger?" + params.toString();
}

export default function GroupLedgerPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [heads, setHeads] = useState<Option[]>([]);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<GroupLedgerReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Group Ledger | Multibrand POS";
    loadHeads();
    loadCompanies();
    searchFromLink();
  }, []);

  async function loadHeads() {
    try {
      setHeads(await accountingReportService.groupHeads());
    } catch {
      toast.error("Failed to load account titles");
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

  // a child head opened from another Group Ledger: ?ca_id=..&start_date=..&end_date=..
  function searchFromLink() {
    const params = new URLSearchParams(window.location.search);
    const caId = params.get("ca_id");
    const startDate = params.get("start_date");
    const endDate = params.get("end_date");
    if (!caId || !startDate || !endDate) {
      return;
    }
    const linkForm: SearchForm = { start_date: startDate, end_date: endDate, ca_id: caId, company_id: params.get("company_id") || "" };
    setForm(linkForm);
    setFormKey((old) => old + 1);
    loadReport(linkForm);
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

  function search() {
    // parts_bazar: "Warning! Please select date range And Account Title"
    if (!form.start_date || !form.end_date || !form.ca_id) {
      setError("Please select date range And Account Title");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("Date To can not be before Date From.");
      return;
    }
    setError("");
    loadReport(form);
  }

  async function loadReport(searchForm: SearchForm) {
    setLoading(true);
    try {
      const result = await accountingReportService.groupLedger(filledFields(searchForm));
      setReport(result);
      setSearchedForm(searchForm);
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

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    if (report.head) {
      headerLines.push("Account Title : " + report.head.title);
    }
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["group-ledger-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Group Ledger" }]} />

        <ReportSearchCard title="Group Ledger" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Date From" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Date from" />
          </ReportField>
          <ReportField label="Date To" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="Date to" />
          </ReportField>
          <ReportField label="Account Title" required>
            <ReactSelect
              options={heads}
              value={form.ca_id || null}
              placeholder="Select"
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
            Pick the dates and the account title, then press <b>Search</b> to see the group ledger.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Group Ledger"
            lines={headerLines}
            company={report.company}
            fileName="group-ledger"
            rowCount={rows.length}
            summary={[
              { label: "Opening Balance", value: amount(totalOpening) },
              { label: "Total Dr", value: amount(totalDebit), tone: "brand" },
              { label: "Total Cr", value: amount(totalCredit), tone: "brand" },
              { label: "Balance", value: amount(totalBalance), tone: totalBalance < 0 ? "error" : "success" },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">Click a code to open it: a head with children opens its Group Ledger, others open the Book Ledger.</p>
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} text-left`}>SL</th>
                  <th className={`${rptTh} text-left`}>Code</th>
                  <th className={`${rptTh} text-left`}>Account Title</th>
                  <th className={`${rptTh} num text-right`}>Opening Balance</th>
                  <th className={`${rptTh} num text-right`}>Dr (Amount)</th>
                  <th className={`${rptTh} num text-right`}>Cr (Amount)</th>
                  <th className={`${rptTh} num text-right`}>Balance (&apos;-&apos; If Credit Balance)</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.id} className="even:bg-gray-50/60 hover:bg-brand-50/40 dark:even:bg-white/[0.02] dark:hover:bg-white/[0.04]">
                    <td className={`${rptTd} center text-center text-gray-500`}>{index + 1}</td>
                    <td className={`${rptTd} whitespace-nowrap`}>
                      <a
                        href={childLink(row, searchedForm)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={row.has_child ? "Group Ledger" : "Book Ledger"}
                        className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                      >
                        {row.code}
                      </a>
                    </td>
                    <td className={`${rptTd} min-w-[200px]`}>{row.title}</td>
                    <td className={`${rptTd} num text-right`}>{amount(row.opening)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(row.debit)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(row.credit)}</td>
                    <td className={`${rptTd} num text-right font-medium ${row.balance < 0 ? "text-error-600 dark:text-error-400" : ""}`}>{amount(row.balance)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={3} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{amount(totalOpening)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(totalDebit)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(totalCredit)}</td>
                    <td className={`${rptTd} num text-right`}>{amount(totalBalance)}</td>
                  </tr>
                </tfoot>
              )}
            </table>

            <table className="mt-16 w-full text-xs">
              <tbody>
                <tr>
                  <td className="w-1/3 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">A/C Manager</span></td>
                  <td className="w-1/3 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Director</span></td>
                  <td className="w-1/3 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Managing Director</span></td>
                </tr>
              </tbody>
            </table>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
