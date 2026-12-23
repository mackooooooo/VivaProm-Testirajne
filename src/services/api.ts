import { BUSINESS_CONFIG } from '../config/business';
import {
  invalidateAdminCatalogCache,
  queryAdminImageReview,
  queryAdminProducts,
  queryAdminProductStats,
} from './adminCatalogEngine';
import {
  invalidateCatalogCache,
  queryAllStaticCategories,
  queryCatalogCategories,
  queryCatalogProductByParentSku,
  queryCatalogProducts,
  queryCatalogSuggestions,
} from './catalogEngine';
import type {
  AdminProductsResponse,
  AdminStatsResponse,
  CategoriesResponse,
  CreateOrderResponse,
  CreateQuoteResponse,
  GroupedProduct,
  ImageReviewFilter,
  ImageReviewResponse,
  ImageReviewStatus,
  OrderItem,
  OrderRecord,
  OrderStatus,
  Product,
  ProductsResponse,
  QuoteRecord,
  QuoteStatus,
  SearchSuggestionsResponse,
  SortOption,
} from '../types/store';

export class AdminAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'AdminAuthError';
    this.status = status;
  }
}

export const DEFAULT_MEDIA_CDN_URL = 'https://vivaprom-images.pages.dev';
export const MEDIA_ASSET_VERSION = '20261216v4';

export const R2_PUBLIC_URL = (
  (import.meta.env.VITE_R2_PUBLIC_URL as string | undefined) ||
  DEFAULT_MEDIA_CDN_URL
)
  .trim()
  .replace(/\/+$/, '');

export const VIBER_PHONE = (
  (import.meta.env.VITE_VIBER_PHONE as string | undefined) ||
  BUSINESS_CONFIG.whatsappNumber
)
  .trim()
  .replace(/[^\d+]/g, '');

export function getProductImageUrl(slikaKod: string, cacheBust?: number): string {
  const safeKod = encodeURIComponent(slikaKod);
  const base = R2_PUBLIC_URL
    ? `${R2_PUBLIC_URL}/${safeKod}.webp`
    : `/api/images/${safeKod}.webp`;
  const v = cacheBust ? String(cacheBust) : MEDIA_ASSET_VERSION;
  return `${base}?v=${v}`;
}

export function buildViberOrderUrl(params: {
  items: { product: Product; quantity: number }[];
  totalMkd: number;
  customerName?: string;
  phone?: string;
  address?: string;
  note?: string;
}): string {
  const lines: string[] = ['Здраво ВИВА ПРОМ! Сакам да нарачам:'];

  if (params.customerName?.trim()) {
    lines.push(`Име: ${params.customerName.trim()}`);
  }
  if (params.phone?.trim()) {
    lines.push(`Телефон: ${params.phone.trim()}`);
  }
  if (params.address?.trim()) {
    lines.push(`Адреса: ${params.address.trim()}`);
  }
  if (params.note?.trim()) {
    lines.push(`Забелешка: ${params.note.trim()}`);
  }

  lines.push('');
  lines.push('Артикли:');
  params.items.forEach(({ product, quantity }, idx) => {
    const subtotal = Math.round(product.prodcenad * quantity);
    lines.push(
      `${idx + 1}. Шифра: ${product.sifra} | ${product.naziv_mk} — ${quantity} ком. × ${Math.round(product.prodcenad).toLocaleString('de-DE')} ден. = ${subtotal.toLocaleString('de-DE')} ден.`
    );
  });

  lines.push('');
  lines.push(`Вкупно: ${Math.round(params.totalMkd).toLocaleString('de-DE')} МКД`);

  const phoneNum = VIBER_PHONE.replace(/^\+/, '');
  return `viber://chat?number=${encodeURIComponent(phoneNum)}&text=${encodeURIComponent(lines.join('\n'))}`;
}

async function parseJsonOrThrow<T>(res: Response, isAdminProtected = false): Promise<T> {
  const data = (await res.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!res.ok) {
    const msg = data?.error || `Серверска грешка (${res.status})`;
    if (isAdminProtected && res.status === 401) {
      throw new AdminAuthError(msg, 401);
    }
    throw new Error(msg);
  }
  if (!data) {
    throw new Error('Празен одговор од серверот.');
  }
  return data;
}

export async function fetchCategories(
  _signal?: AbortSignal
): Promise<CategoriesResponse> {
  return queryCatalogCategories();
}

export async function fetchAllCatalogCategories(): Promise<CategoriesResponse> {
  return queryAllStaticCategories();
}

export async function fetchProducts(
  params: {
    kategorija?: string;
    podkategorija?: string;
    pod_podkategorija?: string;
    exclude_own?: boolean;
    q?: string;
    sort?: SortOption;
    page?: number;
    limit?: number;
  },
  _signal?: AbortSignal
): Promise<ProductsResponse> {
  return queryCatalogProducts(params);
}

export async function fetchProductSearchSuggestions(
  q: string,
  limit = 8,
  _signal?: AbortSignal
): Promise<SearchSuggestionsResponse> {
  return queryCatalogSuggestions(q, limit);
}

