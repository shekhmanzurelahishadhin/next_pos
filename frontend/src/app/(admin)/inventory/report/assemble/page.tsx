"use client";
// Assemble / Disassemble Report
// Every part line of the entries between the dates, under its main product.
// Assemble: the parts went out, the main product came in.
// Disassemble: the main product went out, the parts came in.
// The entry no, type, date, main product and status are merged over the lines of one entry.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, reportQty, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField, reportInputClass } from "@/components/report/ReportSearchCard";
import ReportView, { groupSpans, rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { ProductPicker } from "@/components/report/ReportPickers";
import { AssemblyReport, reportService } from "@/services/reportService";

const TYPE_OPTIONS: Option[] = [
  { value: "1", label: "Assemble" },
  { value: "2", label: "Disassemble" },
];

const STATUS_OPTIONS: Option[] = [
  { value: "0", label: "Pending" },
  { value: "1", label: "Approved" },
  { value: "2", label: "Reversed" },
];

const ASSEMBLE = 1;

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
  type: string;
  status: string;
  store_id: string;
  product_id: string;
  barcode: string;
};

function emptyForm(): SearchForm {
  return {
    start_date: firstDayOfMonth(),
    end_date: today(),
    company_id: "",
    type: "",
    status: "",
    store_id: "",
    product_id: "",
    barcode: "",
  };
}

// colour of the status text
function statusClass(status: number) {
  if (status === 1) {
    return "text-success-600 dark:text-success-400";
  }
  if (status === 2) {
    return "text-error-600 dark:text-error-400";
  }
  return "text-warning-600 dark:text-warning-400";
}

