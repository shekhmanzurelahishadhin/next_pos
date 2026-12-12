"use client";
// Assemble / Disassemble entry details: shown after saving and from the manage page
import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { Modal } from "@/components/ui/modal";
import Button from "@/components/ui/button/Button";
import { printHtml } from "@/lib/print";
import { formatDate, formatMoney } from "@/lib/format";
import { ASSEMBLY_STATUS, ASSEMBLY_TYPE, AssemblyEntry, productAssemblyService } from "@/services/productAssemblyService";

const PRINT_STYLE = `
  body { font-family: Arial, sans-serif; font-size: 12px; color: #111; margin: 24px; }
  h2 { margin: 0; font-size: 18px; } h3 { margin: 4px 0 12px; font-size: 14px; }
  .text-center { text-align: center; } .text-right { text-align: right; } .font-semibold { font-weight: bold; }
  .info { display: flex; justify-content: space-between; margin: 12px 0; gap: 24px; }
  .info table td { padding: 2px 8px 2px 0; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 8px; }
  table.items th, table.items td { border: 1px solid #999; padding: 4px 6px; }
  table.items th { background: #eee; }
  .caption { margin-top: 14px; font-weight: bold; }
  .sign { display: flex; justify-content: space-between; margin-top: 60px; }
  .sign span { border-top: 1px solid #333; padding-top: 4px; width: 160px; text-align: center; }
`;

const cell = "border border-gray-200 px-2 py-1 dark:border-gray-700";
const headCell = `${cell} text-left font-medium`;

export function statusText(status: number): string {
  if (status === ASSEMBLY_STATUS.APPROVED) {
    return "Approved";
  }
  if (status === ASSEMBLY_STATUS.REVERSED) {
    return "Reversed";
  }
  return "Pending";
}

export function ProductAssemblyViewModal({ entryId, onClose }: { entryId: number | null; onClose: () => void }) {
  const [entry, setEntry] = useState<AssemblyEntry | null>(null);
  const printArea = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setEntry(null);
    if (entryId) {
      productAssemblyService.getEntry(entryId)
        .then(setEntry)
        .catch(() => toast.error("Failed to load entry"));
    }
  }, [entryId]);

  function print() {
    if (!printArea.current) {
      return;
    }
    printHtml(entry ? entry.entry_no : "Entry", printArea.current.innerHTML, PRINT_STYLE);
  }

  let isAssemble = false;
  let title = "Disassemble Product";
  if (entry && entry.type === ASSEMBLY_TYPE.ASSEMBLE) {
    isAssemble = true;
    title = "Assemble Product";
  }

  return (
    <Modal
      isOpen={!!entryId}
      onClose={onClose}
      className="max-w-5xl"
      title={title}
      footer={
        <>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>Close</Button>
          <Button type="button" size="sm" onClick={print} disabled={!entry}>Print</Button>
        </>
      }
    >
      {!entry ? (
        <p className="py-8 text-center text-sm text-gray-500">Loading...</p>
      ) : (
        <div ref={printArea} className="text-[13px] text-gray-800 dark:text-gray-200">
          <div className="text-center">
            <h2 className="text-lg font-semibold">{entry.company ? entry.company.name : title}</h2>
            {entry.company?.address && <div className="text-xs text-gray-500">{entry.company.address}</div>}
            <h3 className="mt-1 text-sm font-semibold">{title.toUpperCase()}</h3>
          </div>

          <div className="info my-3 flex flex-wrap justify-between gap-6">
            <table>
              <tbody>
                <tr><td className="pr-3 text-gray-500">Entry No</td><td className="font-semibold">{entry.entry_no}</td></tr>
                <tr><td className="pr-3 text-gray-500">Date</td><td>{formatDate(entry.entry_date)}</td></tr>
                <tr><td className="pr-3 text-gray-500">Company</td><td>{entry.company?.name}</td></tr>
                <tr>
                  <td className="pr-3 text-gray-500">{isAssemble ? "Stock In To" : "Parts Go To"}</td>
                  <td>{entry.store?.name} / {entry.location?.name}</td>
                </tr>
              </tbody>
            </table>
            <table>
              <tbody>
                <tr><td className="pr-3 text-gray-500">Status</td><td className="font-semibold">{statusText(entry.status)}</td></tr>
                {entry.approved_by && <tr><td className="pr-3 text-gray-500">Approved By</td><td>{entry.approved_by.name}</td></tr>}
                {entry.reversed_by && <tr><td className="pr-3 text-gray-500">Reversed By</td><td>{entry.reversed_by.name}</td></tr>}
                {entry.reverse_remarks && <tr><td className="pr-3 text-gray-500">Reverse Remarks</td><td>{entry.reverse_remarks}</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="caption mt-3 font-semibold">{isAssemble ? "Product Made" : "Product Taken Apart"}</div>
          <table className="items mt-1 w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800">
                <th className={headCell}>Product Name</th>
                <th className={headCell}>Part Number</th>
                <th className={headCell}>Barcode</th>
                <th className={`${headCell} text-right`}>Qty</th>
                <th className={`${headCell} text-right`}>Unit Price</th>
                <th className={`${headCell} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={cell}>{entry.product?.name}</td>
                <td className={cell}>{entry.product?.part_number}</td>
                <td className={`${cell} font-mono`}>{entry.barcode}</td>
                <td className={`${cell} text-right`}>{Number(entry.qty)}</td>
                <td className={`${cell} text-right`}>{formatMoney(entry.unit_price)}</td>
                <td className={`${cell} text-right`}>{formatMoney(entry.total_price)}</td>
              </tr>
            </tbody>
          </table>

          <div className="caption mt-4 font-semibold">{isAssemble ? "Parts Used" : "Parts Taken Out"}</div>
          <table className="items mt-1 w-full border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800">
                <th className={headCell}>Sl.</th>
                <th className={headCell}>Product Name</th>
                <th className={headCell}>Part Number</th>
                <th className={headCell}>{isAssemble ? "Barcode" : "New Barcode"}</th>
                {isAssemble && <th className={headCell}>Store / Location</th>}
                <th className={`${headCell} text-right`}>Qty</th>
                <th className={`${headCell} text-right`}>Unit Price</th>
                <th className={`${headCell} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody>
              {entry.details.map((detail, index) => (
                <tr key={detail.id}>
                  <td className={cell}>{index + 1}</td>
                  <td className={cell}>{detail.product?.name}</td>
                  <td className={cell}>{detail.product?.part_number}</td>
                  <td className={`${cell} font-mono`}>{detail.barcode}</td>
                  {isAssemble && <td className={cell}>{detail.store?.name} / {detail.location?.name}</td>}
                  <td className={`${cell} text-right`}>{Number(detail.qty)}</td>
                  <td className={`${cell} text-right`}>{formatMoney(detail.unit_price)}</td>
                  <td className={`${cell} text-right`}>{formatMoney(detail.total_price)}</td>
                </tr>
              ))}
              <tr>
                <td className={cell}>Remarks</td>
                <td colSpan={isAssemble ? 7 : 6} className={cell}>{entry.remarks}</td>
              </tr>
            </tbody>
          </table>

          <div className="sign mt-14 flex justify-between text-xs">
            <span className="w-40 border-t border-gray-400 pt-1 text-center">Prepared By: {entry.created_by ? entry.created_by.name : ""}</span>
            <span className="w-40 border-t border-gray-400 pt-1 text-center">Approved By</span>
          </div>
        </div>
      )}
    </Modal>
  );
}
