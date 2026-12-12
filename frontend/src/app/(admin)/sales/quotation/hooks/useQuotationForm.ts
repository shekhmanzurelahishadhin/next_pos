// hooks/useQuotationForm.ts
// Sales Quotation form, same rules as parts_bazar "Quotation Form":
// pick a store and customer, add products by part number, then "Create Quotation".
// A quotation does not move stock or accounts.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { useAlert } from "@/hooks/useAlert";
import { apiErrorMessage, inputNumber, loadOptions, Option, today } from "@/lib/options";
import { ProductHit } from "@/services/purchaseService";
import { CustomerHit } from "@/services/saleService";
import { QuotationItem, QuotationPayload, saleQuotationService } from "@/services/saleQuotationService";
import { saleTotals } from "../../sale/hooks/useSaleForm";

export interface QuotationHeader {
  quotation_date: string;
  memo_no: string;
  store_id: string;
  customer_id: number | null;
  customer_text: string;
  mobile_no: string;
  car_name: string;
  car_no: string;
  overall_discount: string;
  vat_per: string;
}

// The product row above the grid
export interface EntryRow {
  location_id: string;
  part_text: string;
  product: ProductHit | null;
  qty: string;
  sell_price: string;
  discount: string;
}

function emptyHeader(storeId: string): QuotationHeader {
  return {
    quotation_date: today(),
    memo_no: "",
    store_id: storeId,
    customer_id: null,
    customer_text: "",
    mobile_no: "",
    car_name: "",
    car_no: "",
    overall_discount: "",
    vat_per: "",
  };
}

function emptyEntry(locationId = ""): EntryRow {
  return { location_id: locationId, part_text: "", product: null, qty: "", sell_price: "", discount: "" };
}

function round2(value: number) {
  return Number(value.toFixed(2));
}

// qty x price - discount of one grid row (parts_bazar line total)
export function quotationLineAmount(item: { qty: number; sell_price: number; discount: number }) {
  return round2(item.qty * item.sell_price - item.discount);
}

// "5" -> "5", 0 -> "" (an empty box looks better than a 0)
function textOf(value: number | string) {
  if (Number(value) > 0) {
    return String(Number(value));
  }
  return "";
}