export async function fetchProductByParentSku(
  parentSku: string,
  signal?: AbortSignal
): Promise<{ ok: true; product: GroupedProduct }> {
  return queryCatalogProductByParentSku(parentSku, signal);
}

export async function submitOrder(payload: {
  customer_name: string;
  customer_email: string;
  phone: string;
  address: string;
  note?: string;
  delivery_method?: 'delivery' | 'pickup';
  payment_method?: 'cash-on-delivery' | 'invoice';
  website_url?: string;
  items: OrderItem[];
}): Promise<CreateOrderResponse> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<CreateOrderResponse>(res);
}

export async function submitQuote(payload: {
  customer_name: string;
  phone: string;
  email?: string;
  delivery_place?: string;
  materials_list: string;
  website_url?: string;
  photo?: Blob | File | null;
  photoFileName?: string;
}): Promise<CreateQuoteResponse> {
  const form = new FormData();
  form.append('customer_name', payload.customer_name.trim());
  form.append('phone', payload.phone.trim());
  if (payload.email?.trim()) form.append('email', payload.email.trim());
  if (payload.delivery_place?.trim()) {
    form.append('delivery_place', payload.delivery_place.trim());
  }
  form.append('materials_list', payload.materials_list.trim());
  if (payload.website_url) {
    form.append('website_url', payload.website_url);
  }
  if (payload.photo) {
    form.append('photo', payload.photo, payload.photoFileName || 'lista-materijali.webp');
  }

  const res = await fetch('/api/quotes', {
    method: 'POST',
    body: form,
  });
  return parseJsonOrThrow<CreateQuoteResponse>(res);
}

// --- Admin API Helpers ---

export async function adminLogin(
  password: string
): Promise<{ ok: true; token: string }> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await parseJsonOrThrow<{ ok: true; token: string }>(res);
  invalidateAdminCatalogCache();
  return data;
}

export async function adminLogout(token: string): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Non-fatal: client still clears token locally
  }
}

export async function fetchAdminStats(token: string): Promise<AdminStatsResponse> {
  if (!token) throw new AdminAuthError('Потребна е најава.', 401);

  const throwUnauthorized = (msg: string): never => {
    throw new AdminAuthError(msg, 401);
  };

  const [ordersRes, prodStats] = await Promise.all([
    fetch('/api/admin/stats?orders_only=1', {
      headers: { Authorization: `Bearer ${token}` },
    }).then((res) =>
      parseJsonOrThrow<{
        ok: true;
        totalOrders: number;
        newOrders: number;
        totalQuotes: number;
        newQuotes: number;
      }>(res, true)
    ),
    queryAdminProductStats(token, throwUnauthorized),
  ]);

  return {
    ok: true,
    totalArticles: prodStats.totalArticles,
    totalSkus: prodStats.totalSkus,
    activeSkus: prodStats.activeSkus,
    flaggedCount: prodStats.flaggedCount,
    imageReviewCount: prodStats.imageReviewCount,
    missingImagesCount: prodStats.missingImagesCount,
    uncertainImagesCount: prodStats.uncertainImagesCount,
    universalImagesCount: prodStats.universalImagesCount,
    verifiedImagesCount: prodStats.verifiedImagesCount,
    totalOrders: Number(ordersRes.totalOrders ?? 0),
    newOrders: Number(ordersRes.newOrders ?? 0),
    totalQuotes: Number(ordersRes.totalQuotes ?? 0),
    newQuotes: Number(ordersRes.newQuotes ?? 0),
  };
}

export async function fetchAdminOrders(
  token: string,
  status?: string
): Promise<{ ok: true; orders: OrderRecord[] }> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await fetch(`/api/admin/orders${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow<{ ok: true; orders: OrderRecord[] }>(res, true);
}

export async function updateAdminOrderStatus(
  token: string,
  orderId: string | number,
  status: OrderStatus
): Promise<{ ok: true; order: OrderRecord }> {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(String(orderId))}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  return parseJsonOrThrow<{ ok: true; order: OrderRecord }>(res, true);
}

export async function deleteAdminOrder(
  token: string,
  orderId: string | number
): Promise<{ ok: true; deletedId: string | number }> {
  const res = await fetch(`/api/admin/orders/${encodeURIComponent(String(orderId))}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow<{ ok: true; deletedId: string | number }>(res, true);
}

export async function fetchAdminProducts(
  token: string,
  params: {
    q?: string;
    kategorija?: string;
    podkategorija?: string;
    pod_podkategorija?: string;
    status?: 'all' | 'active' | 'inactive' | 'flagged' | 'image_review';
    page?: number;
    limit?: number;
  }
): Promise<AdminProductsResponse> {
  if (!token) throw new AdminAuthError('Потребна е најава.', 401);
  return queryAdminProducts(token, params, (msg) => {
    throw new AdminAuthError(msg, 401);
  });
}

