"use client";
import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import AccessRoute from "@/routes/AccessRoute";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import Label from "@/components/form/Label";
import ReactSelect from "@/components/form/ReactSelect";
import DatePicker from "@/components/form/date-picker";
import Button from "@/components/ui/button/Button";
import Autocomplete from "@/components/form/Autocomplete";
import { FiPlus, FiTrash } from "@/icons/index";
import { formatMoney } from "@/lib/format";
import { blurOnWheel } from "@/lib/options";
import { saleQuotationService } from "@/services/saleQuotationService";
import { quotationLineAmount, useQuotationForm } from "./hooks/useQuotationForm";
import { QuotationPrint } from "../components/QuotationPrint";

const inputClass =
  "h-9 w-full rounded-md border border-gray-300 bg-transparent px-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 disabled:cursor-not-allowed disabled:bg-gray-100 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:disabled:bg-gray-800";
const readOnlyClass =
  "h-9 w-full rounded-md border border-gray-200 bg-gray-100 px-2.5 text-sm text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300";

// Section box like the parts_bazar fieldsets
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <h3 className="border-b border-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">{title}</h3>
      <div className="p-4">{children}</div>
    </div>
  );
}

function Row({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[130px_1fr] items-center gap-3">
      <Label className="mb-0" required={required}>{label}</Label>
      <div>{children}</div>
    </div>
  );
}

