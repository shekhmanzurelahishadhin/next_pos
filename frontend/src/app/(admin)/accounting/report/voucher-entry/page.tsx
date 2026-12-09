"use client";
// Voucher Entry Report (parts_bazar journalEntry/voucherEntryReport)
// Every voucher line that matches the filters, with its source, cheque, maker and time.
// An Entry Date is used in place of the date range.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import Input from "@/components/form/input/InputField";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { HeadPicker } from "@/components/report/ReportPickers";
import { accountingReportService, VoucherEntryReport } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  entry_date: string;
  voucher_type: string;
  entry_no: string;
  company_id: string;
  ca_id: string;
  currency_id: string;
  transaction_type: string;
  amount_in_foreign_currency: string;
  amount: string;
};

function emptyForm(): SearchForm {
  return {
    start_date: firstDayOfMonth(),
    end_date: today(),
    entry_date: "",
    voucher_type: "",
    entry_no: "",
    company_id: "",
    ca_id: "",
    currency_id: "",
    transaction_type: "",
    amount_in_foreign_currency: "",
    amount: "",
  };
}

const SIDES: Option[] = [
  { value: "3", label: "Dr" },
  { value: "4", label: "Cr" },
];

export default function VoucherEntryReportPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [entryKey, setEntryKey] = useState(0); // changing it gives a fresh Entry Date picker on clear
  const [headText, setHeadText] = useState("");
  const [voucherTypes, setVoucherTypes] = useState<Option[]>([]);
  const [currencies, setCurrencies] = useState<Option[]>([]);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<VoucherEntryReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Voucher Entry Report | Multibrand POS";
    loadLists();
  }, []);

  async function loadLists() {
    try {
      const options = await accountingReportService.options();
      setVoucherTypes(options.voucher_types);
      if (options.currencies) {
        setCurrencies(options.currencies);
      }
    } catch {
      // the lists are only filters, the page still works without them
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
  const changeEntryDate = useCallback((_dates: Date[], value: string) => {
    setForm((old) => ({ ...old, entry_date: value }));
  }, []);

  function clearEntryDate() {
    setField("entry_date", "");
    setEntryKey(entryKey + 1);
  }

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
    if (form.amount_in_foreign_currency !== "" && isNaN(Number(form.amount_in_foreign_currency))) {
      setError("Foreign Amount must be a number.");
      return;
    }
    if (form.amount !== "" && isNaN(Number(form.amount))) {
      setError("BDT Amount must be a number.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.voucherEntryReport(filledFields(form));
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
    setError("");
    setFormKey(formKey + 1);
  }

  const rows = report ? report.rows : [];

  let foreignTotal = 0;
  let amountTotal = 0;
  let debitTotal = 0;
  let creditTotal = 0;
  for (const row of rows) {
    foreignTotal += row.foreign_amount;
    amountTotal += row.amount;
    if (row.side === "Dr") {
      debitTotal += row.amount;
    } else {
      creditTotal += row.amount;
    }
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    if (searchedForm.entry_date) {
      headerLines.push(`Entry Date ${formatDate(searchedForm.entry_date)}`);
    } else {
      headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    }
    for (const line of labelLines(report.labels)) {
      if (!line.startsWith("Entry Date")) {
        headerLines.push(line);
      }
    }
  }

  return (
    <AccessRoute requiredPermissions={["voucher-entry-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Voucher Entry Report" }]} />

        <ReportSearchCard title="Voucher Entry Report" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Start Date" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Start date" />
          </ReportField>
          <ReportField label="End Date" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="End date" />
          </ReportField>
          <ReportField label="Voucher Type">
            <ReactSelect
              options={voucherTypes}
              value={form.voucher_type || null}
              placeholder="All types"
              onChange={(value) => setField("voucher_type", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Entry Date">
            <DatePicker key={`entry${formKey}-${entryKey}`} id="rpt_entry_date" defaultDate={form.entry_date || undefined} onChange={changeEntryDate} placeholder="Any date in the range" />
            {form.entry_date && (
              <button type="button" onClick={clearEntryDate} className="mt-1 text-[11px] text-brand-600 hover:underline dark:text-brand-400">
                Clear (use the date range)
              </button>
            )}
          </ReportField>
          <ReportField label="Entry No">
            <Input value={form.entry_no} placeholder="e.g. 2611001" onChange={(e) => setField("entry_no", e.target.value.trim())} />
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
          <ReportField label="Account Head" className="sm:col-span-2 xl:col-span-2">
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
          <ReportField label="Currency">
            <ReactSelect
              options={currencies}
              value={form.currency_id || null}
              placeholder="All currencies"
              onChange={(value) => setField("currency_id", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="DR/CR">
            <ReactSelect
              options={SIDES}
              value={form.transaction_type || null}
              placeholder="Both"
              onChange={(value) => setField("transaction_type", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Foreign Amount">
            <Input type="number" min="0" value={form.amount_in_foreign_currency} placeholder="Exact amount" onChange={(e) => setField("amount_in_foreign_currency", e.target.value)} />
          </ReportField>
          <ReportField label="BDT Amount">
            <Input type="number" min="0" value={form.amount} placeholder="Exact amount" onChange={(e) => setField("amount", e.target.value)} />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and any other filter, then press <b>Search</b> to see the voucher lines.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Voucher Entry Report"
            lines={headerLines}
            company={report.company}
            fileName="voucher-entry-report"
            rowCount={rows.length}
            summary={[
              { label: "Lines", value: String(rows.length), tone: "brand" },
              { label: "Total Dr", value: reportMoney(debitTotal), tone: "success" },
              { label: "Total Cr", value: reportMoney(creditTotal), tone: "error" },
            ]}
          >
            <div className="overflow-x-auto">
              <table className="rpt-table w-full border-collapse text-xs">
                <thead>
                  <tr>
                    <th className={`${rptTh} center text-center`}>SL</th>
                    <th className={`${rptTh} text-left`}>Voucher Type</th>
                    <th className={`${rptTh} text-left`}>Entry Date</th>
                    <th className={`${rptTh} text-left`}>Voucher No</th>
                    <th className={`${rptTh} text-left`}>Company</th>
                    <th className={`${rptTh} text-left`}>Cost Center</th>
                    <th className={`${rptTh} text-left`}>Account Head</th>
                    <th className={`${rptTh} text-left`}>Currency</th>
                    <th className={`${rptTh} center text-center`}>DR/CR</th>
                    <th className={`${rptTh} num text-right`}>Foreign Amount</th>
                    <th className={`${rptTh} num text-right`}>BDT Amount</th>
                    <th className={`${rptTh} text-left`}>Narration</th>
                    <th className={`${rptTh} text-left`}>Entry No</th>
                    <th className={`${rptTh} text-left`}>Entry Point</th>
                    <th className={`${rptTh} text-left`}>Cheque No</th>
                    <th className={`${rptTh} text-left`}>Created By</th>
                    <th className={`${rptTh} text-left`}>Created Time</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={17} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                    </tr>
                  )}
                  {rows.map((row, index) => (
                    <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                      <td className={`${rptTd} center text-center`}>{index + 1}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.voucher_type}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{formatDate(row.entry_date)}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.voucher_no}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.company}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.cost_center}</td>
                      <td className={`${rptTd} min-w-[160px]`}>{row.account_head}</td>
                      <td className={rptTd}>{row.currency}</td>
                      <td className={`${rptTd} center text-center`}>{row.side}</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(row.foreign_amount)}</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(row.amount)}</td>
                      <td className={`${rptTd} min-w-[180px]`}>{row.narration}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.source_no ? row.source_no : <span className="text-gray-400">Not Set</span>}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.source}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.cheque_no}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.created_by}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.created_at}</td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr className={rptTotal}>
                      <td colSpan={9} className={`${rptTd} num text-right`}>Grand Total:</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(foreignTotal)}</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(amountTotal)}</td>
                      <td colSpan={6} className={rptTd}></td>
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
