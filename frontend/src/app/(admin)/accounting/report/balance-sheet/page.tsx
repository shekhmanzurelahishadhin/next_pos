"use client";
// Balance Sheet (parts_bazar journalEntry/balanceSheet, "Statement of financial position")
// Balances on the To Date: Assets (Property, Plant and Equipment + Current Assets) against
// Equity & Liabilities (Profit & Loss A/C, equity, non-current and current liabilities).
// A head opens its Group or Book Ledger; Property, Plant and Equipment opens the Fixed Asset Schedule.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, filledFields, firstDayOfMonth, labelLines, loadOptions, Option, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh } from "@/components/report/ReportView";
import { accountingReportService, BalanceSheet, BalanceSheetHead } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "" };
}

// 2 decimals like parts_bazar number_format($amount, 2)
function amount(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function sumOf(heads: BalanceSheetHead[]) {
  let total = 0;
  for (const head of heads) {
    total += head.amount;
  }
  return Math.round(total * 100) / 100;
}

function searchParams(searched: SearchForm) {
  const params = new URLSearchParams();
  params.set("start_date", searched.start_date);
  params.set("end_date", searched.end_date);
  if (searched.company_id) {
    params.set("company_id", searched.company_id);
  }
  return params;
}

// a head with children opens its Group Ledger, others the Book Ledger
function ledgerLink(head: BalanceSheetHead, searched: SearchForm) {
  const params = searchParams(searched);
  params.set("ca_id", String(head.id));
  if (head.has_child) {
    return "/accounting/report/group-ledger?" + params.toString();
  }
  return "/accounting/report/book-ledger?" + params.toString();
}

const linkClass = "hover:text-brand-600 hover:underline dark:hover:text-brand-400";

// a group title row with its total on the right
function GroupRow({ title, total }: { title: string; total: number }) {
  return (
    <tr className="bg-gray-50 font-semibold dark:bg-white/[0.03]">
      <td className={`${rptTd} pl-4 text-gray-800 dark:text-white/90`}>{title}</td>
      <td className={rptTd}></td>
      <td className={`${rptTd} num text-right`}>{amount(total)}</td>
    </tr>
  );
}

function HeadRows({ heads, searched }: { heads: BalanceSheetHead[]; searched: SearchForm }) {
  return (
    <>
      {heads.map((head) => (
        <tr key={head.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
          <td className={`${rptTd} pl-8`}>
            <a href={ledgerLink(head, searched)} target="_blank" rel="noopener noreferrer" title={head.has_child ? "Group Ledger" : "Book Ledger"} className={linkClass}>
              {head.title}
            </a>
          </td>
          <td className={rptTd}></td>
          <td className={`${rptTd} num text-right ${head.amount < 0 ? "text-error-600 dark:text-error-400" : ""}`}>{amount(head.amount)}</td>
        </tr>
      ))}
    </>
  );
}

function TotalRow({ title, total }: { title: string; total: number }) {
  return (
    <tr className="font-bold text-gray-800 dark:text-white/90">
      <td className={`${rptTd} text-sm`}>{title}</td>
      <td className={rptTd}></td>
      <td className={`${rptTd} num text-right text-sm`}>
        <span className="border-b-[3px] border-double border-gray-800 dark:border-gray-300">{amount(total)}</span>
      </td>
    </tr>
  );
}

function SpaceRow() {
  return (
    <tr>
      <td colSpan={3} className="h-3"></td>
    </tr>
  );
}

export default function BalanceSheetPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<BalanceSheet | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Balance Sheet | Multibrand POS";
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
      setError("Date To can not be before Date From.");
      return;
    }
    setError("");

    setLoading(true);
    try {
      const result = await accountingReportService.balanceSheet(filledFields(form));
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

  let propertyPlant = 0;
  let currentAssets = 0;
  let capitalReserve = 0;
  let nonCurrentLiabilities = 0;
  let currentLiabilities = 0;
  if (report) {
    propertyPlant = report.property_plant_equipment;
    currentAssets = sumOf(report.current_assets);
    capitalReserve = Math.round((report.profit_loss + sumOf(report.equity)) * 100) / 100;
    nonCurrentLiabilities = sumOf(report.non_current_liabilities);
    currentLiabilities = sumOf(report.current_liabilities);
  }
  const totalAssets = Math.round((propertyPlant + currentAssets) * 100) / 100;
  const totalEquityLiabilities = Math.round((capitalReserve + nonCurrentLiabilities + currentLiabilities) * 100) / 100;
  const difference = Math.round((totalAssets - totalEquityLiabilities) * 100) / 100;

  let profitName = "(PROFIT)";
  if (report && report.profit_loss < 0) {
    profitName = "(LOSS)";
  }

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["balance-sheet-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Balance Sheet" }]} />

        <ReportSearchCard title="Balance Sheet" onSearch={search} onReset={reset} loading={loading} error={error}>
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
            Pick the dates, then press <b>Search</b> to see the balance sheet.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Statement of Financial Position"
            lines={headerLines}
            company={report.company}
            fileName="balance-sheet"
            rowCount={report.current_assets.length + report.equity.length + report.non_current_liabilities.length + report.current_liabilities.length + 2}
            summary={[
              { label: "Total Asset", value: amount(totalAssets), tone: "brand" },
              { label: "Total Equity and Liabilities", value: amount(totalEquityLiabilities), tone: "brand" },
              { label: "Difference", value: difference === 0 ? "Balanced" : amount(difference), tone: difference === 0 ? "success" : "error" },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">
              Click a head to open its Group Ledger or Book Ledger; Property, Plant and Equipment opens the Fixed Asset Schedule.
            </p>
            <table className="rpt-table mx-auto w-full max-w-3xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} text-left`}>Particulars</th>
                  <th className={`${rptTh} w-20 text-center`}>Notes</th>
                  <th className={`${rptTh} num w-40 text-right`}>Amount In Taka</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={3} className={`${rptTd} text-sm font-bold text-gray-800 dark:text-white/90`}>Assets</td>
                </tr>
                <GroupRow title="Non-Current Assets" total={propertyPlant} />
                <tr className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                  <td className={`${rptTd} pl-8`}>
                    <a
                      href={"/accounting/report/fixed-asset-schedule?" + searchParams(searchedForm).toString()}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Fixed Asset Schedule"
                      className={linkClass}
                    >
                      Property, Plant and Equipment
                    </a>
                  </td>
                  <td className={rptTd}></td>
                  <td className={`${rptTd} num text-right`}>{amount(propertyPlant)}</td>
                </tr>
                <SpaceRow />
                <GroupRow title="Current Assets" total={currentAssets} />
                <HeadRows heads={report.current_assets} searched={searchedForm} />
                <TotalRow title="Total Asset" total={totalAssets} />
                <SpaceRow />

                <tr>
                  <td colSpan={3} className={`${rptTd} text-sm font-bold text-gray-800 dark:text-white/90`}>Equity &amp; Liabilities</td>
                </tr>
                <GroupRow title="Capital and Reserve" total={capitalReserve} />
                <tr>
                  <td className={`${rptTd} pl-8`}>
                    PROFIT &amp; LOSS A/C <b>{profitName}</b>
                  </td>
                  <td className={rptTd}></td>
                  <td className={`${rptTd} num text-right ${report.profit_loss < 0 ? "text-error-600 dark:text-error-400" : ""}`}>{amount(report.profit_loss)}</td>
                </tr>
                <HeadRows heads={report.equity} searched={searchedForm} />
                <SpaceRow />
                <GroupRow title="Non-Current Liability" total={nonCurrentLiabilities} />
                <HeadRows heads={report.non_current_liabilities} searched={searchedForm} />
                <SpaceRow />
                <GroupRow title="Current Liabilities" total={currentLiabilities} />
                <HeadRows heads={report.current_liabilities} searched={searchedForm} />
                <TotalRow title="Total Equity and Liabilities" total={totalEquityLiabilities} />
              </tbody>
            </table>

            <table className="mt-16 w-full text-xs">
              <tbody>
                <tr>
                  <td className="w-1/3 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">CFO</span></td>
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