export const useQuotationForm = (editId: number | null) => {
  const { confirm } = useAlert();
  const [stores, setStores] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [header, setHeader] = useState<QuotationHeader>(emptyHeader(""));
  const [entry, setEntry] = useState<EntryRow>(emptyEntry());
  const [items, setItems] = useState<QuotationItem[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null); // opens the print view after saving
  const partNumberRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);

  // grand total of the grid
  let grandTotal = 0;
  for (const item of items) {
    grandTotal += quotationLineAmount(item);
  }
  grandTotal = round2(grandTotal);
  const totals = saleTotals(grandTotal, header.overall_discount, header.vat_per);

  async function loadLocations(storeId: string) {
    setLocations([]);
    if (!storeId) {
      return;
    }
    const list = await loadOptions("/configure/locations", { store_id: storeId });
    setLocations(list);
  }

  // store list; one store is picked by itself
  useEffect(() => {
    loadOptions("/configure/stores")
      .then((list) => {
        setStores(list);
        if (list.length === 1 && !editId) {
          setHeader((old) => ({ ...old, store_id: list[0].value }));
          loadLocations(list[0].value).catch(() => toast.error("Failed to load locations"));
        }
      })
      .catch(() => toast.error("Failed to load stores"));
  }, [editId]);

  // Edit: fill the form from a saved quotation
  useEffect(() => {
    if (!editId) {
      return;
    }
    fillFromQuotation(editId).catch(() => toast.error("Failed to load quotation"));
    // only when the id in the url changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  async function fillFromQuotation(quotationId: number) {
    const quotation = await saleQuotationService.getQuotation(quotationId);

    let customerText = quotation.customer ? quotation.customer.name : "";
    if (quotation.customer && quotation.customer.phone) {
      customerText = `${quotation.customer.name}(${quotation.customer.phone})`;
    }

    setHeader({
      quotation_date: String(quotation.quotation_date).slice(0, 10),
      memo_no: quotation.memo_no ?? "",
      store_id: String(quotation.store_id),
      customer_id: quotation.customer_id,
      customer_text: customerText,
      mobile_no: quotation.mobile_no ?? "",
      car_name: quotation.car_name ?? "",
      car_no: quotation.car_no ?? "",
      overall_discount: textOf(quotation.overall_discount),
      vat_per: textOf(quotation.vat_per),
    });
    await loadLocations(String(quotation.store_id));

    const savedItems: QuotationItem[] = [];
    for (const detail of quotation.details) {
      const partNumber = detail.product ? detail.product.part_number : "";

      // the closing stock of the product in its location, now
      let stock = 0;
      if (partNumber.length >= 2 && detail.location_id) {
        const hits = await saleQuotationService.searchProducts(partNumber, quotation.store_id, detail.location_id);
        for (const hit of hits) {
          if (hit.id === detail.product_id) {
            stock = hit.stock;
          }
        }
      }

      savedItems.push({
        product_id: detail.product_id,
        product_name: detail.product ? detail.product.name : "",
        part_number: partNumber,
        unit: detail.unit,
        location_id: Number(detail.location_id),
        location_name: detail.location ? detail.location.name : "",
        stock: stock,
        purchase_price: Number(detail.purchase_price),
        qty: Number(detail.qty),
        sell_price: Number(detail.sell_price),
        discount: Number(detail.discount),
      });
    }
    setItems(savedItems);
  }

  function setHeaderField(field: keyof QuotationHeader, value: string) {
    setHeader((old) => ({ ...old, [field]: value }));
  }

  function setEntryField(field: keyof EntryRow, value: string) {
    setEntry((old) => ({ ...old, [field]: value }));
  }

  // the date picker needs a function that does not change on every render
  const changeDate = useCallback((_dates: Date[], dateStr: string) => {
    setHeader((old) => ({ ...old, quotation_date: dateStr }));
  }, []);

  // New store: like parts_bazar, the customer and the product row are cleared
  function changeStore(storeId: string) {
    setHeader((old) => ({ ...old, store_id: storeId, customer_id: null, customer_text: "", mobile_no: "" }));
    setEntry(emptyEntry());
    loadLocations(storeId).catch(() => toast.error("Failed to load locations"));
  }

  // New location: the product picked for the old location is cleared (its stock was for that location)
  function changeLocation(locationId: string) {
    setEntry({ ...emptyEntry(locationId) });
  }

  // Typing a new customer name drops the customer picked before
  function changeCustomerText(text: string) {
    setHeader((old) => ({ ...old, customer_text: text, customer_id: null }));
  }

  function selectCustomer(customer: CustomerHit) {
    let customerText = customer.name;
    if (customer.phone) {
      customerText = `${customer.name}(${customer.phone})`;
    }

    setHeader((old) => ({
      ...old,
      customer_id: customer.id,
      customer_text: customerText,
      mobile_no: customer.phone ?? "",
      car_name: customer.car_name ?? old.car_name,
      car_no: customer.car_no ?? old.car_no,
    }));
  }

  // the customer search needs a store
  function canSearchCustomer() {
    if (!header.store_id) {
      toast.warn("Please Select Store");
      return false;
    }
    return true;
  }

  // the part number search needs a store and a location (the stock is shown for them)
  function canSearchProduct() {
    if (!header.store_id) {
      toast.warn("Please Select Store!");
      return false;
    }
    if (!entry.location_id) {
      toast.warn("Please Select Location!");
      return false;
    }
    return true;
  }

  // Typing a new part number drops the product picked before
  function changePartText(text: string) {
    setEntry((old) => ({ ...old, part_text: text, product: null }));
  }

  // Product picked: unit, stock, P/P and the sell price come from it
  function selectProduct(product: ProductHit) {
    setEntry((old) => ({
      ...old,
      product: product,
      part_text: product.part_number,
      qty: "",
      sell_price: textOf(product.sell_price),
      discount: "",
    }));
    setTimeout(() => {
      if (qtyRef.current) {
        qtyRef.current.focus();
      }
    }, 0);
  }

  function resetEntry() {
    setEntry(emptyEntry(entry.location_id));
  }

  // message of the first problem of the product row, "" when all is fine (same order as parts_bazar AddNew())
  function addItemError(): string {
    if (!entry.product) return "Please Enter Code!";
    if (!header.store_id) return "Please Select Store!";
    if (!entry.location_id) return "Please Select Location!";
    if (entry.qty === "" || inputNumber(entry.qty) <= 0) return "Please Insert Qty!";
    if (entry.sell_price === "" || inputNumber(entry.sell_price) < 0) return "Please Insert Sell Price";
    if (inputNumber(entry.discount) < 0) return "Discount can not be negative!";
    if (inputNumber(entry.discount) > inputNumber(entry.qty) * inputNumber(entry.sell_price)) {
      return "Discount can not be greater than the line amount!";
    }

    // one product of one location only once in the grid
    for (const item of items) {
      if (item.product_id === entry.product.id && String(item.location_id) === entry.location_id) {
        return "This product is already added in the grid!";
      }
    }
    return "";
  }

  // "Add" button: put the product row in the grid
  function addItem() {
    const message = addItemError();
    if (message) {
      toast.error(message);
      return;
    }
    const product = entry.product as ProductHit;

    let locationName = "";
    for (const location of locations) {
      if (location.value === entry.location_id) {
        locationName = location.label;
      }
    }

    const newItem: QuotationItem = {
      product_id: product.id,
      product_name: product.name,
      part_number: product.part_number,
      unit: product.unit,
      location_id: Number(entry.location_id),
      location_name: locationName,
      stock: product.stock,
      purchase_price: product.purchase_price,
      qty: inputNumber(entry.qty),
      sell_price: inputNumber(entry.sell_price),
      discount: inputNumber(entry.discount),
    };
    setItems([...items, newItem]);
    setError("");

    // parts_bazar clears the overall discount when the grid changes
    setHeader((old) => ({ ...old, overall_discount: "" }));

    // keep the location for the next product, and go back to the part number box
    setEntry(emptyEntry(entry.location_id));
    setTimeout(() => {
      if (partNumberRef.current) {
        partNumberRef.current.focus();
      }
    }, 0);
  }

  function removeItem(index: number) {
    const newItems: QuotationItem[] = [];
    for (let i = 0; i < items.length; i++) {
      if (i !== index) {
        newItems.push(items[i]);
      }
    }
    setItems(newItems);
    setHeader((old) => ({ ...old, overall_discount: "" }));
  }

  function resetForm() {
    // one store stays picked
    let storeId = "";
    if (stores.length === 1) {
      storeId = stores[0].value;
    }
    setHeader(emptyHeader(storeId));
    setEntry(emptyEntry());
    setItems([]);
    setError("");
    loadLocations(storeId).catch(() => toast.error("Failed to load locations"));
  }

  // "Cancel" button of parts_bazar: clear everything after asking
  async function cancelForm() {
    const result = await confirm({ title: "Cancel?", text: "Are you sure to cancel?" });
    if (result.isConfirmed) {
      resetForm();
    }
  }

  // "Create Quotation" / "Update Quotation": same checks as parts_bazar beforeSend
  async function saveQuotation() {
    if (!header.quotation_date) {
      toast.error("Please Select Order Date!");
      return;
    }
    if (!header.store_id) {
      toast.error("Please Select Store!");
      return;
    }
    if (!header.customer_id) {
      toast.error("Please Select Customer!");
      return;
    }
    if (items.length === 0) {
      toast.error("Please add at least one Item!");
      return;
    }
    if (inputNumber(header.overall_discount) < 0) {
      toast.error("Overall discount can not be negative!");
      return;
    }
    if (totals.overallDiscount > grandTotal) {
      toast.error("Overall discount can not be greater than the total amount!");
      return;
    }
    if (inputNumber(header.vat_per) < 0 || inputNumber(header.vat_per) > 100) {
      toast.error("VAT (%) must be between 0 and 100!");
      return;
    }

    // only the fields the API needs from each grid row
    const payloadItems: QuotationPayload["items"] = [];
    for (const item of items) {
      payloadItems.push({
        product_id: item.product_id,
        location_id: item.location_id,
        qty: item.qty,
        sell_price: item.sell_price,
        discount: item.discount,
      });
    }

    const payload: QuotationPayload = {
      quotation_date: header.quotation_date,
      memo_no: header.memo_no || undefined,
      store_id: Number(header.store_id),
      customer_id: Number(header.customer_id),
      mobile_no: header.mobile_no || undefined,
      car_name: header.car_name || undefined,
      car_no: header.car_no || undefined,
      overall_discount: totals.overallDiscount,
      vat_per: totals.vatPer,
      items: payloadItems,
    };

    setSaving(true);
    setError("");
    try {
      let saved;
      if (editId) {
        saved = await saleQuotationService.updateQuotation(editId, payload);
        toast.success("Quotation updated successfully.");
      } else {
        saved = await saleQuotationService.createQuotation(payload);
        toast.success("Data saved successfully.");
        resetForm();
      }
      setSavedId(saved.id);
    } catch (err) {
      setError(apiErrorMessage(err, "Data not saved. Pleae solve the above errors."));
    } finally {
      setSaving(false);
    }
  }

  return {
    stores, locations, header, entry, items, error, saving, savedId, grandTotal, totals, partNumberRef, qtyRef,
    setHeaderField, setEntryField, setSavedId, changeDate, changeStore, changeLocation, changeCustomerText,
    selectCustomer, canSearchCustomer, canSearchProduct, changePartText, selectProduct, resetEntry, addItem,
    removeItem, cancelForm, saveQuotation,
  };
};
