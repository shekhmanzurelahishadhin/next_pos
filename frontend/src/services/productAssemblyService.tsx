import { api } from "@/lib/api";
import { removeEmpty } from "@/lib/options";
import { ProductHit } from "@/services/purchaseService";
import { TransferBarcodeHit } from "@/services/stockTransferService";

export const ASSEMBLY_TYPE = { ASSEMBLE: 1, DISASSEMBLE: 2 } as const;
export const ASSEMBLY_STATUS = { PENDING: 0, APPROVED: 1, REVERSED: 2 } as const;

// barcode autocomplete hit (same search as Stock Transfer) with its purchase price
export type AssemblyBarcodeHit = TransferBarcodeHit & { purchase_price: number };

export interface AssemblyPayload {
  type: number;
  entry_date: string;
  company_id: number;
  store_id: number;
  location_id: number;
  qty: number;
  remarks?: string;
  product_id?: number; // assemble: the product made
  barcode?: string; // disassemble: the barcode taken apart
  items: { barcode?: string; product_id?: number; qty: number; unit_price?: number }[];
}

// Manage page row: one entry
export interface AssemblyRow {
  id: number;
  type: number;
  entry_no: string;
  entry_date: string;
  barcode: string | null;
  qty: string;
  total_price: string;
  status: number;
  remarks: string | null;
  created_at: string;
  approved_at: string | null;
  product_name: string;
  part_number: string;
  created_by_name: string | null;
  approved_by_name: string | null;
  items: number;
}

// full entry from show(): header, its parts and the names around them
interface NamedRow { id: number; name: string }
interface ProductRef { id: number; name: string; part_number: string }

export interface AssemblyDetail {
  id: number;
  product_id: number;
  barcode: string | null;
  qty: string;
  unit_price: string;
  total_price: string;
  product: ProductRef | null;
  store: NamedRow | null;
  location: NamedRow | null;
}

export interface AssemblyEntry {
  id: number;
  type: number;
  entry_no: string;
  entry_date: string;
  company_id: number | null;
  product_id: number;
  barcode: string | null;
  store_id: number;
  location_id: number | null;
  qty: string;
  unit_price: string;
  total_price: string;
  remarks: string | null;
  status: number;
  reverse_remarks: string | null;
  details: AssemblyDetail[];
  product: ProductRef | null;
  store: NamedRow | null;
  location: NamedRow | null;
  company: { id: number; name: string; address: string | null } | null;
  created_by: NamedRow | null;
  approved_by: NamedRow | null;
  reversed_by: NamedRow | null;
}

const BASE = "/inventory/product-assemblies";

class ProductAssemblyService {
  async searchBarcodes(term: string, companyId: number): Promise<AssemblyBarcodeHit[]> {
    const res = await api.get(`${BASE}/search-barcodes`, { params: { term, company_id: companyId } });
    return res.data.data;
  }

  async searchProducts(term: string): Promise<ProductHit[]> {
    const res = await api.get(`${BASE}/search-products`, { params: { term } });
    return res.data.data;
  }

  async create(data: AssemblyPayload): Promise<{ id: number }> {
    const res = await api.post(BASE, data);
    return res.data.data;
  }

  async update(id: number, data: AssemblyPayload): Promise<{ id: number }> {
    const res = await api.put(`${BASE}/${id}`, data);
    return res.data.data;
  }

  async getRows(filters: Record<string, string | number> = {}) {
    const res = await api.get(BASE, { params: removeEmpty(filters) });
    return res.data.data as { data: AssemblyRow[]; total: number };
  }

  async getEntry(id: number): Promise<AssemblyEntry> {
    const res = await api.get(`${BASE}/${id}`);
    return res.data.data;
  }

  async approve(id: number) {
    await api.post(`${BASE}/${id}/approve`);
  }

  async reverse(id: number, remarks: string) {
    await api.post(`${BASE}/${id}/reverse`, { reverse_remarks: remarks });
  }

  async remove(id: number) {
    await api.delete(`${BASE}/${id}`);
  }
}

export const productAssemblyService = new ProductAssemblyService();
