// Small shapes that many print / view modals share.
// Money and qty come from MySQL decimals, so they can arrive as text: show them with Number(...).

export type NumberText = string | number;

export interface NamedRef {
  id?: number;
  name: string;
}

export interface CompanyRef {
  id?: number;
  name: string;
  address?: string | null;
  phone?: string | null;
}

export interface ProductRef {
  id?: number;
  name: string;
  part_number?: string | null;
}

export interface CustomerRef {
  id?: number;
  name: string;
  phone?: string | null;
  address?: string | null;
}
