"use client";
// Book Ledger (parts_bazar journalEntry/bookReport)
// One account head between the dates: the opening balance, then every opening (#OP) and voucher line
// of the head with a running balance. Particular = the heads on the other side of the voucher.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { groupSpans, rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { HeadPicker } from "@/components/report/ReportPickers";
import { accountingReportService, BookLedgerReport, BookLedgerRow } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
  ca_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "", ca_id: "" };
}

// parts_bazar shows a credit balance in brackets: 1,200 or (1,200)
function balanceText(balance: number) {
  if (balance < 0) {
    return "(" + reportMoney(Math.abs(balance)) + ")";
  }
  return reportMoney(balance);
}

// the lines of one voucher are merged; every opening is its own group
function voucherOf(row: BookLedgerRow) {
  if (row.is_opening) {
    return row.key;
  }
  return row.voucher_type + "-" + row.entry_no;
}

export default function BookLedgerPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [headText, setHeadText] = useState("");
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<BookLedgerReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Book Ledger | Multibrand POS";
    loadCompanies();
    searchFromLink();
  }, []);

  // the Group Ledger opens a head here with ?ca_id=..&start_date=..&end_date=.. (parts_bazar bookReportViewDateWise)
  function searchFromLink() {
    const params = new URLSearchParams(window.location.search);
    const caId = params.get("ca_id");
    const startDate = params.get("start_date");
    const endDate = params.get("end_date");
    if (!caId || !startDate || !endDate) {
      return;
    }
    const linkForm: SearchForm = { start_date: startDate, end_date: endDate, company_id: params.get("company_id") || "", ca_id: caId };
    setForm(linkForm);
    setFormKey((old) => old + 1);
    loadReport(linkForm);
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
    // parts_bazar: "Warning! Please select date range & account title!"
    if (!form.start_date || !form.end_date || !form.ca_id) {
      setError("Please select date range & account title!");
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
      const result = await accountingReportService.bookLedger(filledFields(searchForm));
      setReport(result);
      setSearchedForm(searchForm);
      if (result.head) {
        setHeadText(result.head.title);
      }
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
    setHeadText("");
    setError("");
    setFormKey(formKey + 1);
  }

  const rows = report ? report.rows : [];
  const voucherSpans = groupSpans(rows, voucherOf);
  const openingBalance = report ? report.opening_balance : 0;

  let totalDebit = 0;
  let totalCredit = 0;
  for (const row of rows) {
    totalDebit += row.debit;
    totalCredit += row.credit;
  }
  let closingBalance = openingBalance;
  if (rows.length > 0) {
    closingBalance = rows[rows.length - 1].balance;
  }

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    if (report.head) {
      headerLines.push(`${report.head.title} (${report.head.code})`);
    }
    headerLines.push(`From ${formatDate(searchedForm.start_date)} to ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["book-ledger-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Book Ledger" }]} />

        <ReportSearchCard title="Book Ledger" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Date From" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Date from" />
          </ReportField>
          <ReportField label="Date To" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="Date to" />
          </ReportField>
          <ReportField label="Account Title" required className="sm:col-span-2 xl:col-span-2">
            <HeadPicker
              text={headText}
              onText={(text) => {
                setHeadText(text);
                setField("ca_id", ""); // typing again clears the picked head
              }}
              onPick={(id, text) => {
                setHeadText(text);
                setField("ca_id", id);
              }}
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
            Pick the dates and the account title, then press <b>Search</b> to see the ledger.
          </div>
        )}

        {report && (
          <ReportView
            title="Book Ledger Statement"
            lines={headerLines}
            company={report.company}
            fileName="book-ledger"
            rowCount={rows.length}
            summary={[
              { label: "Opening Balance", value: balanceText(openingBalance) },
              { label: "Total Dr", value: reportMoney(totalDebit), tone: "brand" },
              { label: "Total Cr", value: reportMoney(totalCredit), tone: "brand" },
              { label: "Closing Balance", value: balanceText(closingBalance), tone: closingBalance < 0 ? "error" : "success" },
            ]}
          >
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} text-left`}>SL</th>
                  <th className={`${rptTh} text-left`}>Date</th>
                  <th className={`${rptTh} text-left`}>Voucher No</th>
                  <th className={`${rptTh} text-left`}>Particular</th>
                  <th className={`${rptTh} text-left`}>Narration</th>
                  <th className={`${rptTh} num text-right`}>Dr (Amount)</th>
                  <th className={`${rptTh} num text-right`}>Cr (Amount)</th>
                  <th className={`${rptTh} num text-right`}>Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr className="bg-gray-50 font-semibold dark:bg-white/[0.03]">
                  <td colSpan={7} className={`${rptTd} center text-center`}>Opening Balance</td>
                  <td className={`${rptTd} num text-right`}>{balanceText(openingBalance)}</td>
                </tr>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found within this date range !</td>
                  </tr>
                )}
                {rows.map((row, index) => {
                  const span = voucherSpans[index]; // only set on the first line of a voucher
                  return (
                    <tr key={row.key} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                      <td className={`${rptTd} center text-center text-gray-500`}>{index + 1}</td>
                      {span && (
                        <>
                          <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top`}>{formatDate(row.entry_date)}</td>
                          <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top font-medium text-gray-800 dark:text-white/90`}>{row.voucher_no}</td>
                          <td rowSpan={span} className={`${rptTd} min-w-[160px] align-top`}>
                            {row.particulars.map((name, nameIndex) => (
                              <div key={nameIndex}>{name}</div>
                            ))}
                          </td>
                          <td rowSpan={span} className={`${rptTd} min-w-[200px] align-top`}>{row.narration}</td>
                        </>
                      )}
                      <td className={`${rptTd} num text-right`}>{reportMoney(row.debit)}</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(row.credit)}</td>
                      <td className={`${rptTd} num text-right font-medium ${row.balance < 0 ? "text-error-600 dark:text-error-400" : ""}`}>{balanceText(row.balance)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className={rptTotal}>
                  <td colSpan={5} className={`${rptTd} num text-right`}>Total Amount</td>
                  <td className={`${rptTd} num text-right`}>{reportMoney(totalDebit)}</td>
                  <td className={`${rptTd} num text-right`}>{reportMoney(totalCredit)}</td>
                  <td className={`${rptTd} num text-right`}>{balanceText(closingBalance)}</td>
                </tr>
              </tfoot>
            </table>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
