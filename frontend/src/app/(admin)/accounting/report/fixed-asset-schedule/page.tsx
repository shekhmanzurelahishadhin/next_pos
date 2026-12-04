"use client";
// Fixed Asset Schedule (parts_bazar journalEntry/fixedAssetSchedule)
// Every fixed asset head with one line per opening and voucher line up to the To Date:
// cost (opening, addition, closing), daily depreciation at the rate of the head and the written down value.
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
import { accountingReportService, FixedAssetSchedule } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "" };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// parts_bazar shows the month with the date: "Jan, 2024"
function monthOf(date: string) {
  const parts = date.split("-");
  return MONTHS[Number(parts[1]) - 1] + ", " + parts[0];
}

export default function FixedAssetSchedulePage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<FixedAssetSchedule | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Fixed Asset Schedule | Multibrand POS";
    loadCompanies();
    searchFromLink();
  }, []);

  // the Balance Sheet opens this page with ?start_date=..&end_date=.. (parts_bazar fixedAssetSchedulePopupView)
  function searchFromLink() {
    const params = new URLSearchParams(window.location.search);
    const startDate = params.get("start_date");
    const endDate = params.get("end_date");
    if (!startDate || !endDate) {
      return;
    }
    const linkForm: SearchForm = { start_date: startDate, end_date: endDate, company_id: params.get("company_id") || "" };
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
    loadReport(form);
  }

  async function loadReport(searchForm: SearchForm) {
    setLoading(true);
    try {
      const result = await accountingReportService.fixedAssetSchedule(filledFields(searchForm));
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

  const assets = report ? report.assets : [];

  // grand totals
  let openingCost = 0;
  let addition = 0;
  let closingCost = 0;
  let depreciationOpening = 0;
  let depreciationCurrent = 0;
  let depreciationClosing = 0;
  let lineCount = 0;
  for (const asset of assets) {
    for (const row of asset.rows) {
      openingCost += row.opening_cost;
      addition += row.addition;
      closingCost += row.closing_cost;
      depreciationOpening += row.depreciation_opening;
      depreciationCurrent += row.depreciation_current;
      depreciationClosing += row.depreciation_closing;
      lineCount++;
    }
  }
  const writtenDownValue = closingCost - depreciationClosing;

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(
      `From ${formatDate(searchedForm.start_date)} (${monthOf(searchedForm.start_date)}) To ${formatDate(searchedForm.end_date)} (${monthOf(searchedForm.end_date)})`
    );
    headerLines.push(...labelLines(report.labels));
  }

  const subTh = `${rptTh} num text-right italic bg-amber-50/70 dark:bg-amber-500/[0.06]`;

  return (
    <AccessRoute requiredPermissions={["fixed-asset-schedule-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Fixed Asset Schedule" }]} />

        <ReportSearchCard title="Fixed Asset Schedule" onSearch={search} onReset={reset} loading={loading} error={error}>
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
            Pick the dates, then press <b>Search</b> to see the fixed asset schedule.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Fixed Asset Schedule"
            lines={headerLines}
            company={report.company}
            fileName="fixed-asset-schedule"
            rowCount={lineCount}
            summary={[
              { label: "Total Cost Closing", value: reportMoney(closingCost), tone: "brand" },
              { label: "Current Depreciation", value: reportMoney(depreciationCurrent) },
              { label: "Total Depreciation", value: reportMoney(depreciationClosing), tone: "error" },
              { label: "Written Down Value", value: reportMoney(writtenDownValue), tone: "success" },
            ]}
          >
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th rowSpan={2} className={`${rptTh} text-left`}>SL</th>
                  <th rowSpan={2} className={`${rptTh} text-left`}>Account Title</th>
                  <th rowSpan={2} className={`${rptTh} text-left`}>Date</th>
                  <th colSpan={4} className={`${rptTh} center text-center`}>Cost</th>
                  <th rowSpan={2} className={`${rptTh} center text-center`}>Depreciation Rate</th>
                  <th colSpan={4} className={`${rptTh} center text-center`}>Depreciation</th>
                  <th rowSpan={2} className={`${rptTh} num text-right`}>Written Down Value As On</th>
                </tr>
                <tr>
                  <th className={subTh}>Opening</th>
                  <th className={subTh}>Addition During The Year</th>
                  <th className={subTh}>Closing</th>
                  <th className={subTh}>Total Cost Closing</th>
                  <th className={subTh}>Opening</th>
                  <th className={subTh}>Current</th>
                  <th className={subTh}>Closing</th>
                  <th className={subTh}>Total Depreciation</th>
                </tr>
              </thead>
              <tbody>
                {assets.length === 0 && (
                  <tr>
                    <td colSpan={13} className={`${rptTd} center py-6 text-center text-gray-400`}>No result found!</td>
                  </tr>
                )}
                {assets.map((asset, assetIndex) =>
                  asset.rows.map((row, rowIndex) => {
                    const span = asset.rows.length;
                    const first = rowIndex === 0; // the head columns are merged over its lines
                    return (
                      <tr key={row.key} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                        {first && (
                          <>
                            <td rowSpan={span} className={`${rptTd} center text-center align-top text-gray-500`}>{assetIndex + 1}</td>
                            <td rowSpan={span} className={`${rptTd} min-w-[180px] align-top font-medium text-gray-800 dark:text-white/90`}>
                              {asset.title} ({asset.code})
                            </td>
                          </>
                        )}
                        <td className={`${rptTd} whitespace-nowrap`}>{formatDate(row.entry_date)}</td>
                        <td className={`${rptTd} num text-right`}>{reportMoney(row.opening_cost)}</td>
                        <td className={`${rptTd} num text-right`}>{reportMoney(row.addition)}</td>
                        <td className={`${rptTd} num text-right`}>{reportMoney(row.closing_cost)}</td>
                        {first && (
                          <>
                            <td rowSpan={span} className={`${rptTd} num text-right align-top font-medium`}>{reportMoney(asset.total_cost)}</td>
                            <td rowSpan={span} className={`${rptTd} center text-center align-top`}>{asset.rate}%</td>
                          </>
                        )}
                        <td className={`${rptTd} num text-right`}>{reportMoney(row.depreciation_opening)}</td>
                        <td className={`${rptTd} num text-right`}>{reportMoney(row.depreciation_current)}</td>
                        <td className={`${rptTd} num text-right`}>{reportMoney(row.depreciation_closing)}</td>
                        {first && (
                          <td rowSpan={span} className={`${rptTd} num text-right align-top font-medium`}>{reportMoney(asset.total_depreciation)}</td>
                        )}
                        <td className={`${rptTd} num text-right font-medium`}>{reportMoney(row.written_down_value)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              {assets.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={3} className={`${rptTd} num text-right`}>Grand Total:</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(openingCost)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(addition)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(closingCost)}</td>
                    <td colSpan={2} className={rptTd}></td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(depreciationOpening)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(depreciationCurrent)}</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(depreciationClosing)}</td>
                    <td className={rptTd}></td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(writtenDownValue)}</td>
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
