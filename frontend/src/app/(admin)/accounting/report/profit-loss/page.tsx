"use client";
// Profit Loss Report (parts_bazar sellItems/profitLossReport)
// Every line of the approved sales in the dates, newest order first.
// Qty is the sold qty less the returned qty; profit = total sales - total purchase.
// A line under 5% profit is red, 5% to 10% is yellow (like parts_bazar).
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, reportMoney, reportQty, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField, reportInputClass } from "@/components/report/ReportSearchCard";
import ReportView, { groupSpans, rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { CustomerPicker, ProductPicker } from "@/components/report/ReportPickers";
import { accountingReportService, ProfitLossReport } from "@/services/accountingReportService";

type SubCategoryOption = Option & { category_id: string };

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
  customer_id: string;
  category_id: string;
  sub_category_id: string;
  product_id: string;
  barcode: string;
};

function emptyForm(): SearchForm {
  return {
    start_date: firstDayOfMonth(),
    end_date: today(),
    company_id: "",
    customer_id: "",
    category_id: "",
    sub_category_id: "",
    product_id: "",
    barcode: "",
  };
}

// parts_bazar colours: under 5% red, 5% to 10% yellow
function rowColor(percent: number): string {
  if (percent < 5) {
    return "bg-error-100 dark:bg-error-500/20";
  }
  if (percent <= 10) {
    return "bg-warning-100 dark:bg-warning-500/20";
  }
  return "";
}

function percentText(percent: number): string {
  return percent.toFixed(2) + " %";
}

