"use client";
// Bank Cheque Book Report (parts_bazar chequeBook/bankChequeBookReport, "Cheque Book Register Summary")
// One line per bank and book: first and last leaf, total leaves, active leaves and used leaves.
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { apiErrorMessage, filledFields, labelLines, Option } from "@/lib/report";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import ReactSelect from "@/components/form/ReactSelect";
import ReportSearchCard, { ReportField } from "@/components/report/ReportSearchCard";
import ReportView, { groupSpans, rptTd, rptTh, rptTotal } from "@/components/report/ReportView";
import { accountingReportService, BankChequeBookReport } from "@/services/accountingReportService";

type SearchForm = {
  bank_id: string;
};

function emptyForm(): SearchForm {
  return { bank_id: "" };
}

export default function BankChequeBookPage() {
  const [form, setForm] = useState<SearchForm>(emptyForm());
  const [banks, setBanks] = useState<Option[]>([]);
  const [report, setReport] = useState<BankChequeBookReport | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.title = "Bank Cheque Book Report | Multibrand POS";
    loadBanks();
  }, []);

  async function loadBanks() {
    try {
      setBanks(await accountingReportService.chequeBanks());
    } catch {
      // the list is only a filter, the page still works without it
    }
  }

  // parts_bazar has no required field: an empty bank shows every bank
  async function search() {
    setLoading(true);
    try {
      const result = await accountingReportService.bankChequeBookReport(filledFields(form));
      setReport(result);
    } catch (err) {
      toast.error(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function reset() {
    setForm(emptyForm());
  }

  const rows = report ? report.rows : [];
  const bankSpans = groupSpans(rows, (row) => row.bank_id);

  let totalLeaf = 0;
  let activeLeaf = 0;
  let usedLeaf = 0;
  for (const row of rows) {
    totalLeaf += row.total_leaf;
    activeLeaf += row.active_leaf;
    usedLeaf += row.used_leaf;
  }

  const headerLines: string[] = [];
  if (report) {
    headerLines.push(...labelLines(report.labels));
  }

  return (
    <AccessRoute requiredPermissions={["bank-cheque-book-report.view"]}>
      <div>
        <PageBreadcrumb items={[{ title: "Accounting" }, { title: "Report" }, { title: "Bank Cheque Book Report" }]} />

        <ReportSearchCard title="Cheque Book Register Summary" onSearch={search} onReset={reset} loading={loading}>
          <ReportField label="Bank">
            <ReactSelect
              options={banks}
              value={form.bank_id || null}
              placeholder="All banks"
              onChange={(value) => setForm({ bank_id: value ? String(value) : "" })}
            />
          </ReportField>
        </ReportSearchCard>

        {!report && !loading && (
          <div className="mt-4 rounded-lg border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
            Pick a bank or leave it empty for every bank, then press <b>Search</b>.
          </div>
        )}

        {report && (
          <ReportView
            title="Cheque Book Register Summary"
            lines={headerLines}
            company={report.company}
            fileName="cheque-book-register-summary"
            rowCount={rows.length}
            summary={[
              { label: "Books", value: String(rows.length), tone: "brand" },
              { label: "Total Leaf's", value: String(totalLeaf) },
              { label: "Active", value: String(activeLeaf), tone: "success" },
              { label: "Used", value: String(usedLeaf), tone: "error" },
            ]}
          >
            <table className="rpt-table mx-auto w-full max-w-5xl border-collapse text-xs">
              <thead>
                <tr>
                  <th className={`${rptTh} w-1/4 text-left`}>Bank Name</th>
                  <th className={`${rptTh} center text-center`}>Book No</th>
                  <th className={`${rptTh} center text-center`}>Starts With</th>
                  <th className={`${rptTh} center text-center`}>Ends With</th>
                  <th className={`${rptTh} center text-center`}>Total Leaf&apos;s</th>
                  <th className={`${rptTh} center text-center`}>Active</th>
                  <th className={`${rptTh} center text-center`}>Used</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className={`${rptTd} center py-6 text-center text-gray-400`}>NO DATA FOUND!</td>
                  </tr>
                )}
                {rows.map((row, index) => (
                  <tr key={row.bank_id + "-" + row.book_no} className="hover:bg-brand-50/40 dark:hover:bg-white/[0.04]">
                    {bankSpans[index] !== undefined && (
                      <td rowSpan={bankSpans[index]} className={`${rptTd} align-top font-medium text-gray-800 dark:text-white/90`}>
                        {row.bank_name}
                      </td>
                    )}
                    <td className={`${rptTd} center text-center`}>{row.book_no}</td>
                    <td className={`${rptTd} center text-center`}>{row.starts_with}</td>
                    <td className={`${rptTd} center text-center`}>{row.ends_with}</td>
                    <td className={`${rptTd} center text-center`}>{row.total_leaf}</td>
                    <td className={`${rptTd} center text-center text-success-600 dark:text-success-400`}>{row.active_leaf}</td>
                    <td className={`${rptTd} center text-center`}>{row.used_leaf}</td>
                  </tr>
                ))}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className={rptTotal}>
                    <td colSpan={4} className={`${rptTd} num text-right`}>Total</td>
                    <td className={`${rptTd} center text-center`}>{totalLeaf}</td>
                    <td className={`${rptTd} center text-center`}>{activeLeaf}</td>
                    <td className={`${rptTd} center text-center`}>{usedLeaf}</td>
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