function QuotationForm() {
  // ?id=12 opens quotation 12 to edit
  const idInUrl = Number(useSearchParams().get("id"));
  const editId = idInUrl > 0 ? idInUrl : null;

  const form = useQuotationForm(editId);
  const { header, entry, items, totals } = form;
  const storeLocked = items.length > 0; // parts_bazar locks the store once items are in the grid
  const product = entry.product;

  useEffect(() => {
    document.title = `${editId ? "Edit Quotation" : "Quotation Form"} | Multibrand POS`;
  }, [editId]);

  // Enter in a number box of the product row works like the Add button
  function addOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      form.addItem();
    }
  }

  // number box of the product row
  function numberInput(field: "qty" | "sell_price" | "discount", placeholder: string) {
    return (
      <input
        ref={field === "qty" ? form.qtyRef : undefined}
        type="number"
        min="0"
        step="any"
        placeholder={placeholder}
        value={entry[field]}
        onChange={(e) => form.setEntryField(field, e.target.value)}
        onKeyDown={addOnEnter}
        onWheel={blurOnWheel}
        className={`${inputClass} text-right`}
      />
    );
  }

  return (
    <div>
      <PageBreadcrumb items={[{ title: "Sales" }, { title: editId ? "Edit Quotation" : "Quotation Form" }]} />

      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Section title="Order No & Date">
            <div className="space-y-2.5">
              <Row label="Order Date" required>
                <DatePicker id="quotation_date" defaultDate={header.quotation_date} onChange={form.changeDate} />
              </Row>
              <Row label="Memo No">
                <input type="text" value={header.memo_no} onChange={(e) => form.setHeaderField("memo_no", e.target.value)} className={inputClass} />
              </Row>
              <Row label="Order Type">
                <input readOnly tabIndex={-1} value="Quotation" className={readOnlyClass} />
              </Row>
              <Row label="Store" required>
                <ReactSelect
                  options={form.stores}
                  placeholder="Select"
                  value={header.store_id}
                  isDisabled={storeLocked}
                  onChange={(value) => form.changeStore(value ? String(value) : "")}
                />
              </Row>
            </div>
          </Section>

          <Section title="Customer">
            <div className="space-y-2.5">
              <Row label="Customer" required>
                <Autocomplete
                  value={header.customer_text}
                  onChange={form.changeCustomerText}
                  canSearch={form.canSearchCustomer}
                  search={(term) => saleQuotationService.searchCustomers(term)}
                  onSelect={form.selectCustomer}
                  placeholder="Type customer name or phone"
                  renderItem={(customer) => (
                    <span>{customer.name}{customer.phone && <span className="text-gray-400"> ({customer.phone})</span>}</span>
                  )}
                />
              </Row>
              <Row label="Mobile No">
                <input type="text" value={header.mobile_no} onChange={(e) => form.setHeaderField("mobile_no", e.target.value)} className={inputClass} />
              </Row>
              <Row label="Car Name & Model">
                <input type="text" value={header.car_name} onChange={(e) => form.setHeaderField("car_name", e.target.value)} className={inputClass} />
              </Row>
              <Row label="Car No">
                <input type="text" value={header.car_no} onChange={(e) => form.setHeaderField("car_no", e.target.value)} className={inputClass} />
              </Row>
            </div>
          </Section>

          <Section title="Initials">
            <div className="space-y-2.5">
              <Row label="Grand Total">
                <div className={`${readOnlyClass} flex items-center justify-end`}>{formatMoney(totals.grandTotal)}</div>
              </Row>
              <Row label="Overall Discount">
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={header.overall_discount}
                  onChange={(e) => form.setHeaderField("overall_discount", e.target.value)}
                  onWheel={blurOnWheel}
                  className={`${inputClass} text-right`}
                />
              </Row>
              <Row label="Total With Discount">
                <div className={`${readOnlyClass} flex items-center justify-end`}>{formatMoney(totals.totalWithOverallDiscount)}</div>
              </Row>
              <Row label="VAT (%)">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="any"
                    value={header.vat_per}
                    onChange={(e) => form.setHeaderField("vat_per", e.target.value)}
                    onWheel={blurOnWheel}
                    className={`${inputClass} text-right`}
                  />
                  <div className={`${readOnlyClass} flex items-center justify-end`} title="VAT Amount">{formatMoney(totals.vatAmount)}</div>
                </div>
              </Row>
              <Row label="Grand Total With Vat">
                <div className="flex h-9 items-center justify-center rounded-md bg-gray-100 text-base font-bold text-success-600 dark:bg-gray-800 dark:text-success-400">
                  {formatMoney(totals.grandTotalWithVat)}
                </div>
              </Row>
            </div>
          </Section>
        </div>

        {form.error && (
          <div className="rounded-md border border-error-200 bg-error-50 px-4 py-2 text-sm font-medium text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {form.error}
          </div>
        )}

        <Section title="Product Information">
          <div className="custom-scrollbar overflow-x-auto pb-1">
            <table className="w-full min-w-[1040px] text-[13px]">
              <thead>
                <tr className="text-left text-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className="px-1 pb-1.5 font-medium">Location</th>
                  <th className="px-1 pb-1.5 font-medium">Product Name</th>
                  <th className="px-1 pb-1.5 font-medium">Code</th>
                  <th className="px-1 pb-1.5 font-medium">Unit</th>
                  <th className="px-1 pb-1.5 font-medium">Closing Stock</th>
                  <th className="px-1 pb-1.5 font-medium">Qty</th>
                  <th className="px-1 pb-1.5 font-medium">P/P</th>
                  <th className="px-1 pb-1.5 font-medium">Sell Price</th>
                  <th className="px-1 pb-1.5 font-medium">Discount</th>
                  <th className="px-1 pb-1.5 font-medium">Reset</th>
                  <th className="px-1 pb-1.5 font-medium">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr className="align-top">
                  <td className="w-[140px] px-1">
                    <ReactSelect
                      options={form.locations}
                      placeholder="Select"
                      value={entry.location_id}
                      onChange={(value) => form.changeLocation(value ? String(value) : "")}
                    />
                  </td>
                  <td className="w-[150px] px-1"><input readOnly tabIndex={-1} value={product ? product.name : ""} className={readOnlyClass} /></td>
                  <td className="w-[140px] px-1">
                    <Autocomplete
                      inputRef={form.partNumberRef}
                      value={entry.part_text}
                      onChange={form.changePartText}
                      canSearch={form.canSearchProduct}
                      search={(term) => saleQuotationService.searchProducts(term, Number(header.store_id), Number(entry.location_id))}
                      onSelect={form.selectProduct}
                      placeholder="Part number"
                      renderItem={(hit) => (
                        <div>
                          <div className="font-medium">{hit.part_number}</div>
                          <div className="text-xs text-gray-500">{hit.name} · Stock {hit.stock} {hit.unit ?? ""}</div>
                        </div>
                      )}
                    />
                  </td>
                  <td className="w-[60px] px-1"><input readOnly tabIndex={-1} value={product?.unit ?? ""} className={readOnlyClass} /></td>
                  <td className="w-[80px] px-1"><input readOnly tabIndex={-1} value={product ? product.stock : ""} className={`${readOnlyClass} text-right`} /></td>
                  <td className="w-[80px] px-1">{numberInput("qty", "Qty")}</td>
                  <td className="w-[90px] px-1"><input readOnly tabIndex={-1} value={product ? product.purchase_price : ""} className={`${readOnlyClass} text-right`} /></td>
                  <td className="w-[100px] px-1">{numberInput("sell_price", "Price")}</td>
                  <td className="w-[90px] px-1">{numberInput("discount", "0")}</td>
                  <td className="w-[70px] px-1">
                    <Button type="button" size="sm" variant="outline" onClick={form.resetEntry} className="h-9 w-full px-2">Reset</Button>
                  </td>
                  <td className="w-[70px] px-1">
                    <Button type="button" size="sm" onClick={form.addItem} className="h-9 w-full px-2">
                      <FiPlus /> Add
                    </Button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>

        <Section title={`Added List (${items.length})`}>
          <div className="custom-scrollbar max-h-[360px] overflow-auto">
            <table className="w-full min-w-[1000px] text-[13px]">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800">
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className="px-2 py-2 font-medium">SL</th>
                  <th className="px-2 py-2 font-medium">Location</th>
                  <th className="px-2 py-2 font-medium">Item</th>
                  <th className="px-2 py-2 font-medium">Part Number</th>
                  <th className="px-2 py-2 font-medium">Unit</th>
                  <th className="px-2 py-2 font-medium text-right">Stock</th>
                  <th className="px-2 py-2 font-medium text-right">Qty</th>
                  <th className="px-2 py-2 font-medium text-right">Price</th>
                  <th className="px-2 py-2 font-medium text-right">Disc</th>
                  <th className="px-2 py-2 font-medium text-right">Amount</th>
                  <th className="px-2 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {items.length === 0 && (
                  <tr><td colSpan={11} className="py-6 text-center text-gray-400">No item added yet</td></tr>
                )}
                {items.map((row, index) => (
                  <tr key={`${row.product_id}-${row.location_id}`} className="text-gray-700 dark:text-gray-300">
                    <td className="px-2 py-1.5">{index + 1}</td>
                    <td className="px-2 py-1.5">{row.location_name}</td>
                    <td className="px-2 py-1.5">{row.product_name}</td>
                    <td className="px-2 py-1.5 font-medium">{row.part_number}</td>
                    <td className="px-2 py-1.5">{row.unit}</td>
                    <td className="px-2 py-1.5 text-right">{row.stock}</td>
                    <td className="px-2 py-1.5 text-right">{row.qty}</td>
                    <td className="px-2 py-1.5 text-right">{formatMoney(row.sell_price)}</td>
                    <td className="px-2 py-1.5 text-right">{formatMoney(row.discount)}</td>
                    <td className="px-2 py-1.5 text-right font-semibold">{formatMoney(quotationLineAmount(row))}</td>
                    <td className="px-2 py-1.5">
                      <button type="button" title="Remove" onClick={() => form.removeItem(index)} className="rounded p-1.5 text-error-500 hover:bg-error-50 dark:hover:bg-error-500/10">
                        <FiTrash size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {items.length > 0 && (
                <tfoot>
                  <tr className="border-t border-gray-200 font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">
                    <td colSpan={9} className="px-2 py-2 text-right">Total</td>
                    <td className="px-2 py-2 text-right">{formatMoney(form.grandTotal)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Section>

        {/* on the left, so the bottom-right messages never cover it */}
        <div className="flex justify-start gap-3">
          <Button type="button" onClick={form.saveQuotation} disabled={form.saving}>
            {form.saving ? "Saving..." : editId ? "Update Quotation" : "Create Quotation"}
          </Button>
          {!editId && (
            <Button type="button" variant="outline" onClick={form.cancelForm} disabled={form.saving}>Cancel</Button>
          )}
        </div>
      </div>

      <QuotationPrint quotationId={form.savedId} onClose={() => form.setSavedId(null)} />
    </div>
  );
}

export default function QuotationPage() {
  return (
    <AccessRoute requiredPermissions={["sale-quotation.create", "sale-quotation.edit"]}>
      <Suspense fallback={null}>
        <QuotationForm />
      </Suspense>
    </AccessRoute>
  );
}