export default function ProfitLossReportPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [customerText, setCustomerText] = useState("");
  const [productText, setProductText] = useState("");
  const [companies, setCompanies] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategoryOption[]>([]);
  const [report, setReport] = useState<ProfitLossReport | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Profit Loss Report | Multibrand POS";
    loadCompanies();
    loadOptions("/configure/categories").then(setCategories).catch(() => {});
    loadSubCategories();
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

  async function loadSubCategories() {
    try {
      const res = await api.get("/configure/sub-categories", { params: { status: 1 } });
      const list: SubCategoryOption[] = [];
      for (const subCategory of res.data.data.data) {
        list.push({ value: String(subCategory.id), label: subCategory.name, category_id: String(subCategory.category_id) });
      }
      setSubCategories(list);
    } catch {
      // the list is only a filter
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
      const result = await accountingReportService.profitLossReport(filledFields(form));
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
    setCustomerText("");
    setProductText("");
    setError("");
    setFormKey(formKey + 1);
  }

  // sub categories of the picked category, like parts_bazar
  let categorySubCategories = subCategories;
  if (form.category_id) {
    categorySubCategories = subCategories.filter((subCategory) => subCategory.category_id === form.category_id);
  }

  const rows = report ? report.rows : [];

  // the first line of an order gets the merged SL, order no, date and customer
  const orderSpans = groupSpans(rows, (row) => row.sale_id);

  let totalQty = 0;
  let totalSell = 0;
  let totalPurchase = 0;
  let totalProfit = 0;
  let orderCount = 0;
  const orderNumbers: Record<number, number> = {};
  for (let i = 0; i < rows.length; i++) {
    totalQty += rows[i].qty;
    totalSell += rows[i].total_sell;
    totalPurchase += rows[i].total_purchase;
    totalProfit += rows[i].profit;
    if (orderSpans[i] !== undefined) {
      orderCount++;
      orderNumbers[i] = orderCount;
    }
  }
  let totalPercent = 0;
  if (totalSell > 0) {
    totalPercent = (totalProfit / totalSell) * 100;
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["profit-loss-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Profit Loss Report" }]} />

        <ReportSearchCard title="Profit Loss Report" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Date From" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Date from" />
          </ReportField>
          <ReportField label="Date To" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="Date to" />
          </ReportField>
          <ReportField label="Company Name">
            <ReactSelect
              options={companies}
              value={form.company_id || null}
              placeholder="All companies"
              isDisabled={companies.length === 1}
              onChange={(value) => setField("company_id", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Customer">
            <CustomerPicker
              text={customerText}
              onText={(text) => {
                setCustomerText(text);
                setField("customer_id", ""); // typing again clears the picked customer
              }}
              onPick={(id, text) => {
                setCustomerText(text);
                setField("customer_id", id);
              }}
            />
          </ReportField>
          <ReportField label="Category">
            <ReactSelect
              options={categories}
              value={form.category_id || null}
              placeholder="All"
              onChange={(value) => {
                // a new category clears the sub category
                setForm((old) => ({ ...old, category_id: value ? String(value) : "", sub_category_id: "" }));
              }}
            />
          </ReportField>
          <ReportField label="Sub-Category">
            <ReactSelect
              options={categorySubCategories}
              value={form.sub_category_id || null}
              placeholder="All"
              onChange={(value) => setField("sub_category_id", value ? String(value) : "")}
            />
          </ReportField>
          <ReportField label="Product (name / part number)" className="sm:col-span-2">
            <ProductPicker
              text={productText}
              onText={(text) => {
                setProductText(text);
                setField("product_id", "");
              }}
              onPick={(id, text) => {
                setProductText(text);
                setField("product_id", id);
              }}
            />
          </ReportField>
          <ReportField label="Barcode">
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
            Pick the dates and filters, then press <b>Search</b> to see the profit of every sold line.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Profit Loss Report"
            lines={headerLines}
            company={report.company}
            fileName="profit-loss-report"
            rowCount={rows.length}
            summary={[
              { label: "Orders", value: String(orderCount), tone: "brand" },
              { label: "Total Sales", value: reportMoney(totalSell) },
              { label: "Total Purchase", value: reportMoney(totalPurchase) },
              { label: "Profit", value: reportMoney(totalProfit), tone: totalProfit < 0 ? "error" : "success" },
              { label: "Profit / Loss %", value: percentText(totalPercent) },
            ]}
          >
            <p className="mb-2 flex flex-wrap items-center gap-3 text-[11px] text-gray-500 print:hidden">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-sm bg-error-100 dark:bg-error-500/20"></span> Profit under 5%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-sm bg-warning-100 dark:bg-warning-500/20"></span> Profit 5% to 10%
              </span>
            </p>
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} center w-10 text-center`}>SL</th>
                  <th className={`${rptTh} text-left`}>Order No</th>
                  <th className={`${rptTh} center text-center`}>Order Date</th>
                  <th className={`${rptTh} text-left`}>Customer</th>
                  <th className={`${rptTh} text-left`}>Product Name</th>
                  <th className={`${rptTh} text-left`}>Part Number</th>
                  <th className={`${rptTh} text-left`}>Barcode</th>
                  <th className={`${rptTh} num text-right`}>Sales Qty</th>
                  <th className={`${rptTh} num text-right`}>Sales Unit Price</th>
                  <th className={`${rptTh} num text-right`}>Total Sales</th>
                  <th className={`${rptTh} num text-right`}>Purchase Unit Price</th>
                  <th className={`${rptTh} num text-right`}>Total Purchase</th>
                  <th className={`${rptTh} num text-right`}>Profit</th>
                  <th className={`${rptTh} num text-right`}>Profit / Loss %</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={14} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.id}>
                    {orderSpans[index] !== undefined && (
                      <>
                        <td rowSpan={orderSpans[index]} className={`${rptTd} center align-top text-center`}>{orderNumbers[index]}</td>
                        <td rowSpan={orderSpans[index]} className={`${rptTd} align-top whitespace-nowrap`}>{row.so_no}</td>
                        <td rowSpan={orderSpans[index]} className={`${rptTd} center align-top whitespace-nowrap text-center`}>{formatDate(row.order_date)}</td>
                        <td rowSpan={orderSpans[index]} className={`${rptTd} align-top`}>{row.customer_name}</td>
                      </>
                    )}
                    <td className={`${rptTd} ${rowColor(row.percent)}`}>{row.product_name}</td>
                    <td className={`${rptTd} ${rowColor(row.percent)}`}>{row.part_number}</td>
                    <td className={`${rptTd} ${rowColor(row.percent)}`}>{row.barcode}</td>
                    <td className={`${rptTd} num text-right ${rowColor(row.percent)}`}>{reportQty(row.qty)}</td>
                    <td className={`${rptTd} num text-right ${rowColor(row.percent)}`}>{reportMoney(row.sell_price)}</td>
                    <td className={`${rptTd} num text-right ${rowColor(row.percent)}`}>{reportMoney(row.total_sell)}</td>
                    <td className={`${rptTd} num text-right ${rowColor(row.percent)}`}>{reportMoney(row.purchase_price)}</td>
                    <td className={`${rptTd} num text-right ${rowColor(row.percent)}`}>{reportMoney(row.total_purchase)}</td>
                    <td className={`${rptTd} num text-right font-medium ${rowColor(row.percent)}`}>{reportMoney(row.profit)}</td>
                    <td className={`${rptTd} num text-right ${rowColor(row.percent)}`}>{percentText(row.percent)}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={7} className={`${rptTd} num text-right`}>Grand Total</td>
                    <td className={`${rptTd} num text-right`}>{reportQty(totalQty)}</td>
                    <td className={rptTd}></td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalSell)}</td>
                    <td className={rptTd}></td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalPurchase)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(totalProfit)}</td>
                    <td className={`${rptTd} num text-right`}>{percentText(totalPercent)}</td>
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
