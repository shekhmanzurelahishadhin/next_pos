"use client";
// Day Book Report (parts_bazar journalEntry/dayBookReport)
// Every Dr and Cr line of the vouchers between the dates. The date, voucher no and narration
// are merged over the lines of one voucher.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import Autocomplete from "@/components/form/Autocomplete";
import Checkbox from "@/components/form/input/Checkbox";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { groupSpans, rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, AccountingReportOptions, DayBookReport, DayBookRow, ReportHead } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
  voucher_type: string;
  cost_center_id: string;
  ca_id: string;
  created_by: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "", voucher_type: "", cost_center_id: "", ca_id: "", created_by: "" };
}

// the lines of one voucher have the same type and entry no
function voucherOf(row: DayBookRow) {
  return row.voucher_type + "-" + row.entry_no;
}

export default function DayBookReportPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [headText, setHeadText] = useState("");
  const [showCostCenter, setShowCostCenter] = useState(false);
  const [showNarration, setShowNarration] = useState(false);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [options, setOptions] = useState<AccountingReportOptions>({ voucher_types: [], cost_centers: [], users: [] });
  const [report, setReport] = useState<DayBookReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Day Book Report | Multibrand POS";
    loadCompanies();
    loadOptionLists();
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

  async function loadOptionLists() {
    try {
      setOptions(await accountingReportService.options());
    } catch {
      // the lists are only filters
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
    // parts_bazar: "Warning! Please select date range!"
    if (!form.start_date || !form.end_date) {
      setError("Please select date range!");
      return;
    }
    if (form.end_date < form.start_date) {
      setError("Date To can not be before Date From.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.dayBook(filledFields(form));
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
    setHeadText("");
    setShowCostCenter(false);
    setShowNarration(false);
    setError("");
    setFormKey(formKey + 1);
  }

  const rows = report ? report.rows : [];
  const voucherSpans = groupSpans(rows, voucherOf);

  let totalDebit = 0;
  let totalCredit = 0;
  let voucherCount = 0;
  for (let i = 0; i < rows.length; i++) {
    totalDebit += rows[i].debit;
    totalCredit += rows[i].credit;
    if (voucherSpans[i]) {
      voucherCount++;
    }
  }
  totalDebit = Math.round(totalDebit * 100) / 100;
  totalCredit = Math.round(totalCredit * 100) / 100;

  // columns before the amounts, for the colSpan of the total and empty rows
  let textColumns = 3;
  if (showCostCenter) {
    textColumns++;
  }
  if (showNarration) {
    textColumns++;
  }

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} to ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  // whole vouchers must balance; with a head or cost center filter only some lines come, so show the net
  let balanceLabel = "Dr - Cr";
  let balanceTone: "success" | "error" | undefined = "success";
  let balanceText = "Balanced";
  const onlySomeLines = searchedForm !== null && (searchedForm.ca_id !== "" || searchedForm.cost_center_id !== "");
  if (onlySomeLines) {
    balanceLabel = "Net (Dr - Cr)";
    balanceTone = undefined;
    balanceText = reportMoney(Math.round((totalDebit - totalCredit) * 100) / 100);
  } else if (totalDebit !== totalCredit) {
    balanceTone = "error";
    balanceText = "Difference " + reportMoney(Math.abs(totalDebit - totalCredit));
  }

  return (
    <AccessRoute requiredPermissions={["day-book-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Day Book Report" }]} />

        <ReportSearchCard title="Day Book Report" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Date From" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Date from" />
          </ReportField>
          <ReportField label="Date To" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="Date to" />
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
          <ReportField label="Voucher Type">
            <ReactSelect
              options={options.voucher_types}
              value={form.voucher_type || null}
              placeholder="All"
              onChange={(value) => setField("voucher_type", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Cost Center">
            <ReactSelect
              options={options.cost_centers}
              value={form.cost_center_id || null}
              placeholder="All"
              onChange={(value) => setField("cost_center_id", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Account Head">
            <Autocomplete<ReportHead>
              value={headText}
              onChange={(text) => {
                setHeadText(text);
                setField("ca_id", ""); // typing again clears the picked head
              }}
              search={(term) => accountingReportService.searchHeads(term)}
              onSelect={(head) => {
                setHeadText(head.label);
                setField("ca_id", String(head.value));
              }}
              renderItem={(head) => (
                <span>
                  {head.label} <span className="text-gray-400">· {head.code}</span>
                </span>
              )}
              placeholder="Title or code"
            />
          </ReportField>
          <ReportField label="Created By">
            <ReactSelect
              options={options.users}
              value={form.created_by || null}
              placeholder="All"
              onChange={(value) => setField("created_by", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Show">
            <div className="flex h-10 items-center gap-3 whitespace-nowrap">
              <Checkbox id="show_cost_center" label={<span className="whitespace-nowrap">Cost Center</span>} checked={showCostCenter} onChange={setShowCostCenter} />
              <Checkbox id="show_narration" label={<span className="whitespace-nowrap">Narration</span>} checked={showNarration} onChange={setShowNarration} />
            </div>
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and filters, then press <b>Search</b> to see the report.
          </div>
        )}

        {report && (
          <ReportView
            title="Day Book"
            lines={headerLines}
            company={report.company}
            fileName="day-book-report"
            rowCount={rows.length}
            summary={[
              { label: "Vouchers", value: String(voucherCount) },
              { label: "Total Debit", value: reportMoney(totalDebit), tone: "brand" },
              { label: "Total Credit", value: reportMoney(totalCredit), tone: "brand" },
              { label: balanceLabel, value: balanceText, tone: balanceTone },
            ]}
          >
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} text-left`}>Entry Date</th>
                  <th className={`${rptTh} text-left`}>Voucher No</th>
                  {showCostCenter && <th className={`${rptTh} text-left`}>Cost Center</th>}
                  <th className={`${rptTh} text-left`}>Account Head</th>
                  {showNarration && <th className={`${rptTh} text-left`}>Narration</th>}
                  <th className={`${rptTh} num text-right`}>Debit Amount</th>
                  <th className={`${rptTh} num text-right`}>Credit Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={textColumns + 2} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => {
                  const span = voucherSpans[index]; // only set on the first line of a voucher
                  return (
                    <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                      {span && (
                        <>
                          <td rowSpan={span} className={`${rptTd} center whitespace-nowrap text-center align-top`}>{formatDate(row.entry_date)}</td>
                          <td rowSpan={span} className={`${rptTd} center whitespace-nowrap text-center align-top font-medium text-gray-800 dark:text-white/90`}>{row.voucher_no}</td>
                        </>
                      )}
                      {showCostCenter && <td className={`${rptTd} center whitespace-nowrap text-center`}>{row.cost_center}</td>}
                      <td className={`${rptTd} min-w-[180px]`}>{row.account_head}</td>
                      {showNarration && span && (
                        <td rowSpan={span} className={`${rptTd} min-w-[200px] align-top`}>{row.narration}</td>
                      )}
                      <td className={`${rptTd} num text-right`}>{row.debit ? reportMoney(row.debit) : ""}</td>
                      <td className={`${rptTd} num text-right`}>{row.credit ? reportMoney(row.credit) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={textColumns} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalDebit)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalCredit)}</td>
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
