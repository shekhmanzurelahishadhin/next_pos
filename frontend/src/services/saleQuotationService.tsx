import { api } from "@/lib/api";
import { removeEmpty } from "@/lib/options";
import { ProductHit } from "@/services/purchaseService";
import { CustomerHit } from "@/services/saleService";

type NumberText = number | string;

// One row of the quotation grid (same columns as parts_bazar)
export interface QuotationItem {
  product_id: number;
  product_name: string;
  part_number: string;
  unit?: string | null;
  location_id: number;
  location_name: string;
  stock: number;
  purchase_price: number;
  qty: number;
  sell_price: number;
  discount: number;
}

export interface QuotationPayload {
  quotation_date: string;
  memo_no?: string;
  store_id: number;
  customer_id: number;
  mobile_no?: string;
  car_name?: string;
  car_no?: string;
  overall_discount?: number;
  vat_per?: number;
  items: { product_id: number; location_id: number; qty: number; sell_price: number; discount: number }[];
}

// One saved line of a quotation (GET /sales/sale-quotations/{id})
export interface QuotationViewDetail {
  id: number;
  product_id: number;
  product?: { name: string; part_number: string } | null;
  location_id: number | null;
  location?: { name: string } | null;
  unit?: string | null;
  qty: NumberText;
  purchase_price: NumberText;
  sell_price: NumberText;
  discount: NumberText;
  total_amount: NumberText;
}

// One saved quotation with its lines
export interface QuotationView {
  id: number;
  quotation_no: string;
  quotation_date: string;
  memo_no?: string | null;
  company_id: number;
  company?: { name: string; address?: string | null; phone?: string | null; email?: string | null } | null;
  store_id: number;
  store?: { name: string } | null;
  customer_id: number;
  customer?: { name: string; phone?: string | null; address?: string | null } | null;
  mobile_no?: string | null;
  car_name?: string | null;
  car_no?: string | null;
  grand_total: NumberText;
  overall_discount: NumberText;
  total_with_overall_discount: NumberText;
  vat_per: NumberText;
  vat_amount: NumberText;
  grand_total_with_vat: NumberText;
  created_by?: { name: string } | null;
  details: QuotationViewDetail[];
}

// Manage row: one product line with its quotation header
export interface QuotationRow {
  id: number;
  sale_quotation_id: number;
  quotation_no: string;
  quotation_date: string;
  memo_no?: string | null;
  car_no?: string | null;
  company_name?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  store_name?: string | null;
  location_name?: string | null;
  product_name: string;
  part_number: string;
  qty: string;
  sell_price: string;
  discount: string;
  total_amount: string;
  grand_total_with_vat: string;
}

const BASE = "/sales/sale-quotations";

class SaleQuotationService {
  async searchCustomers(term: string): Promise<CustomerHit[]> {
    const res = await api.get(`${BASE}/search-customers`, { params: { term } });
    return res.data.data;
  }

  async searchProducts(term: string, storeId: number, locationId: number): Promise<ProductHit[]> {
    const res = await api.get(`${BASE}/search-products`, { params: { term, store_id: storeId, location_id: locationId } });
    return res.data.data;
  }

  async getQuotations(filters: Record<string, string | number> = {}) {
    const res = await api.get(BASE, { params: removeEmpty(filters) });
    return res.data.data as { data: QuotationRow[]; total: number };
  }

  async getQuotation(id: number): Promise<QuotationView> {
    const res = await api.get(`${BASE}/${id}`);
    return res.data.data;
  }

  async createQuotation(data: QuotationPayload): Promise<{ id: number; quotation_no: string }> {
    const res = await api.post(BASE, data);
    return res.data.data;
  }

  async updateQuotation(id: number, data: QuotationPayload): Promise<{ id: number; quotation_no: string }> {
    const res = await api.put(`${BASE}/${id}`, data);
    return res.data.data;
  }

  async deleteQuotation(id: number) {
    await api.delete(`${BASE}/${id}`);
  }
}

export const saleQuotationService = new SaleQuotationService();
