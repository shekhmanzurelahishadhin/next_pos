"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { printHtml } from "@/lib/print";
import { formatDate, formatMoney } from "@/lib/format";
import { amountInWords } from "@/lib/inWords";
import { QuotationView, saleQuotationService } from "@/services/saleQuotationService";

interface QuotationPrintProps {
  quotationId: number | null;
  onClose: () => void;
}

// Plain styles for the print window (the app's Tailwind classes are not loaded there)
const PRINT_STYLE = `
  body { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 24px; }
  h2 { margin: 0; font-size: 18px; } h3 { margin: 8px 0 12px; font-size: 15px; text-decoration: underline; }
  .text-center { text-align: center; } .text-right { text-align: right; }
  .box { border: 1px solid #999; padding: 6px 10px; margin: 10px 0; }
  .box-title { font-weight: bold; margin-bottom: 4px; }
  .box table { width: 100%; } .box td { padding: 2px 6px 2px 0; vertical-align: top; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 8px; }
  table.items th, table.items td { border: 1px solid #999; padding: 4px 6px; }
  table.items th { background: #eee; }
  .note { margin-top: 8px; }
  .sign { display: flex; justify-content: space-between; margin-top: 60px; }
  .sign span { border-top: 1px solid #333; padding-top: 4px; width: 160px; text-align: center; }
`;

const cell = "border border-gray-200 px-2 py-1 dark:border-gray-700";
const label = "pr-2 text-gray-500";

// parts_bazar soQuotationReport: "SALES QUOTATION"
export function QuotationPrint({ quotationId, onClose }: QuotationPrintProps) {
  const [quotation, setQuotation] = useState<QuotationView | null>(null);
  const printArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuotation(null);
    if (quotationId) {
      saleQuotationService.getQuotation(quotationId)
        .then(setQuotation)
        .catch(() => toast.error("Failed to load quotation"));
    }
  }, [quotationId]);

  function print() {
    if (!printArea.current) {
      return;
    }
    const title = quotation ? quotation.quotation_no : "Quotation";
    printHtml(title, printArea.current.innerHTML, PRINT_STYLE);
  }

  let invoiceText = "";
  let phone = "-";
  if (quotation) {
    invoiceText = quotation.quotation_no;
    if (quotation.memo_no) {
      invoiceText = `${quotation.quotation_no} (${quotation.memo_no})`;
    }
    // the mobile number of the quotation, or else the customer's phone
    if (quotation.mobile_no) {
      phone = quotation.mobile_no;
    } else if (quotation.customer && quotation.customer.phone) {
      phone = quotation.customer.phone;
    }
  }

  return (
    <Modal
      isOpen={!!quotationId}
      onClose={onClose}
      className="max-w-4xl"
      title="Sales Quotation"
      footer={
        <>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>Close</Button>
          <Button type="button" size="sm" onClick={print} disabled={!quotation}>Print</Button>
        </>
      }
    >
      {!quotation ? (
        <p className="py-8 text-center text-sm text-gray-500">Loading...</p>
      ) : (
        <div ref={printArea} className="text-[13px] text-gray-800 dark:text-gray-200">
          <div className="text-center">
            <h2 className="text-lg font-semibold">{quotation.company ? quotation.company.name : ""}</h2>
            {quotation.company?.address && <div className="text-xs text-gray-500">{quotation.company.address}</div>}
            {quotation.company?.phone && <div className="text-xs text-gray-500">Phone: {quotation.company.phone}</div>}
            <h3 className="mt-2 text-sm font-semibold underline">SALES QUOTATION</h3>
          </div>

          <div className="box my-3 rounded border border-gray-200 px-3 py-2 dark:border-gray-700">
            <div className="box-title mb-1 font-semibold">Customer Information</div>
            <table className="w-full">
              <tbody>
                <tr>
                  <td className={label}>Invoice No</td><td className="font-semibold">{invoiceText}</td>
                  <td className={label}>Car Name &amp; Model</td><td>{quotation.car_name || "-"}</td>
                  <td className={label}>Date</td><td>{formatDate(quotation.quotation_date)}</td>
                </tr>
                <tr>
                  <td className={label}>Name</td><td className="font-semibold">{quotation.customer?.name}</td>
                  <td className={label}>Car No</td><td>{quotation.car_no || "-"}</td>
                  <td className={label}>Phone No</td><td>{phone}</td>
                </tr>
                <tr>
                  <td className={label}>Store</td><td>{quotation.store?.name}</td>
                  <td className={label}>Address</td><td colSpan={3}>{quotation.customer?.address || "-"}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <table className="items w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800">
                <th className={`${cell} text-left font-medium`}>Sl No</th>
                <th className={`${cell} text-left font-medium`}>Location</th>
                <th className={`${cell} text-left font-medium`}>Item</th>
                <th className={`${cell} text-right font-medium`}>Qty</th>
                <th className={`${cell} text-right font-medium`}>Price</th>
                <th className={`${cell} text-right font-medium`}>Line Total</th>
              </tr>
            </thead>
            <tbody>
              {quotation.details.map((detail, index) => (
                <tr key={detail.id}>
                  <td className={cell}>{index + 1}</td>
                  <td className={cell}>{detail.location?.name}</td>
                  <td className={cell}>
                    {detail.product?.name} ({detail.product?.part_number})
                    {Number(detail.discount) > 0 && <span className="text-gray-500"> - Discount {formatMoney(detail.discount)}</span>}
                  </td>
                  <td className={`${cell} text-right`}>{Number(detail.qty)} {detail.unit ?? ""}</td>
                  <td className={`${cell} text-right`}>{formatMoney(detail.sell_price)}</td>
                  <td className={`${cell} text-right`}>{formatMoney(detail.total_amount)}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={5} className={`${cell} text-right font-semibold`}>Grand Total :</td>
                <td className={`${cell} text-right font-semibold`}>{formatMoney(quotation.grand_total)}</td>
              </tr>
              <tr>
                <td colSpan={5} className={`${cell} text-right font-semibold`}>Overall Discount :</td>
                <td className={`${cell} text-right font-semibold`}>{formatMoney(quotation.overall_discount)}</td>
              </tr>
              <tr>
                <td colSpan={5} className={`${cell} text-right font-semibold`}>VAT ({Number(quotation.vat_per)}%) :</td>
                <td className={`${cell} text-right font-semibold`}>{formatMoney(quotation.vat_amount)}</td>
              </tr>
              <tr>
                <td colSpan={5} className={`${cell} text-right font-semibold`}>Net Total :</td>
                <td className={`${cell} text-right font-semibold`}>{formatMoney(quotation.grand_total_with_vat)}</td>
              </tr>
            </tbody>
          </table>

          <div className="note mt-2"><span className="font-semibold">In Words:</span> {amountInWords(quotation.grand_total_with_vat)}.</div>
          <div className="note mt-1 text-gray-500">Please Check goods before taking delivery</div>

          <div className="sign mt-14 flex justify-between text-xs">
            <span className="w-40 border-t border-gray-400 pt-1 text-center">Customer Signature</span>
            <span className="w-40 border-t border-gray-400 pt-1 text-center">Authorised Signature</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
