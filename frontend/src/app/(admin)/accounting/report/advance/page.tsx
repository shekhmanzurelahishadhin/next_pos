"use client";
// Advance Report (parts_bazar common/advanceReport)
// Per supplier (or customer): advance given (or taken), the adjustment made from it and the advance left.
// Date To and Type are needed; an empty Date From means "up to Date To".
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
import { CustomerPicker, SupplierPicker } from "@/components/report/ReportPickers";
import { AdvanceReport, accountingReportService } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  type: string;
  supplier_id: string;
  customer_id: string;
  company_id: string;
};

const TYPES: Option[] = [
  { value: "1", label: "Supplier" },
  { value: "2", label: "Customer" },
];

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), type: "", supplier_id: "", customer_id: "", company_id: "" };
}

export default function AdvanceReportPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [fromKey, setFromKey] = useState(0); // changing it gives a fresh Date From picker on clear
  const [partyText, setPartyText] = useState("");
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<AdvanceReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Advance Report | Multibrand POS";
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

  function clearStartDate() {
    setForm((old) => ({ ...old, start_date: "" }));
    setFromKey(fromKey + 1);
  }

  // parts_bazar shows the supplier box or the customer box by the type and empties the other one
  function changeType(value: string) {
    setForm((old) => ({ ...old, type: value, supplier_id: "", customer_id: "" }));
    setPartyText("");
  }

  function changePartyText(text: string) {
    setPartyText(text);
    // typing again clears the picked supplier / customer
    setForm((old) => ({ ...old, supplier_id: "", customer_id: "" }));
  }

  function pickParty(id: string, text: string) {
    setPartyText(text);
    if (form.type === "1") {
      setForm((old) => ({ ...old, supplier_id: id, customer_id: "" }));
    } else {
      setForm((old) => ({ ...old, customer_id: id, supplier_id: "" }));
    }
  }

  async function search() {
    // parts_bazar: "Warning! Please select date range!" and "Warning! Please select type!"
    if (!form.end_date) {
      setError("Please select date range!");
      return;
    }
    if (!form.type) {
      setError("Please select type!");
      return;
    }
    if (form.start_date && form.end_date < form.start_date) {
      setError("Date To can not be before Date From.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.advanceReport(filledFields(form));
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
    setPartyText("");
    setError("");
    setFormKey(formKey + 1);
  }

  const rows = report ? report.rows : [];
  const isSupplier = searchedForm ? searchedForm.type === "1" : true;

  let totalAdvance = 0;
  let totalAdjustment = 0;
  let totalClosing = 0;
  for (const row of rows) {
    totalAdvance += row.advance;
    totalAdjustment += row.adjustment;
    totalClosing += row.closing;
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    if (searchedForm.start_date) {
      headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    } else {
      headerLines.push(`Up to ${formatDate(searchedForm.end_date)}`);
    }
    headerLines.push(isSupplier ? "Type: Supplier" : "Type: Customer");
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["advance-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Advance Report" }]} />

        <ReportSearchCard title="Advance Report" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Date From">
            <DatePicker key={`start${formKey}-${fromKey}`} id="rpt_start_date" defaultDate={form.start_date || undefined} onChange={changeStartDate} placeholder="From the beginning" />
            {form.start_date && (
              <button type="button" onClick={clearStartDate} className="mt-1 text-[11px] text-brand-600 hover:underline dark:text-brand-400">
                Clear (up to Date To)
              </button>
            )}
          </ReportField>
          <ReportField label="Date To" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="Date to" />
          </ReportField>
          <ReportField label="Type" required>
            <ReactSelect options={TYPES} value={form.type || null} placeholder="Select Type" onChange={(value) => changeType(value ? String(value) : "")} />
          </ReportField>
          {form.type === "1" && (
            <ReportField label="Supplier Name">
              <SupplierPicker text={partyText} onText={changePartyText} onPick={pickParty} />
            </ReportField>
          )}
          {form.type === "2" && (
            <ReportField label="Customer Name">
              <CustomerPicker text={partyText} onText={changePartyText} onPick={pickParty} />
            </ReportField>
          )}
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
            Pick the dates and the type (Supplier or Customer), then press <b>Search</b> to see the advance, adjustment and closing advance.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Advance Report"
            lines={headerLines}
            company={report.company}
            fileName="advance-report"
            rowCount={rows.length}
            summary={[
              { label: isSupplier ? "Suppliers" : "Customers", value: String(rows.length), tone: "brand" },
              { label: "Advance", value: reportMoney(totalAdvance), tone: "success" },
              { label: "Adjustment", value: reportMoney(totalAdjustment), tone: "error" },
              { label: "Closing Advance", value: reportMoney(totalClosing) },
            ]}
          >
            <table className="rpt-table mx-auto w-full max-w-5xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} center w-16 text-center`}>SL No</th>
                  <th className={`${rptTh} text-left`}>{isSupplier ? "Supplier Name" : "Customer Name"}</th>
                  <th className={`${rptTh} num w-40 text-right`}>Advance</th>
                  <th className={`${rptTh} num w-40 text-right`}>Adjustment</th>
                  <th className={`${rptTh} num w-44 text-right`}>Closing Advance Amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.party_id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                    <td className={`${rptTd} center text-center`}>{index + 1}</td>
                    <td className={rptTd}>{row.party_name}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(row.advance)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(row.adjustment)}</td>
                    <td className={`${rptTd} num text-right font-medium`}>{reportMoney(row.closing)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={2} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalAdvance)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalAdjustment)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalClosing)}</td>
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
