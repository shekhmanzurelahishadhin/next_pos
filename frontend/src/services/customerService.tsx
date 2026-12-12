import { api } from "@/lib/api";
import { removeEmpty } from "@/lib/options";

export interface Customer {
    id: number;
    name: string;
    slug: string;
    code: string;
    email: string;
    phone: string;
    address: string;
    status: string;
    opening_balance_type: number; // 1 = debit, 2 = credit
    opening_balance: number; // amount
    opening_type: string; // for example 'debit' or 'credit'
    fax?: string;
    website?: string;
    car_name?: string;
    car_no?: string;
    customer_type_id?: number | null;
    customer_type_name?: string;
    store_id?: number | null;
    store_name?: string;
    credit_limit?: number;
    created_at?: string;
    updated_at?: string;
    deleted_at?: string;
}

export interface PaginatedResponse<T> {
    data: T[];
    total: number;
    current_page: number;
    per_page: number;
    total_pages?: number;
}

// what the Customer form sends on save
export interface CustomerSaveData {
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  opening_balance_type?: number;
  opening_balance?: number;
  customer_type_id?: number | null;
  store_id?: number | null;
  credit_limit?: number | null;
  car_name?: string;
  car_no?: string;
  fax?: string;
  website?: string;
  status?: number;
}

// the form sends FormData when a file is attached
export type CustomerSaveDataOrFile = CustomerSaveData | FormData;

export interface CustomerFilters {
    page?: number;
    per_page?: number;
    name?: string;
    slug?: string;
    code?: string;
    email?: string;
    phone?: string;
    address?: string;
    opening_balance_type?: number;
    opening_balance?: number;
    status?: string;
    created_at?: string;
    updated_at?: string;
}

class CustomerService {
    async getCustomers(filters: CustomerFilters = {}): Promise<PaginatedResponse<Customer>> {
        // only the filled filters go to the API
        const response = await api.get('/sales/customers', { params: removeEmpty({ ...filters }) });
        return response.data.data;
    }

    async createCustomer(data: CustomerSaveDataOrFile): Promise<Customer> {
        const response = await api.post('/sales/customers', data);
        return response.data.data;
    }

    async updateCustomer(id: number, data: CustomerSaveDataOrFile): Promise<Customer> {
        const response = await api.put(`/sales/customers/${id}`, data);
        return response.data.data;
    }

    async softDeleteCustomer(id: number): Promise<void> {
        await api.post(`/sales/customers/trash/${id}`);
    }

    async forceDeleteCustomer(id: number): Promise<void> {
        await api.delete(`/sales/customers/${id}`);
    }

    async restoreCustomer(id: number): Promise<void> {
        await api.post(`/sales/customers/restore/${id}`);
    }
}

export const customerService = new CustomerService();