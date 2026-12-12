"use client";
// Assemble Entry / Disassemble Entry, like erp assembleProduct/create and productDisassembly/create in one form:
// Assemble    = pick the product to make, add the part barcodes it uses
// Disassemble = pick the barcode to take apart, add its parts with their prices (they must add up to its cost)
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "react-toastify";
import PageBreadcrumb from "@/components/common/PageBreadCrumb";
import Label from "@/components/form/Label";
import ReactSelect from "@/components/form/ReactSelect";
import DatePicker from "@/components/form/date-picker";
import Autocomplete from "@/components/form/Autocomplete";
import Button from "@/components/ui/button/Button";
import { FiPlus, FiTrash } from "@/icons/index";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { apiErrorMessage, blurOnWheel, loadOptions, Option, today } from "@/lib/options";
import { ProductHit } from "@/services/purchaseService";
import { ASSEMBLY_STATUS, ASSEMBLY_TYPE, AssemblyBarcodeHit, AssemblyPayload, productAssemblyService } from "@/services/productAssemblyService";
import { ProductAssemblyViewModal } from "./ProductAssemblyView";

type StoreOption = Option & { company_id: number | null };

const inputClass =
  "h-9 w-full rounded-md border border-gray-300 bg-transparent px-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";
const readOnlyClass =
  "h-9 w-full truncate rounded-md border border-gray-200 bg-gray-100 px-2.5 text-sm leading-9 text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300";
const headCell = "px-1 pb-1.5 font-medium";
const gridHeadCell = "px-2 py-2 font-medium";
const gridCell = "px-2 py-1.5";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-theme-xs dark:border-gray-800 dark:bg-white/[0.03]">
      <h3 className="border-b border-gray-100 px-4 py-2.5 text-sm font-semibold text-gray-800 dark:border-gray-800 dark:text-white/90">{title}</h3>
      <div className="p-4">{children}</div>
    </div>
  );
}

function money(value: number): number {
  return Math.round(value * 100) / 100;
}

function isPositive(value: string): boolean {
  const number = Number(value);
  if (isNaN(number)) {
    return false;
  }
  return number > 0;
}

// one line of the grid; assemble lines have a barcode, disassemble lines a product and a price
interface PartItem {
  barcode: string;
  product_id: number;
  product_name: string;
  part_number: string;
  place: string;
  stock: number | null;
  unit_price: number;
  qty: number;
}

// the "Product Information" row above the grid
interface PartEntry {
  text: string;
  barcodeHit: AssemblyBarcodeHit | null;
  productHit: ProductHit | null;
  qty: string;
  unit_price: string;
}

function emptyPart(): PartEntry {
  return { text: "", barcodeHit: null, productHit: null, qty: "", unit_price: "" };
}

// the product being made (assemble) or the barcode being taken apart (disassemble)
interface MainProduct {
  product_id: number;
  product_name: string;
  part_number: string;
  barcode: string;
  place: string;
  stock: number | null;
  unit_price: number;
}

function placeName(storeName?: string | null, locationName?: string | null): string {
  let place = storeName ?? "";
  if (locationName) {
    place = `${place} / ${locationName}`;
  }
  return place;
}

