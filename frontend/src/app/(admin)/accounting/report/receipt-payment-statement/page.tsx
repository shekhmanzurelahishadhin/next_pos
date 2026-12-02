"use client";
// Receipt And Payment Statement (parts_bazar journalEntry/receiptAndPaymentStatementReport)
// Receipt on the left and Payment on the right, one amount column per cash and bank head.
// Receipt starts with the Balance B/D; Payment ends with the Balance C/D, so both totals are equal.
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
import { accountingReportService, ReceiptPaymentLine, ReceiptPaymentStatement } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  company_id: string;
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), company_id: "" };
}

type Head = { id: number; title: string };

// the first cell of the Payment side has a thick left border
const sideStart = "border-l-2 border-l-gray-400 dark:border-l-gray-500";

// V.No, Date, Particular and one amount per head of one line; empty cells when the side has no line
function LineCells({ line, heads, payment }: { line: ReceiptPaymentLine | undefined; heads: Head[]; payment: boolean }) {
  let firstClass = rptTd;
  if (payment) {
    firstClass = `${rptTd} ${sideStart}`;
  }
  if (!line) {
    return (
      <>
        <td className={firstClass}></td>
        <td className={rptTd}></td>
        <td className={rptTd}></td>
        {heads.map((head) => (
          <td key={head.id} className={rptTd}></td>
        ))}
      </>
    );
  }
  return (
    <>
      <td className={`${firstClass} whitespace-nowrap align-top font-medium text-gray-800 dark:text-white/90`}>{line.voucher_no}</td>
      <td className={`${rptTd} whitespace-nowrap align-top`}>{formatDate(line.entry_date)}</td>
      <td className={`${rptTd} min-w-[180px] align-top`}>
        <div>{line.particular}</div>
        {line.narration && <div className="text-[10px] text-gray-500 dark:text-gray-400">({line.narration})</div>}
      </td>
      {heads.map((head) => {
        let amount = 0;
        if (line.ca_id === head.id) {
          amount = line.amount;
        }
        return (
          <td key={head.id} className={`${rptTd} num text-right align-top`}>{reportMoney(amount)}</td>
        );
      })}
    </>
  );
}

export default function ReceiptPaymentStatementPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [companies, setCompanies] = useState<Option[]>([]);
  const [report, setReport] = useState<ReceiptPaymentStatement | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Receipt And Payment Statement | Multibrand POS";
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
      const result = await accountingReportService.receiptPaymentStatement(filledFields(form));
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

  const heads: Head[] = report ? report.heads : [];
  const receipts = report ? report.receipts : [];
  const payments = report ? report.payments : [];
  const sideColumns = heads.length + 3; // V.No, Date, Particular and the heads

  // receipt total = Balance B/D + receipts; Balance C/D = receipt total - payments
  const receiptTotal: Record<number, number> = {};
  const paymentTotal: Record<number, number> = {};
  for (const head of heads) {
    let opening = 0;
    if (report && report.openings[head.id] !== undefined) {
      opening = report.openings[head.id];
    }
    receiptTotal[head.id] = opening;
    paymentTotal[head.id] = 0;
  }
  for (const line of receipts) {
    receiptTotal[line.ca_id] += line.amount;
  }
  for (const line of payments) {
    paymentTotal[line.ca_id] += line.amount;
  }

  let allOpening = 0;
  let allReceipt = 0;
  let allPayment = 0;
  for (const head of heads) {
    if (report && report.openings[head.id] !== undefined) {
      allOpening += report.openings[head.id];
    }
    allPayment += paymentTotal[head.id];
  }
  for (const line of receipts) {
    allReceipt += line.amount;
  }
  const allClosing = allOpening + allReceipt - allPayment;

  let rowCount = receipts.length;
  if (payments.length > rowCount) {
    rowCount = payments.length;
  }
  const rowIndexes: number[] = [];
  for (let i = 0; i < rowCount; i++) {
    rowIndexes.push(i);
  }

  // lines under the report title
  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} to ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["receipt-payment-statement-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Receipt And Payment Statement" }]} />

        <ReportSearchCard title="Receipt And Payment Statement" onSearch={search} onReset={reset} loading={loading} error={error}>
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
            Pick the dates, then press <b>Search</b> to see the receipt and payment statement.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Receipt And Payment Statement"
            lines={headerLines}
            company={report.company}
            fileName="receipt-payment-statement"
            rowCount={receipts.length + payments.length}
            summary={[
              { label: "Balance B/D", value: reportMoney(allOpening) },
              { label: "Total Receipt", value: reportMoney(allReceipt), tone: "success" },
              { label: "Total Payment", value: reportMoney(allPayment), tone: "error" },
              { label: "Balance C/D", value: reportMoney(allClosing), tone: "brand" },
            ]}
          >
            <table className="rpt-table w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th colSpan={sideColumns} className={`${rptTh} center text-center`}>Receipt</th>
                  <th colSpan={sideColumns} className={`${rptTh} center text-center ${sideStart}`}>Payment</th>
                </tr>
                <tr>
                  <th className={`${rptTh} text-left`}>V.No</th>
                  <th className={`${rptTh} text-left`}>Date</th>
                  <th className={`${rptTh} text-left`}>Particular</th>
                  {heads.map((head) => (
                    <th key={head.id} className={`${rptTh} num text-right`}>{head.title}</th>
                  ))}
                  <th className={`${rptTh} text-left ${sideStart}`}>V.No</th>
                  <th className={`${rptTh} text-left`}>Date</th>
                  <th className={`${rptTh} text-left`}>Particular</th>
                  {heads.map((head) => (
                    <th key={head.id} className={`${rptTh} num text-right`}>{head.title}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-gray-50 font-semibold dark:bg-white/[0.03]">
                  <td className={rptTd}></td>
                  <td className={`${rptTd} whitespace-nowrap`}>{formatDate(searchedForm.start_date)}</td>
                  <td className={rptTd}>Balance B/D</td>
                  {heads.map((head) => (
                    <td key={head.id} className={`${rptTd} num text-right`}>{reportMoney(report.openings[head.id] || 0)}</td>
                  ))}
                  <td colSpan={sideColumns} className={`${rptTd} ${sideStart}`}></td>
                </tr>
                {rowIndexes.map((index) => (
                  <tr key={index} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                    <LineCells line={receipts[index]} heads={heads} payment={false} />
                    <LineCells line={payments[index]} heads={heads} payment={true} />
                  </tr>
                ))}
                <tr className="bg-gray-50 font-semibold dark:bg-white/[0.03]">
                  <td colSpan={sideColumns} className={rptTd}></td>
                  <td className={`${rptTd} ${sideStart}`}></td>
                  <td className={`${rptTd} whitespace-nowrap`}>{formatDate(searchedForm.end_date)}</td>
                  <td className={rptTd}>Balance C/D</td>
                  {heads.map((head) => (
                    <td key={head.id} className={`${rptTd} num text-right`}>{reportMoney(receiptTotal[head.id] - paymentTotal[head.id])}</td>
                  ))}
                </tr>
              </tbody>
              <tfoot>
                <tr className={rptTotal}>
                  <td colSpan={3} className={`${rptTd} num text-right`}>Total</td>
                  {heads.map((head) => (
                    <td key={head.id} className={`${rptTd} num text-right`}>{reportMoney(receiptTotal[head.id])}</td>
                  ))}
                  <td colSpan={3} className={`${rptTd} num text-right ${sideStart}`}>Total</td>
                  {heads.map((head) => (
                    <td key={head.id} className={`${rptTd} num text-right`}>{reportMoney(receiptTotal[head.id])}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
