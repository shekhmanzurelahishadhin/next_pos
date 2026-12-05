"use client";
// Cheque Book Wise Payment Statement (parts_bazar chequeBook/chequeBookWisePaymentReport)
// Every cheque leaf used in the dates, ordered by bank, book and cheque no:
// date, supplier, cheque no, amount and the total of the date on the last line of the date.
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { formatDate } from "@/lib/format";
import { apiErrorMessage, firstDayOfMonth, labelLines, Option, reportMoney, today } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import DatePicker from "@/components/form/date-picker";
import ReactMultiSelect from "@/components/form/ReactMultiselect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, ChequeBookWisePayment } from "@/services/accountingReportService";

type SearchForm = {
  start_date: string;
  end_date: string;
  bank_ids: string[];
};

function emptyForm(): SearchForm {
  return { start_date: firstDayOfMonth(), end_date: today(), bank_ids: [] };
}

export default function ChequeBookWisePaymentPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [formKey, setFormKey] = useState(0); // changing it gives fresh date pickers on reset
  const [banks, setBanks] = useState<Option[]>([]);
  const [report, setReport] = useState<ChequeBookWisePayment | null>(null);
  const [searchedForm, setSearchedForm] = useState<SearchForm | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Cheque Book Wise Payment Statement | Multibrand POS";
    loadBanks();
  }, []);

  async function loadBanks() {
    try {
      setBanks(await accountingReportService.chequeBanks());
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

  function changeBanks(values: (string | number)[]) {
    const ids: string[] = [];
    for (const value of values) {
      ids.push(String(value));
    }
    setForm((old) => ({ ...old, bank_ids: ids }));
  }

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

    const filters: Record<string, string | string[]> = { start_date: form.start_date, end_date: form.end_date };
    if (form.bank_ids.length > 0) {
      filters.bank_ids = form.bank_ids;
    }

    setLoading(true);
    try {
      const result = await accountingReportService.chequeBookWisePayment(filters);
      setReport(result);
      setSearchedForm(form);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setForm(emptyForm());
    setError("");
    setFormKey(formKey + 1);
  }

  const rows = report ? report.rows : [];

  // parts_bazar shows the total of a date on the last line before the date changes
  const dateTotals: Record<number, number> = {};
  let runningTotal = 0;
  let grandTotal = 0;
  for (let i = 0; i < rows.length; i++) {
    runningTotal += rows[i].amount;
    grandTotal += rows[i].amount;
    const lastOfDate = i === rows.length - 1 || rows[i + 1].used_date !== rows[i].used_date;
    if (lastOfDate) {
      dateTotals[i] = runningTotal;
      runningTotal = 0;
    }
  }

  const headerLines: string[] = [];
  if (report && searchedForm) {
    headerLines.push(`From ${formatDate(searchedForm.start_date)} To ${formatDate(searchedForm.end_date)}`);
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["cheque-book-wise-payment-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Cheque Book Wise Payment Statement" }]} />

        <ReportSearchCard title="Cheque Book Wise Payment Statement" onSearch={search} onReset={reset} loading={loading} error={error}>
          <ReportField label="Date From" required>
            <DatePicker key={`start${formKey}`} id="rpt_start_date" defaultDate={form.start_date} onChange={changeStartDate} placeholder="Date from" />
          </ReportField>
          <ReportField label="Date To" required>
            <DatePicker key={`end${formKey}`} id="rpt_end_date" defaultDate={form.end_date} onChange={changeEndDate} placeholder="Date to" />
          </ReportField>
          <ReportField label="Bank">
            <ReactMultiSelect value={form.bank_ids} options={banks} placeholder="All banks" onChange={changeBanks} />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick the dates and banks (leave empty for every bank), then press <b>Search</b> to see the cheques used.
          </div>
        )}

        {report && searchedForm && (
          <ReportView
            title="Cheque Book Wise Payment Statement"
            lines={headerLines}
            company={report.company}
            fileName="cheque-book-wise-payment-statement"
            rowCount={rows.length}
            summary={[
              { label: "Cheques", value: String(rows.length), tone: "brand" },
              { label: "Total Amount", value: reportMoney(grandTotal), tone: "success" },
            ]}
          >
            <table className="rpt-table mx-auto w-full max-w-5xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} center w-28 text-center`}>Date</th>
                  <th className={`${rptTh} text-left`}>Name of the Supplier</th>
                  <th className={`${rptTh} center text-center`}>Cheque No</th>
                  <th className={`${rptTh} num w-36 text-right`}>Amount TK</th>
                  <th className={`${rptTh} num w-36 text-right`}>Total Per Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className={`${rptTd} center py-6 text-center text-gray-400`}>NO DATA FOUND!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.id} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                    <td className={`${rptTd} center whitespace-nowrap text-center`}>{formatDate(row.used_date)}</td>
                    <td className={rptTd}>
                      {row.supplier_name}
                      {!row.supplier_name && row.voucher_no && <span className="text-gray-500">Voucher: {row.voucher_no}</span>}
                      {row.status === "CANCELED" && (
                        <span className="ml-2 rounded bg-error-50 px-1.5 py-0.5 text-[10px] font-semibold text-error-600 dark:bg-error-500/15 dark:text-error-400">CANCELED</span>
                      )}
                    </td>
                    <td className={`${rptTd} center text-center`}>
                      {row.cheque_no}
                      <span className="ml-1 text-[10px] text-gray-400 print:hidden">({row.bank_name}, Book {row.book_no})</span>
                    </td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(row.amount)}</td>
                    <td className={`${rptTd} num text-right font-medium`}>{dateTotals[index] !== undefined ? reportMoney(dateTotals[index]) : ""}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={3} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} num text-right`}>{reportMoney(grandTotal)}</td>
                    <td className={rptTd}></td>
                  </tr>
                </tfoot>
              )}
            </table>

            <table className="mt-16 w-full text-xs">
              <tbody>
                <tr>
                  <td className="w-1/4 px-2 text-left font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Prepared By</span></td>
                  <td className="w-1/4 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Checked By</span></td>
                  <td className="w-1/4 px-2 text-center font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Head of Department</span></td>
                  <td className="w-1/4 px-2 text-right font-semibold"><span className="inline-block border-t border-gray-800 px-3 pt-0.5 dark:border-gray-300">Approved By</span></td>
                </tr>
              </tbody>
            </table>
          </ReportView>
        )}
      </div>
    </AccessRoute>
  );
}