export default function ProductAssemblyForm({ type }: { type: number }) {
  const router = useRouter();
  const isAssemble = type === ASSEMBLY_TYPE.ASSEMBLE;
  const pageTitle = isAssemble ? "Assemble Entry" : "Disassemble Entry";
  const managePath = isAssemble ? "/inventory/assemble-manage" : "/inventory/disassemble-manage";

  // ?id=12 opens entry 12 to edit
  const idInUrl = Number(useSearchParams().get("id"));
  const editId = idInUrl > 0 ? idInUrl : null;

  const [companies, setCompanies] = useState<Option[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [entryDate, setEntryDate] = useState(today());
  const [companyId, setCompanyId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [remarks, setRemarks] = useState("");
  const [mainText, setMainText] = useState("");
  const [main, setMain] = useState<MainProduct | null>(null);
  const [mainQty, setMainQty] = useState("1");
  const [part, setPart] = useState<PartEntry>(emptyPart());
  const [items, setItems] = useState<PartItem[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<number | null>(null);
  const partRef = useRef<HTMLInputElement>(null);

  const changeDate = useCallback((_dates: Date[], dateStr: string) => setEntryDate(dateStr), []);

  useEffect(() => {
    document.title = `${editId ? "Edit " + pageTitle : pageTitle} | Multibrand POS`;

    loadOptions("/configure/companies")
      .then((list) => {
        setCompanies(list);
        if (!editId && list.length === 1) {
          setCompanyId(list[0].value);
        }
      })
      .catch(() => toast.error("Failed to load companies"));

    loadStores().catch(() => toast.error("Failed to load stores"));
  }, [editId, pageTitle]);

  async function loadStores() {
    const res = await api.get("/configure/stores", { params: { status: 1 } });
    const list: StoreOption[] = [];
    for (const store of res.data.data.data) {
      list.push({ value: String(store.id), label: store.name, company_id: store.company_id });
    }
    setStores(list);
  }

  function loadLocations(newStoreId: string) {
    setLocations([]);
    if (!newStoreId) {
      return;
    }
    loadOptions("/configure/locations", { store_id: newStoreId })
      .then(setLocations)
      .catch(() => toast.error("Failed to load locations"));
  }

  function changeStore(newStoreId: string) {
    setStoreId(newStoreId);
    setLocationId("");
    loadLocations(newStoreId);
  }

  // Edit: fill the form from the pending entry
  useEffect(() => {
    if (!editId) {
      return;
    }
    fillFromEntry(editId).catch(() => toast.error("Failed to load entry"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  async function fillFromEntry(entryId: number) {
    const entry = await productAssemblyService.getEntry(entryId);

    if (entry.type !== type || entry.status !== ASSEMBLY_STATUS.PENDING) {
      toast.error("Already Approved can not update!");
      router.replace(managePath);
      return;
    }

    setEntryDate(String(entry.entry_date).slice(0, 10));
    setCompanyId(String(entry.company_id ?? ""));
    setStoreId(String(entry.store_id));
    loadLocations(String(entry.store_id));
    setLocationId(String(entry.location_id ?? ""));
    setRemarks(entry.remarks ?? "");
    setMainQty(String(Number(entry.qty)));
    setMain({
      product_id: entry.product_id,
      product_name: entry.product ? entry.product.name : "",
      part_number: entry.product ? entry.product.part_number : "",
      barcode: entry.barcode ?? "",
      place: "",
      stock: null,
      unit_price: Number(entry.unit_price),
    });
    if (isAssemble) {
      setMainText(entry.product ? entry.product.part_number : "");
    } else {
      setMainText(entry.barcode ?? "");
    }

    const savedItems: PartItem[] = [];
    for (const detail of entry.details) {
      savedItems.push({
        barcode: detail.barcode ?? "",
        product_id: detail.product_id,
        product_name: detail.product ? detail.product.name : "",
        part_number: detail.product ? detail.product.part_number : "",
        place: placeName(detail.store?.name, detail.location?.name),
        stock: null,
        unit_price: Number(detail.unit_price),
        qty: Number(detail.qty),
      });
    }
    setItems(savedItems);
  }

  // stores of the picked company (a store with no company belongs to every company)
  const companyStores: StoreOption[] = [];
  for (const store of stores) {
    if (!companyId || !store.company_id || String(store.company_id) === companyId) {
      companyStores.push(store);
    }
  }

  function canSearchBarcode() {
    if (!companyId) {
      toast.warn("Please Select Company First!");
      return false;
    }
    return true;
  }

  // ---- the main product ----

  function changeMainText(text: string) {
    setMainText(text);
    setMain(null);
  }

  function selectMainProduct(product: ProductHit) {
    setMainText(product.part_number);
    setMain({
      product_id: product.id,
      product_name: product.name,
      part_number: product.part_number,
      barcode: "",
      place: "",
      stock: null,
      unit_price: 0,
    });
  }

  function selectMainBarcode(hit: AssemblyBarcodeHit) {
    setMainText(hit.barcode);
    setMain({
      product_id: hit.product_id,
      product_name: hit.product_name,
      part_number: hit.part_number,
      barcode: hit.barcode,
      place: placeName(hit.store_name, hit.location_name),
      stock: hit.stock,
      unit_price: Number(hit.purchase_price),
    });
    // the parts go to the same place by default
    if (!storeId) {
      setStoreId(String(hit.store_id));
      loadLocations(String(hit.store_id));
      setLocationId(hit.location_id ? String(hit.location_id) : "");
    }
  }

  function changeMainQty(value: string) {
    if (!isAssemble && main && main.stock !== null && Number(value) > main.stock) {
      toast.error("Qty is greater than stock qty!");
      setMainQty("");
      return;
    }
    setMainQty(value);
  }

  // ---- totals ----

  let partsTotal = 0;
  for (const item of items) {
    partsTotal = partsTotal + money(item.qty * item.unit_price);
  }
  partsTotal = money(partsTotal);

  let mainTotal = 0;
  if (isAssemble) {
    mainTotal = partsTotal;
  } else if (main && isPositive(mainQty)) {
    mainTotal = money(Number(mainQty) * main.unit_price);
  }
  const remaining = money(mainTotal - partsTotal);

  let madeUnitPrice = 0;
  if (isAssemble && isPositive(mainQty)) {
    madeUnitPrice = money(partsTotal / Number(mainQty));
  }

  // ---- the part row ----

  function changePartText(text: string) {
    setPart((old) => ({ ...old, text: text, barcodeHit: null, productHit: null }));
  }

  function selectPartBarcode(hit: AssemblyBarcodeHit) {
    setPart((old) => ({ ...old, text: hit.barcode, barcodeHit: hit }));
  }

  function selectPartProduct(product: ProductHit) {
    setPart((old) => ({ ...old, text: product.part_number, productHit: product }));
  }

  function changePartQty(value: string) {
    if (part.barcodeHit && Number(value) > part.barcodeHit.stock) {
      toast.error("Qty is greater than stock qty!");
      setPart((old) => ({ ...old, qty: "" }));
      return;
    }
    setPart((old) => ({ ...old, qty: value }));
  }

  // the price that makes the parts add up to the product cost
  function fillRemainingPrice() {
    if (!isPositive(part.qty)) {
      toast.warn("Please Enter Qty first");
      return;
    }
    if (remaining <= 0) {
      toast.warn("Nothing remaining to share");
      return;
    }
    setPart((old) => ({ ...old, unit_price: String(money(remaining / Number(old.qty))) }));
  }

  function addOnEnter(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      addItem();
    }
  }

  function addItem() {
    let newItem: PartItem;

    if (isAssemble) {
      const hit = part.barcodeHit;
      if (!hit) {
        setError("Please Enter Barcode");
        return;
      }
      for (const item of items) {
        if (item.barcode === hit.barcode) {
          toast.error("Sorry! This Barcode is already added.");
          return;
        }
      }
      if (main && hit.product_id === main.product_id) {
        setError("A part can not be the product being assembled.");
        return;
      }
      if (!isPositive(part.qty)) {
        setError("Please Enter Qty");
        return;
      }
      newItem = {
        barcode: hit.barcode,
        product_id: hit.product_id,
        product_name: hit.product_name,
        part_number: hit.part_number,
        place: placeName(hit.store_name, hit.location_name),
        stock: hit.stock,
        unit_price: Number(hit.purchase_price),
        qty: Number(part.qty),
      };
    } else {
      const product = part.productHit;
      if (!product) {
        setError("Please Select Product");
        return;
      }
      if (main && product.id === main.product_id) {
        setError("A part can not be the product being disassembled.");
        return;
      }
      if (!isPositive(part.qty)) {
        setError("Please Enter Qty");
        return;
      }
      if (part.unit_price === "" || isNaN(Number(part.unit_price)) || Number(part.unit_price) < 0) {
        setError("Please Enter Price");
        return;
      }
      newItem = {
        barcode: "",
        product_id: product.id,
        product_name: product.name,
        part_number: product.part_number,
        place: "",
        stock: null,
        unit_price: Number(part.unit_price),
        qty: Number(part.qty),
      };
    }

    setItems([...items, newItem]);
    setError("");
    setPart(emptyPart());
    setTimeout(() => {
      if (partRef.current) {
        partRef.current.focus();
      }
    }, 0);
  }

  // disassemble: a price can be fixed in the grid
  function changeItemPrice(index: number, value: string) {
    const newItems: PartItem[] = [];
    for (let i = 0; i < items.length; i++) {
      if (i === index) {
        let price = Number(value);
        if (isNaN(price) || price < 0) {
          price = 0;
        }
        newItems.push({ ...items[i], unit_price: price });
      } else {
        newItems.push(items[i]);
      }
    }
    setItems(newItems);
  }

  function removeItem(index: number) {
    const newItems: PartItem[] = [];
    for (let i = 0; i < items.length; i++) {
      if (i !== index) {
        newItems.push(items[i]);
      }
    }
    setItems(newItems);
  }

  // ---- save ----

  function formError(): string {
    if (!entryDate) {
      return "Please Select Date";
    }
    if (!companyId) {
      return "Please Select Company First!";
    }
    if (!main) {
      return isAssemble ? "Please Select Product" : "Please Select Barcode";
    }
    if (!isPositive(mainQty)) {
      return "Please Enter Qty";
    }
    if (!storeId) {
      return "Please Select Store";
    }
    if (!locationId) {
      return "Please Select Location";
    }
    if (items.length === 0) {
      return "Sorry! No Data in Grid.";
    }
    if (!isAssemble && remaining !== 0) {
      return `Total price of the parts (${formatMoney(partsTotal)}) must be equal to the product price (${formatMoney(mainTotal)}).`;
    }
    return "";
  }

  async function save() {
    const message = formError();
    if (message) {
      setError(message);
      return;
    }
    if (!main) {
      return;
    }

    const payloadItems = [];
    for (const item of items) {
      if (isAssemble) {
        payloadItems.push({ barcode: item.barcode, qty: item.qty });
      } else {
        payloadItems.push({ product_id: item.product_id, qty: item.qty, unit_price: item.unit_price });
      }
    }
    const payload: AssemblyPayload = {
      type: type,
      entry_date: entryDate,
      company_id: Number(companyId),
      store_id: Number(storeId),
      location_id: Number(locationId),
      qty: Number(mainQty),
      remarks: remarks || undefined,
      items: payloadItems,
    };
    if (isAssemble) {
      payload.product_id = main.product_id;
    } else {
      payload.barcode = main.barcode;
    }

    setSaving(true);
    setError("");
    try {
      let saved;
      if (editId) {
        saved = await productAssemblyService.update(editId, payload);
        toast.success("Updated Successfully.");
      } else {
        saved = await productAssemblyService.create(payload);
        toast.success("Saved Successfully.");
        setItems([]);
        setPart(emptyPart());
        setMain(null);
        setMainText("");
        setMainQty("1");
        setRemarks("");
      }
      setSavedId(saved.id);
    } catch (err) {
      setError(apiErrorMessage(err, "Data not saved. Please solve the above errors!"));
    } finally {
      setSaving(false);
    }
  }

  function closeView() {
    setSavedId(null);
    if (editId) {
      router.push(managePath);
    }
  }

  let saveLabel = editId ? "Update" : "Save";
  if (saving) {
    saveLabel = "Saving...";
  }

  const partBarcode = part.barcodeHit;
  const partProduct = part.productHit;
  let partProductName = "";
  if (partBarcode) {
    partProductName = partBarcode.product_name;
  }
  if (partProduct) {
    partProductName = partProduct.name;
  }

  // unit price box of the main product: made price (assemble) or the barcode price (disassemble)
  let mainUnitPrice = "";
  if (isAssemble) {
    mainUnitPrice = formatMoney(madeUnitPrice);
  } else if (main) {
    mainUnitPrice = formatMoney(main.unit_price);
  }
  let partLineTotal = 0;
  if (partBarcode && isPositive(part.qty)) {
    partLineTotal = money(Number(part.qty) * Number(partBarcode.purchase_price));
  }
  if (!isAssemble && isPositive(part.qty) && part.unit_price !== "") {
    partLineTotal = money(Number(part.qty) * Number(part.unit_price));
  }

  return (
    <div>
      <PageBreadcrumb items={[{ title: "Inventory" }, { title: editId ? "Edit " + pageTitle : pageTitle }]} />

      <div className="space-y-4">
        <Section title={isAssemble ? "Assemble" : "Disassemble"}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <Label required>Date</Label>
              <DatePicker id="entry_date" defaultDate={entryDate} onChange={changeDate} placeholder="Select date" />
            </div>
            <div>
              <Label required>Company</Label>
              {/* locked once a barcode is picked, the barcodes belong to the company */}
              <ReactSelect
                options={companies}
                placeholder="Select"
                value={companyId}
                isDisabled={items.length > 0 || (!isAssemble && !!main)}
                onChange={(value) => setCompanyId(value ? String(value) : "")}
              />
            </div>
            <div>
              <Label>Remarks</Label>
              <input type="text" value={remarks} maxLength={255} onChange={(e) => setRemarks(e.target.value)} className={inputClass} />
            </div>
          </div>
        </Section>

        <Section title={isAssemble ? "Product To Make" : "Product To Take Apart"}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-3">
              <Label required>{isAssemble ? "Part Number" : "Barcode"}</Label>
              {isAssemble ? (
                <Autocomplete
                  value={mainText}
                  onChange={changeMainText}
                  search={(term) => productAssemblyService.searchProducts(term)}
                  onSelect={selectMainProduct}
                  placeholder="Type part number"
                  renderItem={(product) => (
                    <div>
                      <div className="font-medium">{product.part_number}</div>
                      <div className="text-xs text-gray-500">{product.name}</div>
                    </div>
                  )}
                />
              ) : (
                <Autocomplete
                  value={mainText}
                  onChange={changeMainText}
                  canSearch={canSearchBarcode}
                  search={(term) => productAssemblyService.searchBarcodes(term, Number(companyId))}
                  onSelect={selectMainBarcode}
                  placeholder="Type barcode"
                  renderItem={(hit) => (
                    <div>
                      <div className="font-mono font-medium">{hit.barcode}</div>
                      <div className="text-xs text-gray-500">
                        {hit.product_name} · {hit.store_name} / {hit.location_name} · Stock {hit.stock}
                      </div>
                    </div>
                  )}
                />
              )}
            </div>
            <div className={isAssemble ? "md:col-span-4" : "md:col-span-3"}>
              <Label>Product Name</Label>
              <div className={readOnlyClass} title={main ? main.product_name : ""}>{main ? main.product_name : ""}</div>
            </div>
            {!isAssemble && (
              <div className="md:col-span-1">
                <Label>Stock</Label>
                <div className={`${readOnlyClass} text-right`}>{main && main.stock !== null ? main.stock : ""}</div>
              </div>
            )}
            <div className="md:col-span-1">
              <Label required>Qty</Label>
              <input
                type="number"
                min="0"
                step="any"
                value={mainQty}
                onChange={(e) => changeMainQty(e.target.value)}
                onWheel={blurOnWheel}
                className={`${inputClass} text-right`}
              />
            </div>
            <div className="md:col-span-2">
              <Label>Unit Price</Label>
              <div className={`${readOnlyClass} text-right`}>
                {mainUnitPrice}
              </div>
            </div>
            <div className="md:col-span-2">
              <Label>Total</Label>
              <div className={`${readOnlyClass} text-right font-semibold`}>{formatMoney(mainTotal)}</div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <Label required>{isAssemble ? "Stock In To Store" : "Parts Go To Store"}</Label>
              <ReactSelect options={companyStores} placeholder="Select" value={storeId} onChange={(value) => changeStore(value ? String(value) : "")} />
            </div>
            <div>
              <Label required>Location</Label>
              <ReactSelect options={locations} placeholder="Select" value={locationId} onChange={(value) => setLocationId(value ? String(value) : "")} />
            </div>
            {!isAssemble && main && main.place && (
              <div>
                <Label>Now At</Label>
                <div className={readOnlyClass}>{main.place}</div>
              </div>
            )}
          </div>
          {isAssemble && (
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              The made product gets a new barcode on approve. Its price is the cost of the parts used, divided by the qty.
            </p>
          )}
        </Section>

        {error && (
          <div className="rounded-md border border-error-200 bg-error-50 px-4 py-2 text-sm font-medium text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
            {error}
          </div>
        )}

        <Section title={isAssemble ? "Parts Used" : "Parts Taken Out"}>
          <div className="custom-scrollbar overflow-x-auto pb-1">
            <table className="w-full min-w-[900px] table-fixed text-[13px]">
              <thead>
                <tr className="text-left text-xs font-medium text-gray-500 dark:text-gray-400">
                  <th className={`${headCell} w-[160px]`}>{isAssemble ? "Barcode *" : "Part Number *"}</th>
                  <th className={headCell}>Product Name</th>
                  {isAssemble && <th className={`${headCell} w-[150px]`}>Store / Location</th>}
                  {isAssemble && <th className={`${headCell} w-[65px]`}>Stock</th>}
                  <th className={`${headCell} w-[80px]`}>Qty *</th>
                  <th className={`${headCell} ${isAssemble ? "w-[100px]" : "w-[170px]"}`}>Unit Price{isAssemble ? "" : " *"}</th>
                  <th className={`${headCell} w-[100px]`}>Total</th>
                  <th className={`${headCell} w-[70px]`}></th>
                </tr>
              </thead>
              <tbody>
                <tr className="align-top">
                  <td className="px-1">
                    {isAssemble ? (
                      <Autocomplete
                        inputRef={partRef}
                        value={part.text}
                        onChange={changePartText}
                        canSearch={canSearchBarcode}
                        search={(term) => productAssemblyService.searchBarcodes(term, Number(companyId))}
                        onSelect={selectPartBarcode}
                        placeholder="Barcode"
                        renderItem={(hit) => (
                          <div>
                            <div className="font-mono font-medium">{hit.barcode}</div>
                            <div className="text-xs text-gray-500">
                              {hit.product_name} · {hit.store_name} / {hit.location_name} · Stock {hit.stock}
                            </div>
                          </div>
                        )}
                      />
                    ) : (
                      <Autocomplete
                        inputRef={partRef}
                        value={part.text}
                        onChange={changePartText}
                        search={(term) => productAssemblyService.searchProducts(term)}
                        onSelect={selectPartProduct}
                        placeholder="Part number"
                        renderItem={(product) => (
                          <div>
                            <div className="font-medium">{product.part_number}</div>
                            <div className="text-xs text-gray-500">{product.name}</div>
                          </div>
                        )}
                      />
                    )}
                  </td>
                  <td className="px-1"><div className={readOnlyClass} title={partProductName}>{partProductName}</div></td>
                  {isAssemble && (
                    <td className="px-1">
                      <div className={readOnlyClass}>{partBarcode ? placeName(partBarcode.store_name, partBarcode.location_name) : ""}</div>
                    </td>
                  )}
                  {isAssemble && <td className="px-1"><div className={`${readOnlyClass} text-right`}>{partBarcode ? partBarcode.stock : ""}</div></td>}
                  <td className="px-1">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={part.qty}
                      placeholder="Qty"
                      onChange={(e) => changePartQty(e.target.value)}
                      onKeyDown={addOnEnter}
                      onWheel={blurOnWheel}
                      className={`${inputClass} text-right`}
                    />
                  </td>
                  <td className="px-1">
                    {isAssemble ? (
                      <div className={`${readOnlyClass} text-right`}>{partBarcode ? formatMoney(partBarcode.purchase_price) : ""}</div>
                    ) : (
                      <div className="flex gap-1">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={part.unit_price}
                          placeholder="Price"
                          onChange={(e) => setPart((old) => ({ ...old, unit_price: e.target.value }))}
                          onKeyDown={addOnEnter}
                          onWheel={blurOnWheel}
                          className={`${inputClass} text-right`}
                        />
                        <button
                          type="button"
                          title="Price = remaining amount / qty"
                          onClick={fillRemainingPrice}
                          className="h-9 shrink-0 rounded-md border border-gray-300 px-2 text-xs text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5"
                        >
                          Rest
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-1"><div className={`${readOnlyClass} text-right`}>{partLineTotal ? formatMoney(partLineTotal) : ""}</div></td>
                  <td className="px-1">
                    <Button type="button" size="sm" onClick={addItem} className="h-9 w-full px-2">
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
            <table className="w-full min-w-[900px] text-[13px]">
              <thead className="sticky top-0 bg-gray-50 dark:bg-gray-800">
                <tr className="text-left text-xs text-gray-500 dark:text-gray-400">
                  <th className={gridHeadCell}>SL</th>
                  {isAssemble && <th className={gridHeadCell}>Barcode</th>}
                  <th className={gridHeadCell}>Product Name</th>
                  <th className={gridHeadCell}>Part Number</th>
                  {isAssemble && <th className={gridHeadCell}>Store / Location</th>}
                  <th className={`${gridHeadCell} text-right`}>Qty</th>
                  <th className={`${gridHeadCell} text-right`}>Unit Price</th>
                  <th className={`${gridHeadCell} text-right`}>Total</th>
                  <th className={gridHeadCell}>Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-white/[0.05]">
                {items.length === 0 && (
                  <tr>
                    <td colSpan={isAssemble ? 9 : 7} className="py-6 text-center text-gray-400">No part added yet</td>
                  </tr>
                )}
                {items.map((item, index) => (
                  <tr key={`${item.barcode}-${item.product_id}-${index}`} className="text-gray-700 dark:text-gray-300">
                    <td className={gridCell}>{index + 1}</td>
                    {isAssemble && <td className={`${gridCell} font-mono text-xs font-medium`}>{item.barcode}</td>}
                    <td className={gridCell}>{item.product_name}</td>
                    <td className={gridCell}>{item.part_number}</td>
                    {isAssemble && <td className={gridCell}>{item.place}</td>}
                    <td className={`${gridCell} text-right font-semibold`}>{item.qty}</td>
                    <td className={`${gridCell} text-right`}>
                      {isAssemble ? (
                        formatMoney(item.unit_price)
                      ) : (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.unit_price}
                          onChange={(e) => changeItemPrice(index, e.target.value)}
                          onWheel={blurOnWheel}
                          className="ml-auto h-8 w-28 rounded-md border border-gray-300 bg-transparent px-2.5 text-right text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                        />
                      )}
                    </td>
                    <td className={`${gridCell} text-right`}>{formatMoney(money(item.qty * item.unit_price))}</td>
                    <td className={gridCell}>
                      <button
                        type="button"
                        title="Remove"
                        onClick={() => removeItem(index)}
                        className="rounded p-1.5 text-error-500 hover:bg-error-50 dark:hover:bg-error-500/10"
                      >
                        <FiTrash size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {items.length > 0 && (
                <tfoot>
                  <tr className="border-t border-gray-200 font-semibold text-gray-800 dark:border-gray-700 dark:text-white/90">
                    <td colSpan={isAssemble ? 7 : 5} className={`${gridCell} text-right`}>Parts Total</td>
                    <td className={`${gridCell} text-right`}>{formatMoney(partsTotal)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {!isAssemble && main && (
            <div className="mt-3 flex flex-wrap justify-end gap-6 text-sm">
              <span className="text-gray-500 dark:text-gray-400">Product Price: <b className="text-gray-800 dark:text-white/90">{formatMoney(mainTotal)}</b></span>
              <span className="text-gray-500 dark:text-gray-400">Parts Total: <b className="text-gray-800 dark:text-white/90">{formatMoney(partsTotal)}</b></span>
              <span className={remaining === 0 ? "font-semibold text-success-600" : "font-semibold text-error-600"}>
                {remaining === 0 ? "Matched" : `Remaining: ${formatMoney(remaining)}`}
              </span>
            </div>
          )}
        </Section>

        <div className="flex justify-start">
          <Button type="button" onClick={save} disabled={saving}>
            {saveLabel}
          </Button>
        </div>
      </div>

      <ProductAssemblyViewModal entryId={savedId} onClose={closeView} />
    </div>
  );
}
