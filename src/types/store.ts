export interface Product {
  id: number;
  parent_sku?: string;
  parent_naziv?: string;
  ima_varijanti?: number;
  broj_varijanti?: number;
  varijanta_tip?: string;
  varijanta_vrednost?: string;
  sifra: string;
  slika_kod: string;
  fallback_slika_kod?: string;
  image_filename: string;
  naziv_mk: string;
  naz_mat_original: string;
  prodcenad: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  data_flag: string;
  aktiven: number;
  opis_mk?: string;
  image_status?: 'verified' | 'uncertain' | 'universal' | 'missing' | string;
  img_v?: number;
  custom_image_at?: string;
  fallback_custom_image_at?: string;
}

export interface ProductVariant {
  id: number;
  sifra: string;
  slika_kod: string;
  fallback_slika_kod?: string;
  image_filename: string;
  varijanta_vrednost: string;
  naziv_mk: string;
  prodcenad: number;
  opis_mk?: string;
  image_status?: string;
  img_v?: number;
  custom_image_at?: string;
}

export interface GroupedProduct {
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  varijanta_tip: string;
  min_price: number;
  max_price: number;
  default_sifra: string;
  default_slika_kod: string;
  primary_slika_kod?: string;
  primary_img_v?: number;
  primary_custom_image_at?: string;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  opis_mk?: string;
  variants: ProductVariant[];
}

export function variantToProduct(
  group: GroupedProduct,
  variant: ProductVariant
): Product {
  return {
    id: variant.id,
    parent_sku: group.parent_sku,
    parent_naziv: group.parent_naziv,
    ima_varijanti: group.ima_varijanti,
    broj_varijanti: group.broj_varijanti,
    varijanta_tip: group.varijanta_tip,
    varijanta_vrednost: variant.varijanta_vrednost,
    sifra: variant.sifra,
    slika_kod: variant.slika_kod,
    fallback_slika_kod: group.primary_slika_kod || group.default_slika_kod,
    image_filename: variant.image_filename,
    naziv_mk: variant.naziv_mk,
    naz_mat_original: '',
    prodcenad: variant.prodcenad,
    kategorija: group.kategorija,
    podkategorija: group.podkategorija,
    pod_podkategorija: group.pod_podkategorija,
    data_flag: '',
    aktiven: 1,
    opis_mk: variant.opis_mk || group.opis_mk,
    image_status: variant.image_status,
    img_v: variant.img_v,
    custom_image_at:
      variant.custom_image_at || (variant.img_v && variant.img_v > 0 ? String(variant.img_v) : undefined),
    fallback_custom_image_at:
      group.primary_custom_image_at ||
      (group.primary_img_v && group.primary_img_v > 0 ? String(group.primary_img_v) : undefined),
  };
}

export interface SubSubCategoryNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
}

export interface SubCategoryNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
  children: SubSubCategoryNode[];
}

export interface MainCategoryNode {
  name: string;
  article_count: number;
  sku_count: number;
  count: number;
  children: SubCategoryNode[];
}

export interface CategoriesResponse {
  total_parent_articles: number;
  total_skus: number;
  total_products: number;
  categories: MainCategoryNode[];
}

export interface ProductsResponse {
  items: GroupedProduct[];
  total: number;
  page: number;
  totalPages: number;
}

export interface AdminProductsResponse {
  ok: true;
  items: Product[];
  total: number;
  page: number;
  totalPages: number;
}

export interface SearchSuggestionItem {
  parent_sku: string;
  parent_naziv: string;
  ima_varijanti: number;
  broj_varijanti: number;
  default_sifra: string;
  default_slika_kod: string;
  image_status?: string;
  custom_image_at?: string;
  min_price: number;
  max_price: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
}

export interface SearchSuggestionsResponse {
  ok: true;
  query: string;
  total: number;
  items: SearchSuggestionItem[];
}

export interface AdminStatsResponse {
  ok: true;
  totalArticles: number;
  totalSkus: number;
  activeSkus: number;
  newOrders: number;
  totalOrders: number;
  newQuotes: number;
  totalQuotes: number;
  flaggedCount: number;
  imageReviewCount?: number;
  missingImagesCount?: number;
  uncertainImagesCount?: number;
  universalImagesCount?: number;
  verifiedImagesCount?: number;
}

export type ImageReviewStatus = 'verified' | 'uncertain' | 'universal' | 'missing';

export type ImageReviewFilter =
  | 'all_unverified'
  | 'missing'
  | 'uncertain'
  | 'universal'
  | 'verified';

export interface ImageReviewItem {
  id: number;
  parent_sku: string;
  parent_naziv: string;
  sifra: string;
  slika_kod: string;
  image_filename: string;
  naziv_mk: string;
  prodcenad: number;
  min_price: number;
  max_price: number;
  broj_varijanti: number;
  kategorija: string;
  podkategorija: string;
  pod_podkategorija: string;
  image_status: ImageReviewStatus | string;
  aktiven: number;
  custom_image_at?: string;
}

export interface ImageReviewCounts {
  totalArticles: number;
  totalUnverified: number;
  missing: number;
  uncertain: number;
  universal: number;
  verified: number;
}

export interface ImageReviewResponse {
  ok: true;
  items: ImageReviewItem[];
  total: number;
  page: number;
  totalPages: number;
  counts: ImageReviewCounts;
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
  varijanta_vrednost?: string;
  qty: number;
  prodcenad: number;
}

export type OrderStatus = 'Ново' | 'Во обработка' | 'Испратено' | 'Завршено';

export interface OrderRecord {
  id: number;
  customer_name: string;
  customer_email: string;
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
  items?: OrderItem[];
  emailSent: boolean;
  telegramSent: boolean;
}

export type QuoteStatus = 'Ново' | 'Одговорено' | 'Завршено';

export interface QuoteRecord {
  id: number;
  reference: string;
  customer_name: string;
  phone: string;
  email: string;
  delivery_place: string;
  materials_list: string;
  has_photo: boolean;
  photo_url: string;
  status: QuoteStatus;
  created_at: string;
}

export interface CreateQuoteResponse {
  ok: true;
  quoteId: number;
  reference: string;
  hasPhoto: boolean;
  photoUrl: string;
}