export default function AssembleReportPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [productText, setProductText] = useState("");
  const [companies, setCompanies] = useState<Option[]>([]);
  const [stores, setStores] = useState<Option[]>([]);
  const [report, setReport] = useState<AssemblyReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Assemble / Disassemble Report | Multibrand POS";
    loadCompanies();
    loadOptions("/configure/stores").then(setStores).catch(() => {});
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
      const result = await reportService.assembly(filledFields(form));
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
    setProductText("");
    setError("");
    setFormKey(formKey + 1);
  }

  const rows = report ? report.rows : [];

  // the first line of an entry gets the merged cells
  const entrySpans = groupSpans(rows, (row) => row.entry_id);

  // totals of the report; the main product counts once per entry
  let entryCount = 0;
  let assembledQty = 0;
  let disassembledQty = 0;
  let totalMainQty = 0;
  let totalMainAmount = 0;
  let totalPartQty = 0;
  let totalPartAmount = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    totalPartQty += row.part_qty;
    totalPartAmount += row.part_total_price;
    if (entrySpans[i]) {
      entryCount++;
      totalMainQty += row.main_qty;
      totalMainAmount += row.main_total_price;
      if (row.type === ASSEMBLE) {
        assembledQty += row.main_qty;
      } else {
        disassembledQty += row.main_qty;
      }
    }
  }

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
    headerLines.push("Assemble: parts used, main product made. Disassemble: main product taken apart, parts got.");
  }

  return (
    <AccessRoute requiredPermissions={["assemble-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Inventory" }, { title: "Report" }, { title: "Assemble / Disassemble Report" }]} />

        <ReportSearchCard title="Assemble / Disassemble Report" onSearch={search} onReset={reset} loading={loading} error={error}>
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
          <ReportField label="Type">
            <ReactSelect
              options={TYPE_OPTIONS}
              value={form.type || null}
              placeholder="All"
              onChange={(value) => setField("type", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Status">
            <ReactSelect
              options={STATUS_OPTIONS}
              value={form.status || null}
              placeholder="All"
              onChange={(value) => setField("status", value !== null && value !== undefined ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Store">
            <ReactSelect
              options={stores}
              value={form.store_id || null}
              placeholder="All stores"
              onChange={(value) => setField("store_id", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Product (main or part)" className="sm:col-span-2">
            <ProductPicker
              text={productText}
              onText={(text) => {
                setProductText(text);
                setField("product_id", ""); // typing again clears the picked product
              }}
              onPick={(id, text) => {
                setProductText(text);
                setField("product_id", id);
              }}
            />
          </ReportField>
          <ReportField label="Barcode (main or part)">
            <input
              type="text"
              value={form.barcode}
              onChange={(e) => setField("barcode", e.target.value.trim())}
              placeholder="Exact barcode"
              className={reportInputClass}
            />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and filters, then press <b>Search</b> to see the report.
          </div>
        )}

        {report && (
          <ReportView
            title="Assemble / Disassemble Report"
            lines={headerLines}
            company={report.company}
            fileName="assemble-disassemble-report"
            rowCount={rows.length}
            summary={[
              { label: "Entries", value: String(entryCount) },
              { label: "Assembled Qty", value: reportQty(assembledQty), tone: "success" },
              { label: "Disassembled Qty", value: reportQty(disassembledQty), tone: "error" },
              { label: "Main Product Amount", value: reportMoney(totalMainAmount), tone: "brand" },
            ]}
          >
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} text-left`}>SL</th>
                  <th className={`${rptTh} text-left`}>Entry No</th>
                  <th className={`${rptTh} text-left`}>Date</th>
                  <th className={`${rptTh} text-left`}>Type</th>
                  <th className={`${rptTh} text-left`}>Main Product</th>
                  <th className={`${rptTh} text-left`}>Main Barcode</th>
                  <th className={`${rptTh} text-left`}>Store</th>
                  <th className={`${rptTh} num text-right`}>Main Qty</th>
                  <th className={`${rptTh} num text-right`}>Main Amount</th>
                  <th className={`${rptTh} text-left`}>Part Number</th>
                  <th className={`${rptTh} text-left`}>Part Name</th>
                  <th className={`${rptTh} text-left`}>Part Barcode</th>
                  <th className={`${rptTh} num text-right`}>Part Qty</th>
                  <th className={`${rptTh} num text-right`}>Unit Price</th>
                  <th className={`${rptTh} num text-right`}>Part Amount</th>
                  <th className={`${rptTh} text-left`}>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={16} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => {
                  const span = entrySpans[index]; // only set on the first line of an entry
                  return (
                    <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                      <td className={`${rptTd} center text-center text-gray-500`}>{index + 1}</td>
                      {span && (
                        <>
                          <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top font-medium text-gray-800 dark:text-white/90`}>{row.entry_no}</td>
                          <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top`}>{formatDate(row.entry_date)}</td>
                          <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top`}>{row.type_name}</td>
                          <td rowSpan={span} className={`${rptTd} min-w-[140px] align-top`}>
                            <div>{row.main_product_name}</div>
                            <div className="text-[11px] text-gray-500">{row.main_part_number}</div>
                          </td>
                          <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top`}>{row.main_barcode || "-"}</td>
                          <td rowSpan={span} className={`${rptTd} min-w-[110px] align-top`}>{row.store_name}</td>
                          <td rowSpan={span} className={`${rptTd} num text-right align-top font-semibold`}>{reportQty(row.main_qty)}</td>
                          <td rowSpan={span} className={`${rptTd} num text-right align-top font-semibold`}>{reportMoney(row.main_total_price)}</td>
                        </>
                      )}
                      <td className={`${rptTd} whitespace-nowrap`}>{row.part_part_number}</td>
                      <td className={`${rptTd} min-w-[130px]`}>{row.part_name}</td>
                      <td className={`${rptTd} whitespace-nowrap`}>{row.part_barcode || "-"}</td>
                      <td className={`${rptTd} num text-right`}>{reportQty(row.part_qty)}</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(row.part_unit_price)}</td>
                      <td className={`${rptTd} num text-right`}>{reportMoney(row.part_total_price)}</td>
                      {span && (
                        <td rowSpan={span} className={`${rptTd} whitespace-nowrap align-top font-medium ${statusClass(row.status)}`}>{row.status_name}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={7} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{reportQty(totalMainQty)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalMainAmount)}</td>
                    <td colSpan={3} className={rptTd}></td>
                    <td className={`${rptTd} num text-right`}>{reportQty(totalPartQty)}</td>
                    <td className={rptTd}></td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalPartAmount)}</td>
                    <td className={rptTd}></td>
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
