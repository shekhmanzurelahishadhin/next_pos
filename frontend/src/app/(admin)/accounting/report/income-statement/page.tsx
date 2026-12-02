"use client";
// Income Statement (parts_bazar journalEntry/incomeStatement, "Statement of Profit or Loss")
// INCOME and EXPENSE with their child heads (right column) and grand children (middle column),
// then Gross Income, Total Expenses and the Profit or Loss. A head opens its Group or Book Ledger.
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
import { accountingReportService, IncomeStatement } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "" };
}

const INCOME_HEAD = 3; // ChartOfAc::INCOME, the other section is EXPENSE

// 2 decimals like parts_bazar number_format($amount, 2)
function amount(value: number) {
  return value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// a head with children opens its Group Ledger, others the Book Ledger
function ledgerLink(id: number, hasChild: boolean, searched: SearchForm) {
  const params = new URLSearchParams();
  params.set("ca_id", String(id));
  params.set("start_date", searched.start_date);
  params.set("end_date", searched.end_date);
  if (searched.company_id) {
    params.set("company_id", searched.company_id);
  }
  if (hasChild) {
    return "/accounting/report/group-ledger?" + params.toString();
  }
  return "/accounting/report/book-ledger?" + params.toString();
}

function HeadLink({ id, title, code, hasChild, searched }: { id: number; title: string; code: string; hasChild: boolean; searched: SearchForm }) {
  return (
    <a
      href={ledgerLink(id, hasChild, searched)}
      target="_blank"
      rel="noopener noreferrer"
      title={hasChild ? "Group Ledger" : "Book Ledger"}
      className="hover:text-brand-600 hover:underline dark:hover:text-brand-400"
    >
      {title} ({code})
    </a>
  );
}

export default function IncomeStatementPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<IncomeStatement | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Income Statement | Multibrand POS";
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
      const result = await accountingReportService.incomeStatement(filledFields(form));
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

  const sections = report ? report.sections : [];

  // profit = income - expenses
  let income = 0;
  let expenses = 0;
  let headCount = 0;
  for (const section of sections) {
    for (const child of section.children) {
      headCount += 1 + (child.children ? child.children.length : 0);
    }
    if (section.id === INCOME_HEAD) {
      income = section.total;
    } else {
      expenses = section.total;
    }
  }
  const profit = Math.round((income - expenses) * 100) / 100;
  let resultName = "Profit";
  if (profit < 0) {
    resultName = "Loss";
  }

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["income-statement-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Income Statement" }]} />

        <ReportSearchCard title="Income Statement" onSearch={search} onReset={reset} loading={loading} error={error}>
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
            Pick the dates, then press <b>Search</b> to see the income statement.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Statement of Profit or Loss"
            lines={headerLines}
            company={report.company}
            fileName="income-statement"
            rowCount={headCount}
            summary={[
              { label: "Gross Income", value: amount(income), tone: "success" },
              { label: "Total Expenses", value: amount(expenses), tone: "error" },
              { label: "Total (" + resultName + ")", value: amount(Math.abs(profit)), tone: profit < 0 ? "error" : "brand" },
            ]}
          >
            <p className="mb-2 text-[11px] text-gray-500 print:hidden">Click a head to open its Group Ledger or Book Ledger.</p>
            <table className="rpt-table mx-auto w-full max-w-3xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} text-left`}>Particulars</th>
                  <th className={`${rptTh} num w-36 text-right`}></th>
                  <th className={`${rptTh} num w-36 text-right`}>Amount in Taka</th>
                </tr>
              </thead>
              <tbody>
                {sections.map((section) => (
                  <SectionRows key={section.id} section={section} searched={searchedForm} />
                ))}
              </tbody>
              <tfoot>
                <tr className={rptTotal}>
                  <td className={`${rptTd} pl-3`}>Total ({resultName})</td>
                  <td className={rptTd}></td>
                  <td className={`${rptTd} num text-right ${profit < 0 ? "text-error-600 dark:text-error-400" : ""}`}>{amount(Math.abs(profit))}</td>
                </tr>
              </tfoot>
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

// one section: the main head, its children with their grand children, and the section total
function SectionRows({ section, searched }: { section: IncomeStatement["sections"][number]; searched: SearchForm }) {
  return (
    <>
      <tr className="bg-gray-50 dark:bg-white/[0.03]">
        <td className={`${rptTd} font-semibold text-gray-800 dark:text-white/90`}>
          <HeadLink id={section.id} title={section.title} code={section.code} hasChild={true} searched={searched} />
        </td>
        <td className={rptTd}></td>
        <td className={rptTd}></td>
      </tr>
      {section.children.map((child) => (
        <ChildRows key={child.id} child={child} searched={searched} />
      ))}
      <tr className="font-bold">
        <td className={`${rptTd} pl-3`}>{section.total_title}</td>
        <td className={rptTd}></td>
        <td className={`${rptTd} num text-right`}>{amount(section.total)}</td>
      </tr>
    </>
  );
}

function ChildRows({ child, searched }: { child: IncomeStatement["sections"][number]["children"][number]; searched: SearchForm }) {
  const grandChildren = child.children || [];
  return (
    <>
      <tr className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
        <td className={`${rptTd} pl-8`}>
          <HeadLink id={child.id} title={child.title} code={child.code} hasChild={child.has_child} searched={searched} />
        </td>
        <td className={rptTd}></td>
        <td className={`${rptTd} num text-right`}>{amount(child.amount)}</td>
      </tr>
      {grandChildren.map((grandChild) => (
        <tr key={grandChild.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
          <td className={`${rptTd} pl-14 text-gray-600 dark:text-gray-400`}>
            <HeadLink id={grandChild.id} title={grandChild.title} code={grandChild.code} hasChild={grandChild.has_child} searched={searched} />
          </td>
          <td className={`${rptTd} num text-right`}>{amount(grandChild.amount)}</td>
          <td className={rptTd}></td>
        </tr>
      ))}
    </>
  );
}
