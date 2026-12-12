export interface Product {
  id: number;
  sifra: string;
  slika_kod: string;
  image_filename: string;
  naziv_mk: string;
  naz_mat_original: string;
  prodcenad: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  data_flag: string;
  aktiven: number;
}

export interface SubSubCategoryNode {
  name: string;
  count: number;
}

export interface SubCategoryNode {
  name: string;
  count: number;
  children: SubSubCategoryNode[];
}

export interface MainCategoryNode {
  name: string;
  count: number;
  children: SubCategoryNode[];
}

export interface CategoriesResponse {
  total_products: number;
  categories: MainCategoryNode[];
}

export interface ProductsResponse {
  items: Product[];
  total: number;
  page: number;
  totalPages: number;
}

export type SortOption = '' | 'price_asc' | 'price_desc' | 'name_asc';

export interface CategorySelection {
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
}

export interface OrderItem {
  sifra: string;
  naziv_mk: string;
  qty: number;
  prodcenad: number;
}

export type OrderStatus = 'Ново' | 'Во обработка' | 'Испратено' | 'Завршено';

export interface OrderRecord {
  id: number;
  customer_name: string;
  phone: string;
  address: string;
  note: string;
  items_json: string;
  items: OrderItem[];
  total_mkd: number;
  status: OrderStatus;
  created_at: string;
}

export interface CreateOrderResponse {
  ok: true;
  orderId: number;
  total_mkd: number;
}