export async function updateAdminProduct(
  token: string,
  productId: number | string,
  patch: Partial<
    Pick<
      Product,
      | 'prodcenad'
      | 'naziv_mk'
      | 'parent_naziv'
      | 'aktiven'
      | 'kategorija'
      | 'podkategorija'
      | 'pod_podkategorija'
      | 'varijanta_tip'
      | 'varijanta_vrednost'
      | 'sifra'
      | 'data_flag'
      | 'opis_mk'
    >
  > & { activate_all_variants?: boolean }
): Promise<{ ok: true; product: Product; activatedVariantsCount?: number }> {
  const res = await fetch(`/api/admin/products/${encodeURIComponent(String(productId))}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonOrThrow<{
    ok: true;
    product: Product;
    activatedVariantsCount?: number;
  }>(res, true);
  invalidateCatalogCache();
  invalidateAdminCatalogCache();
  return data;
}

export async function createAdminProduct(
  token: string,
  payload: {
    sifra: string;
    naziv_mk: string;
    prodcenad: number;
    kategorija: string;
    podkategorija: string;
    pod_podkategorija: string;
    aktiven?: number;
    parent_sku?: string;
    varijanta_tip?: string;
    varijanta_vrednost?: string;
    opis_mk?: string;
  }
): Promise<{ ok: true; product: Product }> {
  const res = await fetch('/api/admin/products', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ ok: true; product: Product }>(res, true);
  invalidateCatalogCache();
  invalidateAdminCatalogCache();
  return data;
}

export async function deleteAdminProduct(
  token: string,
  productId: number
): Promise<{ ok: true; deletedId: number; deletedSlikaKod: string }> {
  const res = await fetch(`/api/admin/products/${productId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseJsonOrThrow<{
    ok: true;
    deletedId: number;
    deletedSlikaKod: string;
  }>(res, true);
  invalidateCatalogCache();
  invalidateAdminCatalogCache();
  return data;
}

export async function bulkUpdateAdminProductStatus(
  token: string,
  action: 'deactivate_all' | 'activate_all'
): Promise<{
  ok: true;
  action: 'deactivate_all' | 'activate_all';
  affectedRows: number;
  activeSkus: number;
  defaultActive: boolean;
}> {
  const res = await fetch('/api/admin/products/bulk-status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action }),
  });
  const data = await parseJsonOrThrow<{
    ok: true;
    action: 'deactivate_all' | 'activate_all';
    affectedRows: number;
    activeSkus: number;
    defaultActive: boolean;
  }>(res, true);
  invalidateCatalogCache();
  invalidateAdminCatalogCache();
  return data;
}

export async function uploadAdminProductImage(
  token: string,
  slikaKod: string,
  webpBlob: Blob
): Promise<{
  ok: true;
  key: string;
  url: string;
  updatedAt?: string;
  storage?: 'r2' | 'd1';
}> {
  const form = new FormData();
  form.append('slika_kod', slikaKod);
  form.append('file', webpBlob, `${slikaKod}.webp`);

  const res = await fetch('/api/admin/upload-image', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const data = await parseJsonOrThrow<{
    ok: true;
    key: string;
    url: string;
    updatedAt?: string;
    storage?: 'r2' | 'd1';
  }>(res, true);
  invalidateCatalogCache();
  invalidateAdminCatalogCache();
  return data;
}

export async function fetchAdminQuotes(
  token: string,
  status?: string
): Promise<{ ok: true; quotes: QuoteRecord[] }> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await fetch(`/api/admin/quotes${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow<{ ok: true; quotes: QuoteRecord[] }>(res, true);
}

export async function updateAdminQuoteStatus(
  token: string,
  quoteId: string | number,
  status: QuoteStatus
): Promise<{ ok: true; quote: QuoteRecord }> {
  const res = await fetch(`/api/admin/quotes/${encodeURIComponent(String(quoteId))}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  return parseJsonOrThrow<{ ok: true; quote: QuoteRecord }>(res, true);
}

export async function deleteAdminQuote(
  token: string,
  quoteId: string | number
): Promise<{ ok: true; deletedId: string | number }> {
  const res = await fetch(`/api/admin/quotes/${encodeURIComponent(String(quoteId))}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow<{ ok: true; deletedId: string | number }>(res, true);
}

export async function fetchAdminImageReview(
  token: string,
  params: {
    filter?: ImageReviewFilter;
    q?: string;
    kategorija?: string;
    podkategorija?: string;
    page?: number;
    limit?: number;
  }
): Promise<ImageReviewResponse> {
  if (!token) throw new AdminAuthError('Потребна е најава.', 401);
  return queryAdminImageReview(token, params, (msg) => {
    throw new AdminAuthError(msg, 401);
  });
}

export async function updateAdminImageStatus(
  token: string,
  parentSku: string,
  imageStatus: ImageReviewStatus
): Promise<{
  ok: true;
  parent_sku: string;
  image_status: ImageReviewStatus;
  updatedRows: number;
}> {
  const res = await fetch('/api/admin/image-review', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      parent_sku: parentSku,
      image_status: imageStatus,
    }),
  });
  const data = await parseJsonOrThrow<{
    ok: true;
    parent_sku: string;
    image_status: ImageReviewStatus;
    updatedRows: number;
  }>(res, true);
  invalidateAdminCatalogCache();
  return data;
}
